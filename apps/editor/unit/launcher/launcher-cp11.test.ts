import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
	assertExportPathAllowed,
	assertNotCDrive,
	cleanupDiscoveryOnStop,
	DEFAULT_BRIEF_ROOT_WIN,
	defaultLocalDemoPaths,
	DEFAULT_PLAYGROUND_WIN,
	DEFAULT_PYTHON_WIN,
	DEFAULT_RECORD_ROOT_WIN,
	DEFAULT_RUN_ROOT_WIN,
	discoverSessions,
	exportSession,
	findSession,
	formatSessionList,
	formatSessionShow,
	parseClients,
	resolvePythonInterpreter,
	syncPlayground
} from '../../../../tooling/local-demo/lib.mjs';

const REPO_ROOT = path.resolve(import.meta.dir, '../../../..');
const LOCAL_DEMO_DIR = path.join(REPO_ROOT, 'tooling', 'local-demo');
const LAUNCH_SCRIPT = path.join(LOCAL_DEMO_DIR, 'launch.mjs');
const SESSIONS_SCRIPT = path.join(LOCAL_DEMO_DIR, 'sessions.mjs');

function strictStorageEnv() {
	const env = { ...process.env };
	delete env.SIBAMBO_ALLOW_ANY_DRIVE;
	return env;
}

