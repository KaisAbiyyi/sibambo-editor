#!/usr/bin/env node
// Sibambo LOCAL DEMO launcher (SIB-MCP-MODELING-001 v2.3 §C17). One command starts the canonical
// local relay service, the Editor, per-slot loopback bridges, and secret-free playground registrations.
//   node tooling/local-demo/launch.mjs [--run-root D:\...] [--playground D:\...] [--record-root D:\...]
//                                      [--python <python.exe>] [--builder <repo>] [--project local-demo]
//                                      [--brief-root D:\...] [--clients claude-code,codex,antigravity,other] [--no-record] [--allow-any-drive]
//                                      [--no-agent-permissions] [--rebuild] [--no-build] [--replace-task-owned] [--help]
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allowAnyDrive,
  assertNotCDrive,
  DEFAULT_BRIEF_ROOT_WIN,
  cleanupDiscoveryOnStop,
  defaultLocalDemoPaths,
  DEFAULT_PLAYGROUND_WIN,
  DEFAULT_PYTHON_WIN,
  DEFAULT_RECORD_ROOT_WIN,
  DEFAULT_RUN_ROOT_WIN,
  parseClients,
  resolvePythonInterpreter,
  syncPlayground
} from './lib.mjs';

export const PORTS = { service: 8765, editor: 5175 };

const USAGE = `Sibambo Local Demo Launcher (SIB-MCP-MODELING-001 C17)

Penggunaan:
  node tooling/local-demo/launch.mjs [opsi]

Opsi:
  --python <path>        Path python.exe (default di Windows jika ada: ${DEFAULT_PYTHON_WIN}, atau env SIBAMBO_PYTHON)
  --builder <dir>        Path checkout sibambo-bomc-builder (default: ../sibambo-bomc-builder)
  --run-root <dir>       Direktori state/rahasia loopback (default Win: ${DEFAULT_RUN_ROOT_WIN}; dilarang C: kecuali --allow-any-drive)
  --playground <dir>     Direktori kerja agent & registrasi MCP bebas-rahasia (default Win: ${DEFAULT_PLAYGROUND_WIN}; dilarang C: kecuali --allow-any-drive)
  --record-root <dir>    Direktori rekaman JSONL (default Win: ${DEFAULT_RECORD_ROOT_WIN}; dilarang C: kecuali --allow-any-drive)
  --brief-root <dir>     Direktori brief SILABS yang dibaca read_brief (default Win: ${DEFAULT_BRIEF_ROOT_WIN}; dilarang C: kecuali --allow-any-drive)
  --allow-any-drive      Izinkan drive mana pun (aturan D: hanya untuk mesin owner; sama dengan env SIBAMBO_ALLOW_ANY_DRIVE=1)
                         Flag ini tidak memerlukan nilai.
  --no-record            Nonaktifkan perekaman sesi ke disk
  --no-agent-permissions Lewati pembuatan atau pembaruan izin MCP Claude Code di playground (tanpa nilai)
  --clients <list>       Slot client aktif dipisah koma (default: claude-code,codex,antigravity,other)
  --project <id>         ID proyek demo (default: local-demo)
  --rebuild              Paksa rebuild produksi Editor
  --no-build             Lewati build Editor (gunakan build yang sudah ada)
  --replace-task-owned   Hentikan proses lama yang tercatat pada pids.json bila port sibuk
  --help, -h             Tampilkan bantuan ini
`;

const editorRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--help' || a === '-h') {
    console.log(USAGE);
    process.exit(0);
  }
  if (!a.startsWith('--')) fail(`Unexpected argument ${a}`);
  const eqIdx = a.indexOf('=');
  if (eqIdx > 2) {
    args.set(a.slice(2, eqIdx), a.slice(eqIdx + 1));
    continue;
  }
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) {
    args.set(a.slice(2), next);
    i++;
  } else {
    args.set(a.slice(2), true);
  }
}

