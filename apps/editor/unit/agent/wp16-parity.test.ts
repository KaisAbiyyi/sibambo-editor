import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import schema from '../../src/lib/arch/schemas/model-ops.schema.json';

const root = join(import.meta.dir, '../../src');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
const literals = (source: string, pattern: RegExp) => sorted([...source.matchAll(pattern)].map((m) => m[1]!));

test('WP16 core action parity: every MCP action has a UI sender and vice versa', () => {
	const ui = [read('lib/authoring/model-tools.ts'), read('lib/authoring/ModelingPanel.svelte')].join('\n');
	const uiActions = literals(ui, /(?:controller|this)\.apply\(\s*\{\s*type:\s*['"]([^'"]+)['"]/g);
	const mcp = schema.$defs.modelAction.oneOf.map((v) => v.properties.type.const);
	// Raw is the UI authoring-tools submit path, checked in the next test.
	expect(sorted(mcp.filter((v) => v !== 'raw'))).toEqual(uiActions);
	const protocol = read('lib/authoring/protocol.ts').split('export type ModelAction =')[1]!.split('export type AuthoringCommand')[0]!;
	const core = sorted([...protocol.matchAll(/\|\s*\{\s*type:\s*([^;\n}]+)/g)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!)));
	expect(core).toEqual(sorted(mcp));
});

test('WP16 flat commands parity: only historical extrusion shorthand lacks a direct UI sender', () => {
	const ui = literals(read('lib/authoring/tools.ts'), /this\.submit\(\s*\{\s*kind:\s*['"]([^'"]+)['"]/g);
	const mcp = sorted(schema.$defs.flatCommand.oneOf.map((v) => v.properties.kind.const));
	expect(mcp.filter((v) => v !== 'EXTRUDE_RECTANGLE')).toEqual(ui);
	expect(mcp).toContain('EXTRUDE_RECTANGLE');
});
