// SIB-EXP-ONBOARD-001 L-T1..L-T3: SILABS brief root defaults, registrations and the Antigravity slot.
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import {
	assertNotCDrive,
	buildAntigravityMcpConfig,
	DEFAULT_BRIEF_ROOT_WIN,
	defaultLocalDemoPaths,
	parseClients,
	SUPPORTED_CLIENTS,
	syncPlayground
} from '../../../../tooling/local-demo/lib.mjs';

const REPO_ROOT = path.resolve(import.meta.dir, '../../../..');

function withWorkspaceTmp(fn: (dir: string) => void) {
	const dir = fs.mkdtempSync(path.join(REPO_ROOT, '.tmp-brief-root-'));
	try {
		fn(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

describe('SIB-EXP-ONBOARD-001 brief root and Antigravity (L-T1 .. L-T3)', () => {
	test('L-T1: brief root defaults; strict C: is refused', () => {
		expect(DEFAULT_BRIEF_ROOT_WIN).toBe('D:\\projects\\sibambo\\outputs\\silabs-briefs');
		const editorRoot = 'E:\\work\\sibambo\\sibambo-editor';
		expect(defaultLocalDemoPaths({ platform: 'win32', editorRoot }).briefRoot).toBe(DEFAULT_BRIEF_ROOT_WIN);
		expect(defaultLocalDemoPaths({ platform: 'win32', editorRoot, allowAnyDrive: true }).briefRoot).toBe('E:\\work\\sibambo\\outputs\\silabs-briefs');
		expect(defaultLocalDemoPaths({ platform: 'linux', editorRoot: '/w/sibambo/sibambo-editor' }).briefRoot).toBe(path.join('/w/sibambo/sibambo-editor', '..', 'outputs', 'silabs-briefs'));
		expect(() => assertNotCDrive('C:\\briefs', '--brief-root', 'win32', {})).toThrow(/--brief-root must not be on C:/);
		expect(() => assertNotCDrive('C:\\briefs', '--brief-root', 'win32', { SIBAMBO_ALLOW_ANY_DRIVE: '1' })).not.toThrow();
		withWorkspaceTmp((dir) => {
			expect(() => syncPlayground({
				playground: path.join(dir, 'pg'), clients: ['codex'], python: 'D:\\py.exe', builder: 'D:\\b',
				runRoot: path.join(dir, 'run'), briefRoot: 'C:\\briefs', platform: 'win32', env: {}
			})).toThrow(/--brief-root/);
		});
	});

	test('L-T2: Claude, Codex and Antigravity registrations carry SIBAMBO_BRIEF_ROOT; no secrets', () => {
		withWorkspaceTmp((dir) => {
			const playground = path.join(dir, 'playground');
			const runRoot = path.join(dir, 'run-root');
			const briefRoot = path.join(dir, 'briefs');
			const builder = path.join(dir, 'builder');
			const python = path.join(dir, 'venv', 'python.exe');
			const res = syncPlayground({ playground, clients: ['claude-code', 'codex', 'antigravity', 'other'], python, builder, runRoot, briefRoot });
			expect(res.written).toHaveLength(3);
			expect(fs.statSync(briefRoot).isDirectory()).toBe(true);

			const claude = JSON.parse(fs.readFileSync(path.join(playground, '.mcp.json'), 'utf8'));
			expect(claude.mcpServers.sibambo.env.SIBAMBO_BRIEF_ROOT).toBe(briefRoot);
			const codex = fs.readFileSync(path.join(playground, 'codex-mcp.toml.txt'), 'utf8');
			const lines = codex.split('\n');
			const runIdx = lines.findIndex((l) => l.startsWith('SIBAMBO_LOCAL_RUN_ROOT = '));
			expect(lines[runIdx + 1]).toBe(`SIBAMBO_BRIEF_ROOT = ${JSON.stringify(briefRoot)}`);

			const agPath = path.join(playground, '.agents', 'mcp_config.json');
			const agRaw = fs.readFileSync(agPath, 'utf8');
			const ag = JSON.parse(agRaw);
			expect(ag).toEqual(buildAntigravityMcpConfig({ python, builder, runRoot, briefRoot }));
			expect(Object.keys(ag.mcpServers)).toEqual(['sibambo']);
			expect(ag.mcpServers.sibambo).toEqual({
				command: python,
				args: ['-m', 'service.stdio_bridge'],
				env: {
					PYTHONPATH: builder,
					PYTHONDONTWRITEBYTECODE: '1',
					SIBAMBO_LOCAL_RUN_ROOT: runRoot,
					SIBAMBO_BRIEF_ROOT: briefRoot,
					SIBAMBO_CLIENT_SLOT: 'antigravity'
				}
			});
			expect('type' in ag.mcpServers.sibambo).toBe(false);

			for (const text of [JSON.stringify(claude), codex, agRaw]) {
				expect(text).not.toMatch(/[0-9a-f]{64}/i);
				expect(text).not.toMatch(/owner[_-]?token|session[_-]?key|ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|secret/i);
			}

			// Without the antigravity slot no .agents folder is written.
			const pg2 = path.join(dir, 'pg2');
			syncPlayground({ playground: pg2, clients: ['claude-code'], python, builder, runRoot, briefRoot });
			expect(fs.existsSync(path.join(pg2, '.agents'))).toBe(false);
		});
	});

	test('L-T3: parseClients accepts antigravity and still rejects unknown slots', () => {
		expect(SUPPORTED_CLIENTS).toEqual(['claude-code', 'codex', 'antigravity', 'other']);
		expect(parseClients('antigravity')).toEqual(['antigravity']);
		expect(parseClients()).toEqual(['claude-code', 'codex', 'antigravity', 'other']);
		expect(parseClients('codex,antigravity,codex')).toEqual(['codex', 'antigravity']);
		expect(() => parseClients('antigravity,gemini')).toThrow(/unknown client "gemini"/);
	});
});