const flag = (n) => args.get(n) === true;
const opt = (n, d) => (typeof args.get(n) === 'string' ? args.get(n) : d);
function fail(message) {
  console.error('LOCAL DEMO: ' + message);
  process.exit(2);
}

const project = opt('project', 'local-demo');
if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(project)) fail('invalid --project');

let clients;
try {
  clients = parseClients(opt('clients', 'claude-code,codex,antigravity,other'));
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const noRecord = flag('no-record');
const allowAnyRaw = args.get('allow-any-drive');
const allowAny = allowAnyRaw === true || allowAnyRaw === '1' || allowAnyDrive(process.env);
if (allowAny) process.env.SIBAMBO_ALLOW_ANY_DRIVE = '1';
const defaults = defaultLocalDemoPaths({ platform: process.platform, allowAnyDrive: allowAny, editorRoot });
const rawRunRoot = opt('run-root', defaults.runRoot);
const rawPlayground = opt('playground', defaults.playground);
const rawRecordRoot = opt('record-root', defaults.recordRoot);
const rawBriefRoot = opt('brief-root', defaults.briefRoot);

try {
  assertNotCDrive(rawRunRoot, '--run-root');
  assertNotCDrive(rawPlayground, '--playground');
  assertNotCDrive(rawBriefRoot, '--brief-root');
  if (!noRecord) assertNotCDrive(rawRecordRoot, '--record-root');
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const runRoot = path.resolve(rawRunRoot);
const playground = path.resolve(rawPlayground);
const recordRoot = path.resolve(rawRecordRoot);
const briefRoot = path.resolve(rawBriefRoot);
const builder = path.resolve(opt('builder', path.join(editorRoot, '..', 'sibambo-bomc-builder')));
const python = resolvePythonInterpreter({
  pythonFlag: typeof args.get('python') === 'string' ? args.get('python') : undefined,
  envPython: process.env.SIBAMBO_PYTHON,
  defaultPython: defaults.python || DEFAULT_PYTHON_WIN
});
if (!python || !fs.existsSync(python)) {
  fail('give --python <interpreter with Builder service requirements> or set SIBAMBO_PYTHON');
}
if (!fs.existsSync(path.join(builder, 'service', 'local_demo.py'))) {
  fail('Builder checkout with service/local_demo.py not found: ' + builder);
}
const editorApp = path.join(editorRoot, 'apps', 'editor');

for (const dir of ['private', 'tmp', 'logs', 'agents']) {
  fs.mkdirSync(path.join(runRoot, dir), { recursive: true });
}
if (!noRecord) fs.mkdirSync(recordRoot, { recursive: true });

const secretFile = (name, make) => {
  const file = path.join(runRoot, 'private', name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, make(), { encoding: 'utf8', flag: 'wx' });
  return fs.readFileSync(file, 'utf8').trim();
};
const ownerToken = secretFile('owner-token', () => randomBytes(32).toString('base64url'));
const sessionKey = secretFile('session-key', () => randomBytes(32).toString('base64url'));

const ledgerFile = path.join(runRoot, 'pids.json');
const ledger = () => {
  try {
    return JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
  } catch {
    return {};
  }
};
function ps(command) {
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  return (r.stdout ?? '').trim();
}
function portOwner(port) {
  if (process.platform !== 'win32') return null;
  const out = ps(`(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`);
  const pid = Number(out);
  if (!pid) return null;
  return { pid, commandLine: ps(`(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`) };
}
const listening = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => {
      s.destroy();
      resolve(true);
    });
    s.on('error', () => resolve(false));
    s.setTimeout(800, () => {
      s.destroy();
      resolve(false);
    });
  });

