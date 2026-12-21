import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_RUN_ROOT_WIN = 'D:\\projects\\sibambo\\scratch\\local-demo-run';
export const DEFAULT_PLAYGROUND_WIN = 'D:\\projects\\sibambo\\playground';
export const DEFAULT_RECORD_ROOT_WIN = 'D:\\projects\\sibambo\\outputs\\mcp-sessions';
export const DEFAULT_PYTHON_WIN = 'D:\\projects\\sibambo\\outputs\\venvs\\builder-v2\\Scripts\\python.exe';
export const DEFAULT_BRIEF_ROOT_WIN = 'D:\\projects\\sibambo\\outputs\\silabs-briefs';
export const SUPPORTED_CLIENTS = ['claude-code', 'codex', 'antigravity', 'other'];

const DRIVE_OVERRIDE_HINT =
  ' — set SIBAMBO_ALLOW_ANY_DRIVE=1 (or launcher --allow-any-drive) on a machine where this rule does not apply';

export function allowAnyDrive(env = process.env) {
  return env?.SIBAMBO_ALLOW_ANY_DRIVE === '1';
}

/**
 * In strict mode, rejects explicit C: paths across platforms and resolved C: paths on Windows.
 */
export function assertNotCDrive(targetPath, label, platform = process.platform, env = process.env) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error(`${label} must be a non-empty path`);
  }
  if (allowAnyDrive(env)) return;
  const trimmed = targetPath.trim();
  if (/^c:(?:[\\/]|$)/i.test(trimmed)) {
    throw new Error(`${label} must not be on C: (workspace storage rule): ${targetPath}${DRIVE_OVERRIDE_HINT}`);
  }
  if (platform === 'win32') {
    const resolved = path.win32.resolve(trimmed);
    if (/^c:/i.test(resolved)) {
      throw new Error(`${label} must not be on C: (workspace storage rule): ${resolved}${DRIVE_OVERRIDE_HINT}`);
    }
  }
}

/**
 * Enforces the strict drive policy for exports and always requires a non-empty path.
 */
export function assertExportPathAllowed(targetPath, label = '--out', platform = process.platform, env = process.env) {
  assertNotCDrive(targetPath, label, platform, env);
  if (allowAnyDrive(env)) return;
  const trimmed = targetPath.trim();
  if (/^[a-zA-Z]:/.test(trimmed) && !/^d:(?:[\\/]|$)/i.test(trimmed)) {
    throw new Error(`${label} must be on D:: ${targetPath}${DRIVE_OVERRIDE_HINT}`);
  }
  if (platform === 'win32') {
    const resolved = path.win32.resolve(trimmed);
    if (!/^d:\\/i.test(resolved)) {
      throw new Error(`${label} must be on D:: ${resolved}${DRIVE_OVERRIDE_HINT}`);
    }
  }
}

export function defaultLocalDemoPaths({ platform = process.platform, allowAnyDrive: any = false, editorRoot }) {
  if (platform !== 'win32') {
    return {
      runRoot: path.join(editorRoot, '.local-demo-run'),
      playground: path.join(editorRoot, '.local-demo-playground'),
      recordRoot: path.join(editorRoot, '.local-demo-sessions'),
      briefRoot: path.join(editorRoot, '..', 'outputs', 'silabs-briefs'),
      python: ''
    };
  }
  if (!any) {
    return {
      runRoot: DEFAULT_RUN_ROOT_WIN,
      playground: DEFAULT_PLAYGROUND_WIN,
      recordRoot: DEFAULT_RECORD_ROOT_WIN,
      briefRoot: DEFAULT_BRIEF_ROOT_WIN,
      python: DEFAULT_PYTHON_WIN
    };
  }
  const ws = path.win32.resolve(editorRoot, '..');
  return {
    runRoot: path.win32.join(ws, 'scratch', 'local-demo-run'),
    playground: path.win32.join(ws, 'playground'),
    recordRoot: path.win32.join(ws, 'outputs', 'mcp-sessions'),
    briefRoot: path.win32.join(ws, 'outputs', 'silabs-briefs'),
    python: path.win32.join(ws, 'outputs', 'venvs', 'builder-v2', 'Scripts', 'python.exe')
  };
}

