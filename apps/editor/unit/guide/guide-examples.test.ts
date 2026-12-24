/**
 * SIB-MCP-MODELING-001 v2.3 WP10 / CP10 — every ```json example:<name>``` block in the Builder's add-on guide
 * (`service/guide/addon/*.md`) is executed against a fresh document through the real worker dispatcher
 * (`AgentHarness`, no LLM). A write must succeed with zero ERROR findings; an example that carries
 * `expectError` must fail with exactly that code and leave the document unchanged.
 *
 * Example notation (documented in the guide index): `{"tool", "args"}`; `save` stores `{name: "result.path"}` from the
 * reply and a string `"$name"` anywhere in later `args` is replaced by it. Blocks named `<group>.<step>` share one
 * fresh document, in file order; a block without a dot gets its own fresh document.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_ERROR_CATALOGUE } from '../../src/lib/arch/errors.js';
import { graphsEqual } from '../../src/lib/authoring/history.js';
import { TEXTURE_LIBRARY } from '../../src/lib/authoring/textures.js';
import { newDocument } from '../arch/fixtures/agent-harness.js';

const here = dirname(fileURLToPath(import.meta.url));
const BUILDER_ROOT = resolve(process.env.SIBAMBO_BUILDER_ROOT ?? join(here, '../../../../../sibambo-bomc-builder'));
const GUIDE_DIR = join(BUILDER_ROOT, 'service/guide/addon');

const TOPICS = ['index', 'quickstart', 'walls', 'openings', 'slabs', 'spaces', 'perception', 'editing', 'freeform', 'errors', 'recipes', 'brief', 'design-process', 'seeing', 'materials'];
const GUIDE_TOOLS = new Set(['describe_scene', 'describe_element', 'query_region', 'measure', 'check_model', 'get_floor_plan', 'edit_model', 'model_ops', 'undo']);
const WRITE_TOOLS = new Set(['edit_model', 'model_ops', 'undo']);

type Example = { topic: string; name: string; group: string; tool: string; args: Record<string, unknown>; save: Record<string, string>; expectError: string | null };

function readTopic(topic: string): string {
	// Windows checkouts may convert to CRLF; the guide is measured and parsed as LF text.
	return readFileSync(join(GUIDE_DIR, `${topic}.md`), 'utf8').replace(/\r\n/g, '\n');
}

function examplesOf(topic: string): Example[] {
	const out: Example[] = [];
	for (const match of readTopic(topic).matchAll(/```json example:([A-Za-z0-9._-]+)\n([\s\S]*?)\n```/g)) {
		const name = match[1]!;
		let body: any;
		try {
			body = JSON.parse(match[2]!);
		} catch (error) {
			throw new Error(`${topic}.md example:${name} is not valid JSON: ${(error as Error).message}`);
		}
		const keys = Object.keys(body).filter((k) => !['tool', 'args', 'save', 'expectError'].includes(k));
		if (keys.length > 0 || typeof body.tool !== 'string' || typeof body.args !== 'object' || body.args === null || Array.isArray(body.args))
			throw new Error(`${topic}.md example:${name} must be {"tool","args"[,"save"|"expectError"]}.`);
		out.push({ topic, name, group: name.includes('.') ? `${topic}:${name.split('.')[0]}` : `${topic}:${name}`, tool: body.tool, args: body.args, save: body.save ?? {}, expectError: body.expectError ?? null });
	}
	return out;
}

function pick(root: any, path: string): unknown {
	let value: any = root;
	for (const part of path.replace(/\[(\d+)\]/g, '.$1').split('.')) {
		if (value === null || value === undefined) throw new Error(`save path ${path} is undefined at ${part}`);
		value = value[part];
	}
	if (value === undefined) throw new Error(`save path ${path} is undefined`);
	return value;
}

function substitute(value: unknown, saved: Map<string, unknown>): unknown {
	if (typeof value === 'string' && value.startsWith('$')) {
		const key = value.slice(1);
		if (!saved.has(key)) throw new Error(`placeholder ${value} used before it was saved`);
		return saved.get(key);
	}
	if (Array.isArray(value)) return value.map((v) => substitute(v, saved));
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substitute(v, saved)]));
	return value;
}

describe('WP10 / CP10 — guide files', () => {
	test('the Builder guide directory exists and holds exactly the fifteen C16 topics', () => {
		expect(existsSync(GUIDE_DIR), `Builder guide not found at ${GUIDE_DIR}; set SIBAMBO_BUILDER_ROOT`).toBe(true);
		expect(readdirSync(GUIDE_DIR).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort()).toEqual([...TOPICS].sort());
	});

	test('sizes: topics ≤ 8 KiB, index ≤ 2 KiB; the index lists every topic and every tool', () => {
		for (const topic of TOPICS) expect(Buffer.byteLength(readTopic(topic), 'utf8')).toBeLessThanOrEqual(topic === 'index' ? 2048 : 8192);
		const index = readTopic('index');
		for (const topic of TOPICS.filter((t) => t !== 'index')) expect(index).toContain(`| ${topic} |`);
		for (const tool of [...GUIDE_TOOLS, 'read_guide', 'read_brief', 'render_view']) expect(index).toContain(tool);
	});

	test('example blocks are well-formed, uniquely named, and use only guide tools', () => {
		const names = new Set<string>();
		for (const topic of TOPICS) {
			for (const example of examplesOf(topic)) {
				expect(names.has(example.name), `duplicate example name ${example.name}`).toBe(false);
				names.add(example.name);
				expect(GUIDE_TOOLS.has(example.tool), `${example.name}: tool ${example.tool}`).toBe(true);
			}
		}
		expect(names.size).toBeGreaterThanOrEqual(25);
		expect(examplesOf('brief')).toEqual([]);
		expect(examplesOf('design-process')).toEqual([]);
		expect(examplesOf('seeing')).toEqual([]);
	});

	test('recipes holds ≥ 3 runnable edit_model and ≥ 2 runnable model_ops examples; freeform has model_ops examples', () => {
		const recipes = examplesOf('recipes');
		expect(recipes.filter((e) => e.tool === 'edit_model' && e.expectError === null).length).toBeGreaterThanOrEqual(3);
		expect(recipes.filter((e) => e.tool === 'model_ops' && e.expectError === null).length).toBeGreaterThanOrEqual(2);
		expect(examplesOf('freeform').filter((e) => e.tool === 'model_ops').length).toBeGreaterThanOrEqual(3);
		for (const topic of ['walls', 'openings', 'slabs', 'spaces', 'editing', 'perception', 'errors'])
			expect(examplesOf(topic).length, `${topic} has no executable example`).toBeGreaterThanOrEqual(1);
	});

	test('materials.md names every built-in texture with its real size', () => {
		const text = readTopic('materials');
		for (const [key, { size }] of Object.entries(TEXTURE_LIBRARY)) {
			expect(text, `materials.md misses ${key}`).toContain('`' + key + '`');
			expect(text, `${key} size`).toContain(`${size[0]} × ${size[1]}`);
		}
	});

	test('errors.md names every error code of the A16 catalogue and the findings the guide promises', () => {
		const text = readTopic('errors');
		for (const code of Object.keys(AGENT_ERROR_CATALOGUE)) expect(text, `errors.md misses ${code}`).toContain(code);
		for (const code of ['SLAB_SELF_INTERSECTS', 'WALL_DUPLICATE_POINT', 'OPENING_NO_HEAD', 'OPENING_OUTSIDE_HOST', 'OPENING_ACROSS_VERTEX', 'MODULE_ORPHANED', 'WALL_GAP', 'SPACE_NOT_ENCLOSED', 'SPACE_SEED_IN_WALL', 'ROOM_SOLID_LEAK', 'WALL_BASE_MISMATCH', 'DOOR_CLEARANCE'])
			expect(text, `errors.md misses ${code}`).toContain(code);
	});
});

describe('WP10 / CP10 — every guide example executes against a fresh Editor document', () => {
	const groups = new Map<string, Example[]>();
	for (const topic of existsSync(GUIDE_DIR) ? TOPICS.filter((t) => existsSync(join(GUIDE_DIR, `${t}.md`))) : [])
		for (const example of examplesOf(topic)) groups.set(example.group, [...(groups.get(example.group) ?? []), example]);

	test('there are example groups to run', () => {
		expect(groups.size).toBeGreaterThanOrEqual(15);
	});

	for (const [group, examples] of groups) {
		test(`${group} (${examples.map((e) => e.name).join(', ')})`, async () => {
			const harness = await newDocument();
			const saved = new Map<string, unknown>();
			for (const example of examples) {
				const args = substitute(example.args, saved) as Record<string, unknown>;
				const before = harness.state();
				const reply = await harness.call(example.tool, args);
				if (example.expectError !== null) {
					expect(reply.ok, `${example.name} should fail`).toBe(false);
					expect(reply.error.code, `${example.name}: ${JSON.stringify(reply.error)}`).toBe(example.expectError);
					const after = harness.state();
					expect(graphsEqual(after.graph, before.graph), `${example.name} changed the document`).toBe(true);
					expect(after.revision).toBe(before.revision);
					expect(after.undo.length).toBe(before.undo.length);
					continue;
				}
				expect(reply.ok, `${example.name}: ${JSON.stringify(reply.error)}`).toBe(true);
				if (WRITE_TOOLS.has(example.tool)) {
					expect(harness.revision(), `${example.name} did not commit`).toBe(before.revision + 1);
					const totals = reply.result?.findings?.totals;
					// An edit_model receipt always carries its findings diff; a missing one must fail, not skip the check.
					if (example.tool === 'edit_model') expect(totals, `${example.name}: edit_model receipt has no findings.totals`).toBeDefined();
					if (totals) expect(totals.ERROR, `${example.name} receipt reports ERROR findings: ${JSON.stringify(reply.result.findings)}`).toBe(0);
				} else {
					expect(harness.revision(), `${example.name} (a read) changed the revision`).toBe(before.revision);
				}
				for (const [name, path] of Object.entries(example.save)) saved.set(name, pick(reply, path));
			}
			// Whole-document verdict after the group: zero ERROR findings anywhere.
			const check = await harness.text('check_model', { minSeverity: 'ERROR' });
			expect(check, `${group}: ${check}`).toContain('ERROR 0');
		});
	}
});