for (const [name, port] of Object.entries(PORTS)) {
  if (!(await listening(port))) continue;
  const owner = portOwner(port);
  const recorded = Object.values(ledger()).filter((x) => typeof x === 'number');
  if (owner && recorded.includes(owner.pid) && flag('replace-task-owned')) {
    console.log(`Stopping previous task-owned ${name} (pid ${owner.pid}).`);
    spawnSync('taskkill', ['/PID', String(owner.pid), '/T', '/F']);
    await new Promise((r) => setTimeout(r, 800));
    if (await listening(port)) fail(`port ${port} is still busy after stopping the recorded process`);
  } else {
    fail(
      `port ${port} (${name}) is busy${owner ? ` — pid ${owner.pid}: ${owner.commandLine.slice(0, 160)}` : ''}. Not a recorded child of this launcher; nothing was touched` +
        (recorded.length ? '. Use --replace-task-owned for a recorded previous run.' : '.')
    );
  }
}

const playgroundSync = syncPlayground({
  playground, clients, python, builder, runRoot, briefRoot,
  agentPermissions: !flag('no-agent-permissions'),
  env: process.env
});
for (const warn of playgroundSync.warnings) {
  console.warn(`\x1b[33m${warn}\x1b[0m`);
}

const wsOrigin = `ws://127.0.0.1:${PORTS.service}`;
const base = { ...process.env, TEMP: path.join(runRoot, 'tmp'), TMP: path.join(runRoot, 'tmp'), TMPDIR: path.join(runRoot, 'tmp') };
for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY']) delete base[k];
const children = [];
const log = (name) => fs.openSync(path.join(runRoot, 'logs', `${name}.log`), 'w');
let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F']);
      else process.kill(c.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  cleanupDiscoveryOnStop(runRoot);
  console.log('Stopped. Discovery secrets removed; playground registrations kept.');
  process.exit(code);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

// 1. Canonical local relay service + loopback bridges
fs.rmSync(path.join(runRoot, 'manifest.json'), { force: true });
const serviceLog = log('service');
const serviceArgs = [
  '-m',
  'service.local_demo',
  '--run-root',
  runRoot,
  '--project',
  project,
  '--port',
  String(PORTS.service),
  '--clients',
  clients.join(','),
  ...(noRecord ? ['--no-record'] : ['--record-root', recordRoot])
];
const service = spawn(python, serviceArgs, {
  cwd: builder,
  windowsHide: true,
  stdio: ['ignore', 'pipe', serviceLog],
  env: { ...base, PYTHONPATH: builder, PYTHONDONTWRITEBYTECODE: '1', SIBAMBO_LOCAL_OWNER_TOKEN: ownerToken }
});
children.push(service);
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('service did not become ready in 60 s (see logs/service.log)')), 60000);
  let buf = '';
  service.stdout.on('data', (d) => {
    buf += d;
    if (buf.includes('LOCAL_DEMO_READY')) {
      clearTimeout(timer);
      resolve();
    }
  });
  service.on('exit', (c) => {
    clearTimeout(timer);
    reject(new Error(`service exited with code ${c} (see logs/service.log)`));
  });
}).catch((e) => {
  console.error('LOCAL DEMO: ' + e.message);
  stopAll(2);
});
service.on('exit', (c) => {
  if (!stopping) {
    console.error(`service exited (${c})`);
    stopAll(2);
  }
});

// 2. Editor build (explicit local build: CSP allows exact loopback ws origin)
const git = (...a) => spawnSync('git', ['-C', editorRoot, ...a], { encoding: 'utf8' }).stdout ?? '';
const stampValue = JSON.stringify({
  ws: wsOrigin,
  head: git('rev-parse', 'HEAD').trim(),
  tree: createHash('sha256')
    .update(git('diff', 'HEAD', '--', 'apps/editor/src', 'apps/editor/svelte.config.js', 'packages'))
    .digest('hex')
});
const stampFile = path.join(editorApp, 'build', '__local_demo.json');
const upToDate = fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stampValue;
if (!flag('no-build') && (flag('rebuild') || !upToDate)) {
  console.log('Building the Editor in local-demo mode…');
  const built = spawnSync('bun', ['run', 'build'], {
    cwd: editorApp,
    shell: true,
    stdio: ['ignore', fs.openSync(path.join(runRoot, 'logs', 'editor-build.log'), 'w'), 'inherit'],
    env: { ...base, SIBAMBO_LOCAL_DEMO: '1', SE05_DRAFT_WS_ORIGIN: wsOrigin }
  });
  if (built.status !== 0) {
    console.error('LOCAL DEMO: Editor build failed (see logs/editor-build.log)');
    stopAll(2);
  }
  fs.writeFileSync(stampFile, stampValue);
}
if (!fs.existsSync(path.join(editorApp, 'build', 'index.js'))) {
  console.error('LOCAL DEMO: no Editor build; run without --no-build');
  stopAll(2);
}