export function resolvePythonInterpreter({
  pythonFlag,
  envPython,
  existsSync = fs.existsSync,
  platform = process.platform,
  defaultPython = DEFAULT_PYTHON_WIN
}) {
  if (typeof pythonFlag === 'string' && pythonFlag.trim()) return pythonFlag.trim();
  if (typeof envPython === 'string' && envPython.trim()) return envPython.trim();
  if (platform === 'win32' && existsSync(defaultPython)) return defaultPython;
  return '';
}

export function parseClients(raw = SUPPORTED_CLIENTS.join(',')) {
  const list = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) throw new Error('--clients must specify at least one client');
  const unique = [];
  for (const client of list) {
    if (!SUPPORTED_CLIENTS.includes(client)) {
      throw new Error(`unknown client "${client}" (allowed: ${SUPPORTED_CLIENTS.join(', ')})`);
    }
    if (!unique.includes(client)) unique.push(client);
  }
  return unique;
}

export function buildClaudeMcpConfig({ python, builder, runRoot, briefRoot }) {
  return {
    mcpServers: {
      sibambo: {
        type: 'stdio',
        command: python,
        args: ['-m', 'service.stdio_bridge'],
        env: {
          PYTHONPATH: builder,
          PYTHONDONTWRITEBYTECODE: '1',
          SIBAMBO_LOCAL_RUN_ROOT: runRoot,
          SIBAMBO_BRIEF_ROOT: briefRoot,
          SIBAMBO_CLIENT_SLOT: 'claude-code'
        }
      }
    }
  };
}