function withWorkspaceTmp(fn: (dir: string) => void) {
	const dir = fs.mkdtempSync(path.join(REPO_ROOT, '.tmp-wp11-'));
	try {
		fn(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

describe('WP11 Launcher, Playground & Sessions (T-L1 .. T-L5)', () => {
	test('T-L1: playground files contain exact stdio_bridge env keys, zero secrets, and overwrite only on diff', () => {
		withWorkspaceTmp((dir) => {
			const playground = path.join(dir, 'playground');
			const runRoot = path.join(dir, 'run-root');
			const briefRoot = path.join(dir, 'briefs');
			const builder = path.join(dir, 'builder');
			const python = path.join(dir, 'venv', 'python.exe');
			const existingOther = path.join(playground, 'notes.txt');
			fs.mkdirSync(playground, { recursive: true });
			fs.writeFileSync(existingOther, 'keep-me', 'utf8');

			const first = syncPlayground({
				playground,
				clients: ['claude-code', 'codex', 'other'],
				python,
				builder,
				runRoot,
				briefRoot
			});
			expect(first.warnings).toEqual([]);
			expect(first.written).toHaveLength(3);
			expect(first.unchanged).toEqual([]);

			const mcpJsonPath = path.join(playground, '.mcp.json');
			const codexPath = path.join(playground, 'codex-mcp.toml.txt');
			const mcpRaw = fs.readFileSync(mcpJsonPath, 'utf8');
			const codexRaw = fs.readFileSync(codexPath, 'utf8');

			const parsed = JSON.parse(mcpRaw);
			expect(Object.keys(parsed.mcpServers)).toEqual(['sibambo']);
			expect(parsed.mcpServers.sibambo).toEqual({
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
			});

			expect(codexRaw).toContain('[mcp_servers.sibambo]');
			expect(codexRaw).toContain('[mcp_servers.sibambo.env]');
			expect(codexRaw).toContain('SIBAMBO_CLIENT_SLOT = "codex"');
			expect(codexRaw).toContain('PYTHONDONTWRITEBYTECODE = "1"');
			expect(codexRaw).toContain('SIBAMBO_LOCAL_RUN_ROOT = ');
			expect(codexRaw).toContain('PYTHONPATH = ');

			// Must never contain secrets, owner tokens, session keys, or API keys
			for (const text of [mcpRaw, codexRaw]) {
				expect(text).not.toMatch(/[0-9a-f]{64}/i);
				expect(text).not.toMatch(/owner[_-]?token|session[_-]?key|ANTHROPIC_API_KEY|OPENAI_API_KEY|secret/i);
			}

			// Re-running with unchanged inputs does not rewrite, and leaves unrelated files intact
			const second = syncPlayground({
				playground,
				clients: ['claude-code', 'codex'],
				python,
				builder,
				runRoot,
				briefRoot
			});
			expect(second.written).toEqual([]);
			expect(second.unchanged).toHaveLength(3);
			expect(fs.readFileSync(existingOther, 'utf8')).toBe('keep-me');
		});
	});

	test('T-L2: refuses C: paths in helpers, launch.mjs CLI, and sessions.mjs export --out; --help prints flags', () => {
		expect(() => assertNotCDrive('C:\\projects\\playground', '--playground', 'win32', {})).toThrow(/must not be on C:/i);
		expect(() => assertNotCDrive('c:/temp/run', '--run-root', 'linux', {})).toThrow(/must not be on C:/i);
		expect(() => assertExportPathAllowed('C:\\out.jsonl', '--out', 'linux', {})).toThrow(/must not be on C:/i);
		expect(() => assertExportPathAllowed('E:\\out.jsonl', '--out', 'win32', {})).toThrow(/must be on D:/i);

		const env = strictStorageEnv();
		const help = spawnSync(process.execPath, [LAUNCH_SCRIPT, '--help'], { encoding: 'utf8', env });
		expect(help.status).toBe(0);
		expect(help.stdout).toContain('--playground');
		expect(help.stdout).toContain('--record-root');
		expect(help.stdout).toContain('--clients');
		expect(help.stdout).toContain('--no-record');
		expect(help.stdout).toContain('--python');
		expect(help.stdout).toContain('--replace-task-owned');

		const badPlayground = spawnSync(process.execPath, [LAUNCH_SCRIPT, '--playground', 'C:\\sibambo-pg'], {
			encoding: 'utf8',
			env
		});
		expect(badPlayground.status).toBe(2);
		expect(badPlayground.stderr).toContain('C:');

		const badRecordRoot = spawnSync(process.execPath, [LAUNCH_SCRIPT, '--record-root', 'c:/sessions'], {
			encoding: 'utf8',
			env
		});
		expect(badRecordRoot.status).toBe(2);
		expect(badRecordRoot.stderr).toContain('C:');

		// Default Windows python fallback and explicit override
		expect(
			resolvePythonInterpreter({
				pythonFlag: undefined,
				envPython: undefined,
				existsSync: (p: string) => p === DEFAULT_PYTHON_WIN,
				platform: 'win32'
			})
		).toBe(DEFAULT_PYTHON_WIN);
		expect(
			resolvePythonInterpreter({
				pythonFlag: 'D:\\custom\\python.exe',
				envPython: 'D:\\env\\python.exe',
				existsSync: () => true,
				platform: 'win32'
			})
		).toBe('D:\\custom\\python.exe');
		expect(() => parseClients('claude-code,bogus')).toThrow(/unknown client/i);
	});

	test('T-D1: the drive guard reads the exact override value at call time and validates the path', () => {
		const env: Record<string, string> = {};
		const guard = (target: string) => assertNotCDrive(target, '--run-root', 'win32', env);
		expect(() => guard('C:\\x')).toThrow(/must not be on C:.*SIBAMBO_ALLOW_ANY_DRIVE=1/);
		env.SIBAMBO_ALLOW_ANY_DRIVE = '1';
		expect(() => guard('C:\\x')).not.toThrow();
		expect(() => guard('')).toThrow(/non-empty/);
		env.SIBAMBO_ALLOW_ANY_DRIVE = 'true';
		expect(() => guard('C:\\x')).toThrow(/must not be on C:/);
	});

	test('T-D2: export drive restrictions are skipped only with the override', () => {
		const env = { SIBAMBO_ALLOW_ANY_DRIVE: '1' };
		expect(() => assertExportPathAllowed('E:\\o.jsonl', '--out', 'win32', env)).not.toThrow();
		expect(() => assertExportPathAllowed('C:\\o.jsonl', '--out', 'win32', env)).not.toThrow();
		expect(() => assertExportPathAllowed('E:\\o.jsonl', '--out', 'win32', {})).toThrow(/must be on D:/);
		expect(() => assertExportPathAllowed('C:\\o.jsonl', '--out', 'win32', {})).toThrow(/must not be on C:/);
	});

	test('T-D3: only Windows override defaults are derived from the workspace', () => {
		const editorRoot = 'C:\\Users\\x\\sibambo\\sibambo-editor';
		const strict = defaultLocalDemoPaths({ platform: 'win32', editorRoot });
		expect(strict).toEqual({
			runRoot: DEFAULT_RUN_ROOT_WIN,
			playground: DEFAULT_PLAYGROUND_WIN,
			recordRoot: DEFAULT_RECORD_ROOT_WIN,
			briefRoot: DEFAULT_BRIEF_ROOT_WIN,
			python: DEFAULT_PYTHON_WIN
		});
		expect(Object.values(strict).every((value) => !value.startsWith('C:'))).toBe(true);
		expect(defaultLocalDemoPaths({ platform: 'win32', editorRoot, allowAnyDrive: true })).toEqual({
			runRoot: 'C:\\Users\\x\\sibambo\\scratch\\local-demo-run',
			playground: 'C:\\Users\\x\\sibambo\\playground',
			recordRoot: 'C:\\Users\\x\\sibambo\\outputs\\mcp-sessions',
			briefRoot: 'C:\\Users\\x\\sibambo\\outputs\\silabs-briefs',
			python: 'C:\\Users\\x\\sibambo\\outputs\\venvs\\builder-v2\\Scripts\\python.exe'
		});
		const linux = { platform: 'linux', editorRoot: '/workspace/sibambo-editor' };
		expect(defaultLocalDemoPaths({ ...linux, allowAnyDrive: true })).toEqual(defaultLocalDemoPaths(linux));
	});

	test('T-D4: the launcher flag skips the C: guard before validating Python', () => {
		withWorkspaceTmp((dir) => {
			const result = spawnSync(process.execPath, [
				LAUNCH_SCRIPT, '--allow-any-drive', '--playground', 'C:\\sibambo-pg',
				'--python', path.join(dir, 'missing-python.exe')
			], { encoding: 'utf8', env: strictStorageEnv() });
			expect(result.status).toBe(2);
			expect(result.stderr).toContain('--python');
			expect(result.stderr).not.toContain('must not be on C:');
		});
	});

	test('T-D5: the launcher honors the process environment override', () => {
		withWorkspaceTmp((dir) => {
			const result = spawnSync(process.execPath, [
				LAUNCH_SCRIPT, '--playground', 'C:\\sibambo-pg', '--python', path.join(dir, 'missing-python.exe')
			], { encoding: 'utf8', env: { ...strictStorageEnv(), SIBAMBO_ALLOW_ANY_DRIVE: '1' } });
			expect(result.status).toBe(2);
			expect(result.stderr).toContain('--python');
			expect(result.stderr).not.toContain('must not be on C:');
		});
	});

	test('T-D6: launcher help documents the drive override flag', () => {
		const result = spawnSync(process.execPath, [LAUNCH_SCRIPT, '--help'], { encoding: 'utf8' });
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('--allow-any-drive');
	});

	test('T-L3: warns on existing CLAUDE.md or AGENTS.md in playground and never deletes or overwrites them', () => {
		withWorkspaceTmp((dir) => {
			const playground = path.join(dir, 'playground');
			const runRoot = path.join(dir, 'run-root');
			fs.mkdirSync(playground, { recursive: true });
			const claudeFile = path.join(playground, 'CLAUDE.md');
			const agentsFile = path.join(playground, 'AGENTS.md');
			fs.writeFileSync(claudeFile, '# Custom owner instructions\n', 'utf8');
			fs.writeFileSync(agentsFile, '# Agent notes\n', 'utf8');

			const res = syncPlayground({
				playground,
				clients: ['claude-code', 'codex'],
				python: 'D:\\venv\\python.exe',
				builder: 'D:\\builder',
				runRoot,
				briefRoot: path.join(dir, 'briefs')
			});
			expect(res.warnings).toHaveLength(2);
			expect(res.warnings[0]).toContain('CLAUDE.md');
			expect(res.warnings[1]).toContain('AGENTS.md');
			expect(fs.readFileSync(claudeFile, 'utf8')).toBe('# Custom owner instructions\n');
			expect(fs.readFileSync(agentsFile, 'utf8')).toBe('# Agent notes\n');
		});
	});

	test('T-L4: stop cleanup removes volatile discovery/bridge secrets while keeping playground registrations intact', () => {
		withWorkspaceTmp((dir) => {
			const playground = path.join(dir, 'playground');
			const runRoot = path.join(dir, 'run-root');
			fs.mkdirSync(path.join(runRoot, 'private'), { recursive: true });
			fs.mkdirSync(path.join(runRoot, 'agents'), { recursive: true });

			syncPlayground({
				playground,
				clients: ['claude-code', 'codex'],
				python: 'D:\\venv\\python.exe',
				builder: 'D:\\builder',
				runRoot,
				briefRoot: path.join(dir, 'briefs')
			});

			const bridgeClaude = path.join(runRoot, 'private', 'bridge-claude-code.json');
			const bridgeCodex = path.join(runRoot, 'private', 'bridge-codex.json');
			const ownerToken = path.join(runRoot, 'private', 'owner-token');
			const legacyClaude = path.join(runRoot, 'agents', 'claude.mcp.json');
			const manifest = path.join(runRoot, 'manifest.json');
			const pids = path.join(runRoot, 'pids.json');
			fs.writeFileSync(bridgeClaude, '{"secret":"x"}', 'utf8');
			fs.writeFileSync(bridgeCodex, '{"secret":"y"}', 'utf8');
			fs.writeFileSync(ownerToken, 'persistent-owner-token', 'utf8');
			fs.writeFileSync(legacyClaude, '{}', 'utf8');
			fs.writeFileSync(manifest, '{"epoch":"e1"}', 'utf8');
			fs.writeFileSync(pids, '{"launcher":1}', 'utf8');

			cleanupDiscoveryOnStop(runRoot);

			expect(fs.existsSync(bridgeClaude)).toBe(false);
			expect(fs.existsSync(bridgeCodex)).toBe(false);
			expect(fs.existsSync(legacyClaude)).toBe(false);
			expect(fs.existsSync(manifest)).toBe(false);
			expect(fs.existsSync(path.join(runRoot, 'manifest.last.json'))).toBe(true);
			expect(fs.existsSync(pids)).toBe(false);
			expect(fs.existsSync(ownerToken)).toBe(true);

			// Playground files remain intact
			expect(fs.existsSync(path.join(playground, '.mcp.json'))).toBe(true);
			expect(fs.existsSync(path.join(playground, 'codex-mcp.toml.txt'))).toBe(true);
		});
	});

	test('T-L5: sessions.mjs list, show, and export work cleanly (read-only) on JSONL fixtures', () => {
		withWorkspaceTmp((dir) => {
			const recordRoot = path.join(dir, 'mcp-sessions');
			const dayDir = path.join(recordRoot, '2026-11-30');
			fs.mkdirSync(dayDir, { recursive: true });

			const sessionA = 'abcdef12000000000000000000000001';
			const sessionB = '99887766000000000000000000000002';
			const fileA = path.join(dayDir, 'claude-code-120000-abcdef12.jsonl');
			const fileB = path.join(dayDir, 'codex-121000-99887766.jsonl');

			const rowsA = [
				{
					t: '2026-11-30T12:00:00.000+07:00',
					seq: 1,
					slot: 'claude-code',
					session: sessionA,
					tool: 'describe_scene',
					args: {},
					ok: true,
					result: { ok: true },
					ms: 14,
					revision: 3
				},
				{
					t: '2026-11-30T12:00:02.500+07:00',
					seq: 2,
					slot: 'claude-code',
					session: sessionA,
					tool: 'edit_model',
					args: {},
					ok: true,
					result: { findings: { totals: { ERROR: 0, WARNING: 1, INFO: 0 } } },
					ms: 42,
					revision: 4
				},
				{
					t: '2026-11-30T12:00:05.000+07:00',
					seq: 3,
					slot: 'claude-code',
					session: sessionA,
					tool: 'edit_model',
					args: {},
					ok: false,
					error: { code: 'MODULE_DETACHED', message: 'detached' },
					ms: 9,
					revision: 4
				},
				{ truncated: true }
			];
			const rowsB = [
				{
					t: '2026-11-30T12:10:00.000+07:00',
					seq: 1,
					slot: 'codex',
					session: sessionB,
					tool: 'get_floor_plan',
					args: { moduleId: 'house/ground' },
					ok: true,
					result: { schema: 'sibambo-plan-v1' },
					ms: 21,
					revision: 7
				}
			];

			const rawA = rowsA.map((r) => JSON.stringify(r)).join('\n') + '\n';
			fs.writeFileSync(fileA, rawA, 'utf8');
			fs.writeFileSync(fileB, rowsB.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

			const list = discoverSessions(recordRoot, '2026-11-30');
			expect(list).toHaveLength(2);
			const listText = formatSessionList(list);
			expect(listText).toContain('abcdef12');
			expect(listText).toContain('claude-code');
			expect(listText).toContain('99887766');
			expect(listText).toContain('codex');

			const found = findSession(recordRoot, 'abcdef12');
			const showText = formatSessionShow(found);
			expect(showText).toContain('[TRUNCATED]');
			expect(showText).toContain('findings E:0 W:1 I:0');
			expect(showText).toContain('MODULE_DETACHED');

			// CLI checks (`list`, `show`, `export`, and refusal of C:)
			const cliList = spawnSync(process.execPath, [SESSIONS_SCRIPT, 'list', '--date', '2026-11-30', '--record-root', recordRoot], {
				encoding: 'utf8'
			});
			expect(cliList.status).toBe(0);
			expect(cliList.stdout).toContain('abcdef12');
			expect(cliList.stdout).toContain('5.0s');

			const cliShow = spawnSync(process.execPath, [SESSIONS_SCRIPT, 'show', 'abcdef12', '--record-root', recordRoot], {
				encoding: 'utf8'
			});
			expect(cliShow.status).toBe(0);
			expect(cliShow.stdout).toContain('edit_model');
			expect(cliShow.stdout).toContain('MODULE_DETACHED');

			const exportedPath = path.join(dir, 'exported', 'session-a.jsonl');
			const cliExport = spawnSync(
				process.execPath,
				[SESSIONS_SCRIPT, 'export', 'abcdef12', '--out', exportedPath, '--record-root', recordRoot],
				{ encoding: 'utf8' }
			);
			expect(cliExport.status).toBe(0);
			expect(fs.readFileSync(exportedPath, 'utf8')).toBe(rawA);
			expect(fs.readFileSync(fileA, 'utf8')).toBe(rawA);

			// Refuses C: export target
			const badExport = spawnSync(
				process.execPath,
				[SESSIONS_SCRIPT, 'export', 'abcdef12', '--out', 'C:\\bad.jsonl', '--record-root', recordRoot],
				{ encoding: 'utf8', env: strictStorageEnv() }
			);
			expect(badExport.status).toBe(2);
			expect(badExport.stderr).toContain('C:');

			void exportSession;
		});
	});

	test('P4 legacy moves and Indonesian README docs are present and accurate', () => {
		for (const file of ['run-agent.mjs', 'live-acceptance.mjs', 'restart-check.mjs']) {
			expect(fs.existsSync(path.join(LOCAL_DEMO_DIR, file))).toBe(false);
			const legacyPath = path.join(LOCAL_DEMO_DIR, 'legacy', file);
			expect(fs.existsSync(legacyPath)).toBe(true);
			expect(fs.readFileSync(legacyPath, 'utf8')).toContain('Historical v1.6 harness, not a v2.x gate.');
		}
		expect(fs.existsSync(path.join(LOCAL_DEMO_DIR, 'legacy', 'README.md'))).toBe(true);

		const readme = fs.readFileSync(path.join(LOCAL_DEMO_DIR, 'README.md'), 'utf8');
		expect(readme).toContain('Hubungkan agent');
		expect(readme).toContain('codex-mcp.toml.txt');
		expect(readme).toContain('sessions.mjs');
		expect(readme).toContain('read_guide()');
		expect(readme).toContain('Denah');
		expect(readme).toContain('Unduh SVG');
		expect(readme).toContain('SERVICE_OFFLINE');
		expect(readme).toContain('EDITOR_OFFLINE');
	});
});