// 3. Editor server
const editorLog = log('editor');
const editor = spawn(process.execPath, ['build/index.js'], {
  cwd: editorApp,
  windowsHide: true,
  stdio: ['ignore', editorLog, editorLog],
  env: {
    ...base,
    HOST: '127.0.0.1',
    PORT: String(PORTS.editor),
    ORIGIN: `http://localhost:${PORTS.editor}`,
    SE04_LOCAL_DEMO: '1',
    SE04_LOCAL_OWNER_TOKEN: ownerToken,
    SE04_SESSION_KEY: sessionKey,
    SE04_SERVICE_BASE_URL: `http://127.0.0.1:${PORTS.service}`,
    SE05_DRAFT_WS_ORIGIN: wsOrigin,
    SE04_LOCAL_PROJECT: project
  }
});
children.push(editor);
editor.on('exit', (c) => {
  if (!stopping) {
    console.error(`Editor exited (${c}); see logs/editor.log`);
    stopAll(2);
  }
});
for (let i = 0; ; i++) {
  if (i > 120) {
    console.error('LOCAL DEMO: Editor did not answer within 60 s');
    stopAll(2);
  }
  try {
    const r = await fetch(`http://127.0.0.1:${PORTS.editor}/`);
    if (r.ok) break;
  } catch {
    /* not yet */
  }
  await new Promise((r) => setTimeout(r, 500));
}
fs.writeFileSync(ledgerFile, JSON.stringify({ launcher: process.pid, service: service.pid, editor: editor.pid }));

const manifest = JSON.parse(fs.readFileSync(path.join(runRoot, 'manifest.json'), 'utf8'));
const claudeGlobalCmd = `claude mcp add --scope user sibambo -e PYTHONPATH="${builder}" -e PYTHONDONTWRITEBYTECODE=1 -e SIBAMBO_LOCAL_RUN_ROOT="${runRoot}" -e SIBAMBO_BRIEF_ROOT="${briefRoot}" -e SIBAMBO_CLIENT_SLOT=claude-code -- "${python}" -m service.stdio_bridge`;

console.log(`
LOCAL DEMO READY  (loopback only · tanpa Auth0 · inferensi Claude/Codex tetap cloud-hosted)
  Editor      http://localhost:${PORTS.editor}   → Buat/Buka model → Extensions → Agent… → Masuk (demo lokal) → Hubungkan agent
  Project     ${project}   epoch ${manifest.epoch}   clients ${clients.join(',')}
  Claude Code cd ${playground} && claude
  Codex       lihat ${path.join(playground, 'codex-mcp.toml.txt')}
  Global opt  ${claudeGlobalCmd}
  Recorder    ${noRecord ? 'disabled (--no-record)' : recordRoot}
  Brief SILABS: ${briefRoot}
  Storage     ${allowAny ? 'any drive (SIBAMBO_ALLOW_ANY_DRIVE=1)' : 'owner D: rule (default)'}
  Sessions    node tooling/local-demo/sessions.mjs list${noRecord ? '' : ` --record-root "${recordRoot}"`}
  Logs        ${path.join(runRoot, 'logs')}
Press Ctrl+C to stop (menghapus discovery/rahasia jembatan; playground tetap disimpan).`);
setInterval(() => {}, 1 << 30);