function tomlStr(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function buildCodexMcpToml({ python, builder, runRoot, briefRoot }) {
  return [
    '# Snippet konfigurasi Codex MCP (loopback add-on Sibambo, tanpa rahasia)',
    '[mcp_servers.sibambo]',
    `command = ${tomlStr(python)}`,
    'args = ["-m", "service.stdio_bridge"]',
    '',
    '[mcp_servers.sibambo.env]',
    `PYTHONPATH = ${tomlStr(builder)}`,
    'PYTHONDONTWRITEBYTECODE = "1"',
    `SIBAMBO_LOCAL_RUN_ROOT = ${tomlStr(runRoot)}`,
    `SIBAMBO_BRIEF_ROOT = ${tomlStr(briefRoot)}`,
    'SIBAMBO_CLIENT_SLOT = "codex"',
    ''
  ].join('\n');
}

/** Antigravity workspace registration (`.agents/mcp_config.json`); no `type` key. */
export function buildAntigravityMcpConfig({ python, builder, runRoot, briefRoot }) {
  return {
    mcpServers: {
      sibambo: {
        command: python,
        args: ['-m', 'service.stdio_bridge'],
        env: {
          PYTHONPATH: builder,
          PYTHONDONTWRITEBYTECODE: '1',
          SIBAMBO_LOCAL_RUN_ROOT: runRoot,
          SIBAMBO_BRIEF_ROOT: briefRoot,
          SIBAMBO_CLIENT_SLOT: 'antigravity'
        }
      }
    }
  };
}

export function buildClaudeSettings(existing) {
  const permissions = existing?.permissions;
  const withSibambo = (items, required) => [...new Set([...(Array.isArray(items) ? items : []), required])];
  return {
    ...existing,
    enabledMcpjsonServers: withSibambo(existing?.enabledMcpjsonServers, 'sibambo'),
    permissions: {
      ...permissions,
      allow: withSibambo(permissions?.allow, 'mcp__sibambo')
    }
  };
}

function writeIfChanged(filePath, content) {
  if (fs.existsSync(filePath)) {
    const current = fs.readFileSync(filePath, 'utf8');
    if (current === content) return false;
  }
  fs.writeFileSync(filePath, content, { encoding: 'utf8' });
  return true;
}

/**
 * Writes secret-free client MCP registrations into `playground`, never modifying
 * other files, and warns (without deleting) if `CLAUDE.md` or `AGENTS.md` exists.
 */
export function syncPlayground({ playground, clients, python, builder, runRoot, briefRoot, agentPermissions = true, platform = process.platform, env = process.env }) {
  assertNotCDrive(playground, '--playground', platform, env);
  assertNotCDrive(runRoot, '--run-root', platform, env);
  assertNotCDrive(briefRoot, '--brief-root', platform, env);
  fs.mkdirSync(playground, { recursive: true });
  fs.mkdirSync(briefRoot, { recursive: true });

  const written = [];
  const unchanged = [];
  const warnings = [];
  const update = (filename, content) => {
    const dest = path.join(playground, filename);
    if (writeIfChanged(dest, content)) written.push(dest);
    else unchanged.push(dest);
  };

  if (clients.includes('claude-code')) {
    const cfg = JSON.stringify(buildClaudeMcpConfig({ python, builder, runRoot, briefRoot }), null, 2) + '\n';
    update('.mcp.json', cfg);
    if (agentPermissions) {
      const settingsFile = path.join('.claude', 'settings.json');
      let existing;
      try {
        existing = JSON.parse(fs.readFileSync(path.join(playground, settingsFile), 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') existing = {};
        else warnings.push('Peringatan: .claude/settings.json tidak bisa dibaca, izin Sibambo tidak ditambahkan.');
      }
      if (existing !== undefined) {
        fs.mkdirSync(path.join(playground, '.claude'), { recursive: true });
        update(settingsFile, JSON.stringify(buildClaudeSettings(existing), null, 2) + '\n');
      }
    }
  }
  if (clients.includes('codex')) {
    update('codex-mcp.toml.txt', buildCodexMcpToml({ python, builder, runRoot, briefRoot }));
  }
  if (clients.includes('antigravity')) {
    fs.mkdirSync(path.join(playground, '.agents'), { recursive: true });
    update(path.join('.agents', 'mcp_config.json'), JSON.stringify(buildAntigravityMcpConfig({ python, builder, runRoot, briefRoot }), null, 2) + '\n');
  }

  const entries = fs.readdirSync(playground);
  for (const forbiddenGuide of ['CLAUDE.md', 'AGENTS.md']) {
    const found = entries.find((entry) => entry.toLowerCase() === forbiddenGuide.toLowerCase());
    if (found) {
      warnings.push(
        `Peringatan P6: ditemukan ${path.join(playground, found)}. Playground seharusnya bebas dari CLAUDE.md/AGENTS.md agar agent belajar hanya lewat read_guide(). File tidak dihapus.`
      );
    }
  }

  return { written, unchanged, warnings };
}

/**
 * Removes volatile bridge discovery secrets and legacy agent configs on stop,
 * preserving playground registrations intact.
 */
export function cleanupDiscoveryOnStop(runRoot) {
  const agentsDir = path.join(runRoot, 'agents');
  for (const f of ['claude.mcp.json', 'codex.overrides.json']) {
    fs.rmSync(path.join(agentsDir, f), { force: true });
  }
  const privateDir = path.join(runRoot, 'private');
  if (fs.existsSync(privateDir)) {
    for (const f of fs.readdirSync(privateDir)) {
      if (f.startsWith('bridge-')) fs.rmSync(path.join(privateDir, f), { force: true });
    }
  }
  const manifest = path.join(runRoot, 'manifest.json');
  if (fs.existsSync(manifest)) {
    fs.renameSync(manifest, path.join(runRoot, 'manifest.last.json'));
  }
  fs.rmSync(path.join(runRoot, 'pids.json'), { force: true });
}

// ── Recorder session inspection (`sessions.mjs`) ─────────────────────────────────────────────────

export function readSessionFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const calls = [];
  let truncated = false;
  for (const line of lines) {
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (parsed && parsed.truncated === true) {
      truncated = true;
      continue;
    }
    if (parsed && typeof parsed.seq === 'number') calls.push(parsed);
  }
  const baseName = path.basename(filePath, '.jsonl');
  const first = calls[0] ?? null;
  const last = calls.at(-1) ?? null;
  const session = typeof first?.session === 'string' ? first.session : baseName.split('-').at(-1) ?? baseName;
  const slot = typeof first?.slot === 'string' ? first.slot : baseName.split('-')[0] ?? '—';
  const startMs = first?.t ? Date.parse(first.t) : NaN;
  const endMs = last?.t ? Date.parse(last.t) : NaN;
  const durationMs = Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, endMs - startMs) : 0;
  let lastRevision = null;
  for (let i = calls.length - 1; i >= 0; i--) {
    if (calls[i].revision !== null && calls[i].revision !== undefined) {
      lastRevision = calls[i].revision;
      break;
    }
  }
  return {
    filePath,
    date: path.basename(path.dirname(filePath)),
    session,
    session8: session.slice(0, 8),
    slot,
    start: first?.t ?? null,
    durationMs,
    calls,
    callCount: calls.length,
    errorCount: calls.filter((c) => c.ok === false).length,
    lastRevision,
    truncated
  };
}

export function discoverSessions(recordRoot, dateFilter = null) {
  if (dateFilter !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    throw new Error(`--date must be YYYY-MM-DD (got "${dateFilter}")`);
  }
  if (!fs.existsSync(recordRoot)) return [];
  const entries = fs.readdirSync(recordRoot, { withFileTypes: true });
  const dateDirs = entries
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .filter((name) => !dateFilter || name === dateFilter)
    .sort();

  const out = [];
  for (const dateDir of dateDirs) {
    const fullDir = path.join(recordRoot, dateDir);
    const files = fs
      .readdirSync(fullDir, { withFileTypes: true })
      .filter((f) => f.isFile() && f.name.endsWith('.jsonl'))
      .map((f) => path.join(fullDir, f.name))
      .sort();
    for (const file of files) out.push(readSessionFile(file));
  }
  return out;
}

export function findSession(recordRoot, sessionPrefix) {
  if (typeof sessionPrefix !== 'string' || !/^[0-9a-f]{4,32}$/i.test(sessionPrefix)) {
    throw new Error(`session prefix must be 4..32 hex chars (got "${sessionPrefix ?? ''}")`);
  }
  const needle = sessionPrefix.toLowerCase();
  const all = discoverSessions(recordRoot);
  const matches = all.filter((s) => s.session.toLowerCase().startsWith(needle) || s.session8.toLowerCase() === needle);
  if (matches.length === 0) throw new Error(`no recorded session matching "${sessionPrefix}" in ${recordRoot}`);
  if (matches.length > 1) {
    throw new Error(
      `session prefix "${sessionPrefix}" is ambiguous (${matches.map((m) => m.session8).join(', ')}); pass more characters`
    );
  }
  return matches[0];
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatSessionList(sessions) {
  if (sessions.length === 0) return '(tidak ada sesi terekam)';
  const header = 'session   slot          start                      duration  calls  errors  lastRevision';
  const rows = sessions.map((s) => {
    const start = (s.start ?? '—').padEnd(25);
    const dur = formatDuration(s.durationMs).padStart(8);
    const rev = s.lastRevision === null ? '-' : String(s.lastRevision);
    return `${s.session8.padEnd(8)}  ${s.slot.padEnd(12)}  ${start}  ${dur}  ${String(s.callCount).padStart(5)}  ${String(s.errorCount).padStart(6)}  ${rev}`;
  });
  return [header, ...rows].join('\n');
}

function extractFindingsTotals(call) {
  const payload = call.ok ? call.result : call.error;
  const totals = payload?.findings?.totals ?? payload?.issues;
  if (!totals || typeof totals !== 'object') return null;
  if (
    typeof totals.ERROR === 'number' &&
    typeof totals.WARNING === 'number' &&
    typeof totals.INFO === 'number'
  ) {
    return `findings E:${totals.ERROR} W:${totals.WARNING} I:${totals.INFO}`;
  }
  return null;
}

export function formatSessionShow(summary) {
  const lines = [
    `Session ${summary.session} · slot ${summary.slot} · ${summary.date}${summary.truncated ? ' [TRUNCATED]' : ''}`,
    `File: ${summary.filePath}`,
    ...summary.calls.map((c) => {
      const status = c.ok ? 'ok' : (c.error?.code ?? 'ERROR');
      const rev = c.revision === null || c.revision === undefined ? '-' : String(c.revision);
      const timePart = typeof c.t === 'string' ? c.t.replace(/^.*T/, '') : '—';
      const findings = extractFindingsTotals(c);
      return `#${c.seq}  ${timePart}  ${String(c.tool).padEnd(16)}  ${String(status).padEnd(20)}  ${String(c.ms ?? 0).padStart(5)}ms  rev ${rev}${findings ? `  ${findings}` : ''}`;
    })
  ];
  return lines.join('\n');
}

export function exportSession(recordRoot, sessionPrefix, outPath, platform = process.platform, env = process.env) {
  assertExportPathAllowed(outPath, '--out', platform, env);
  const found = findSession(recordRoot, sessionPrefix);
  const resolvedOut = platform === 'win32' ? path.win32.resolve(outPath) : path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.copyFileSync(found.filePath, resolvedOut);
  return { source: found.filePath, out: resolvedOut, session: found.session };
}
