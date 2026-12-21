import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { syncPlayground } from '../../../../tooling/local-demo/lib.mjs';

const repo = path.resolve(import.meta.dir, '../../../..');
const settingsFile = path.join('.claude', 'settings.json');

function withWorkspaceTmp(check: (dir: string) => void) {
	const dir = fs.mkdtempSync(path.join(repo, '.tmp-agent-permissions-'));
	try {
		check(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

function options(dir: string) {
	return {
		playground: path.join(dir, 'playground'),
		clients: ['claude-code'],
		python: path.join(dir, 'python.exe'),
		builder: path.join(dir, 'builder'),
		runRoot: path.join(dir, 'run'),
		briefRoot: path.join(dir, 'briefs')
	};
}

test('L1: creates exactly the two project Claude settings', () => {
	withWorkspaceTmp((dir) => {
		const config = options(dir);
		const file = path.join(config.playground, settingsFile);
		const result = syncPlayground(config);
		expect(result.written).toContain(file);
		expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
			enabledMcpjsonServers: ['sibambo'],
			permissions: { allow: ['mcp__sibambo'] }
		});
	});
});

test('L2: merges settings in original order and skips an unchanged write', () => {
	withWorkspaceTmp((dir) => {
		const config = options(dir);
		const file = path.join(config.playground, settingsFile);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, JSON.stringify({
			enabledMcpjsonServers: ['files', 'files'],
			permissions: { allow: ['Read', 'mcp__sibambo', 'Read'], deny: ['Write'] },
			env: { PROJECT_MODE: 'local' }
		}));
		expect(syncPlayground(config).written).toContain(file);
		const raw = fs.readFileSync(file, 'utf8');
		expect(raw.endsWith('\n')).toBe(true);
		expect(JSON.parse(raw)).toEqual({
			enabledMcpjsonServers: ['files', 'sibambo'],
			permissions: { allow: ['Read', 'mcp__sibambo'], deny: ['Write'] },
			env: { PROJECT_MODE: 'local' }
		});
		const second = syncPlayground(config);
		expect(second.written).toEqual([]);
		expect(second.unchanged).toContain(file);
		expect(fs.readFileSync(file, 'utf8')).toBe(raw);
	});
});

test('L3: preserves unreadable JSON and skips settings for opt-out or a different client', () => {
	withWorkspaceTmp((dir) => {
		const config = options(dir);
		const file = path.join(config.playground, settingsFile);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const invalid = '{\r\n  "enabledMcpjsonServers": [';
		fs.writeFileSync(file, invalid);
		const result = syncPlayground(config);
		expect(result.warnings).toEqual([
			'Peringatan: .claude/settings.json tidak bisa dibaca, izin Sibambo tidak ditambahkan.'
		]);
		expect(result.written).not.toContain(file);
		expect(fs.readFileSync(file)).toEqual(Buffer.from(invalid));
		const optedOut = { ...config, playground: path.join(dir, 'opted-out'), agentPermissions: false };
		syncPlayground(optedOut);
		expect(fs.existsSync(path.join(optedOut.playground, '.claude'))).toBe(false);
		const otherClient = { ...config, playground: path.join(dir, 'other-client'), clients: ['codex'] };
		syncPlayground(otherClient);
		expect(fs.existsSync(path.join(otherClient.playground, '.claude'))).toBe(false);
	});
});
