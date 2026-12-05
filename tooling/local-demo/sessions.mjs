#!/usr/bin/env node
// Sibambo MCP session recorder inspector (SIB-MCP-MODELING-001 v2.3 §C17). Read-only over JSONL logs.
//   node tooling/local-demo/sessions.mjs list [--date YYYY-MM-DD] [--record-root <dir>]
//   node tooling/local-demo/sessions.mjs show <session8> [--record-root <dir>]
//   node tooling/local-demo/sessions.mjs export <session8> --out <path> [--record-root <dir>]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allowAnyDrive,
  defaultLocalDemoPaths,
  discoverSessions,
  exportSession,
  findSession,
  formatSessionList,
  formatSessionShow
} from './lib.mjs';

const USAGE = `Sibambo MCP Session Tool (read-only)

Penggunaan:
  node tooling/local-demo/sessions.mjs list [--date YYYY-MM-DD] [--record-root <dir>]
  node tooling/local-demo/sessions.mjs show <session8> [--record-root <dir>]
  node tooling/local-demo/sessions.mjs export <session8> --out <path; D: kecuali SIBAMBO_ALLOW_ANY_DRIVE=1> [--record-root <dir>]
  node tooling/local-demo/sessions.mjs --help
`;

const editorRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultRecordRoot = defaultLocalDemoPaths({
  platform: process.platform,
  allowAnyDrive: allowAnyDrive(process.env),
  editorRoot
}).recordRoot;

function fail(message) {
  console.error('SESSIONS: ' + message);
  process.exit(2);
}

const rawArgs = process.argv.slice(2);
if (rawArgs.length === 0 || rawArgs.includes('--help') || rawArgs.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}

const sub = rawArgs[0];
const positional = [];
const opts = new Map();
for (let i = 1; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (!a.startsWith('--')) {
    positional.push(a);
    continue;
  }
  const eqIdx = a.indexOf('=');
  if (eqIdx > 2) {
    opts.set(a.slice(2, eqIdx), a.slice(eqIdx + 1));
    continue;
  }
  const next = rawArgs[i + 1];
  if (!next || next.startsWith('--')) fail(`missing value for ${a}`);
  opts.set(a.slice(2), next);
  i++;
}

const recordRoot = path.resolve(opts.get('record-root') ?? defaultRecordRoot);

try {
  if (sub === 'list') {
    const sessions = discoverSessions(recordRoot, opts.get('date') ?? null);
    console.log(formatSessionList(sessions));
  } else if (sub === 'show') {
    const session8 = positional[0];
    if (!session8) fail('usage: sessions.mjs show <session8>');
    const found = findSession(recordRoot, session8);
    console.log(formatSessionShow(found));
  } else if (sub === 'export') {
    const session8 = positional[0];
    const outPath = opts.get('out');
    if (!session8 || !outPath) fail('usage: sessions.mjs export <session8> --out <path; D: kecuali SIBAMBO_ALLOW_ANY_DRIVE=1>');
    const res = exportSession(recordRoot, session8, outPath);
    console.log(`Exported ${res.session} -> ${res.out}`);
  } else {
    fail(`unknown command "${sub}" (expected list, show, export)`);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
