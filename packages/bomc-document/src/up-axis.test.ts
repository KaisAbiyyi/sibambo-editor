import { describe, expect, test } from 'bun:test';
import { BomcLoader } from '../../e4-import/src/bomc-loader.js';
import { BomcDocument, deriveGraphBounds } from './document.js';
import { loadSection, parseDirectory } from './binary.js';
import { readWebBomc } from './reader.js';
import { BomcWriter } from './writer.js';
import type { BomcGraph } from './types.js';
import { createExtrusionPositiveGraph, createNestedGraph, createSharedGraph } from './test-fixtures/documents.js';

// Written by the Editor at 26d5f62, before the fix, from createExtrusionPositiveGraph().
const LEGACY_BOX = 'Qk9NQw0KGgoBAAIABAMCAREAAAAOAAAAIAAAAAAAAAABAAEAcAEAACYAAABeAAAAAQAAAAt2Eb4CAAEAmAEAAI0AAACvAQAACwAAAFpLIN0FAAAAKAIAADUAAAA1AAAAAQAAAJNGFYIGAAEAYAIAAB0AAABUAAAABgAAAJNF8DAHAAEAgAIAAC8AAAD8AAAAAQAAALoy94kIAAEAsAIAADcAAABQAAAAAQAAALig/QYJAAEA6AIAACIAAACcAAAABgAAAA/RvDkLAAAAEAMAAAsAAAALAAAAAQAAAJNBHuwMAAAAIAMAABYAAAAWAAAAAQAAANwMIZINAAEAOAMAABoAAABsAAAAAQAAAPpT8QEOAAAAWAMAADwAAAA8AAAADAAAAEiwZ/QRAAAAmAMAABgAAAAYAAAAAQAAAKUF35cUAAEAsAMAABIAAABMAAAAAQAAAA86xNLxAAAAyAMAADIAAAAyAAAAAQAAAJQw5rF4nGNkZGRlIAwcINQHewj9AEozMDACMRuUhmEQ4AHi/wwAeVwDrAAAeJyF0M0JAkEMhuH1KN4sQxDWv8tgFXYw7GYxh0lkJiPbgK3Yiq1Yht+ehUnghUCeU1Zd121QWRbMFl3RiF7ojT7oi9YwO3RDi6fZci2ssn9oYeMnTTxbzRT+L2HEUbCqhKxqLalDTSQWUmRpuCkOFHoPHDxw9MDJA2cPXBqApVgUIOcrico99D+zlpnGAAAAAQEAAAEAAAAACAAAAAAAAAAGAAAAAAAAAAwAAAAAAAAA/AAAAAAAAABQAAAAAAAAAAAAAAAAAAB4nGMEAjYGBgZ0jAn+4wAgE4BmgAELGAAA5VcYTQAAAHicY2RkYOBgYGA4AMRUBg74xT/YY5fGJQ4DD2DyaOaji8PMgYujmf/AHgAauAsDAHicY2RgYJAAYhUkmo2RkZGDiYmJl4mDkRWGWTnYgOIszCAZZhaQHCcXSAZBsnIwMrEBAEA5AZIAeJxjZGZgYGNgYJgAxNjBh/04xO3xq0OXJ1U/AwMAtxkJNQAAAAAAAAEBAQABAAAAAQEAAAAAAAABAQEBAQEAAAEAAAAJAf8AAP//AQD/AAB4nGNkZGAAIoYEIIaAD/ZwJlZAvjwA9GAD8QAAAAAAAAEBAAAMAAAAGAAAAP///////////////wAAAAAAAAAAAAAAAAABAAMABAECAQUCAwIGAwcEBQQHBQYGBwAAAAAGAAAABgAAAAAAAAAAAAAAAAAAAAAAAAB4nGNkYGSgFDCCAJAGAAEAAAgAAAAAAABCV0VCAQABAAEAAAAAAAAAAAAAAAIAAAAAAQAAAAEAAAAGAAAAAQAAAAEKAwQFBgcICQ==';
const fixtures: ReadonlyArray<[string, () => BomcGraph]> = [
	['box', createExtrusionPositiveGraph], ['nested', createNestedGraph], ['shared', createSharedGraph]
];

async function write(graph: BomcGraph) {
	const document = BomcDocument.fromGraph(graph);
	try { return (await new BomcWriter(document, { compressionMode: 'auto' }).write()).bytes; } finally { document.dispose(); }
}
async function read(bytes: Uint8Array) {
	const document = await readWebBomc(bytes.slice());
	try { return document.snapshot().graph; } finally { document.dispose(); }
}
async function section(bytes: Uint8Array, type: number) {
	const raw = await loadSection(bytes, parseDirectory(bytes, 'web-core').sections.find((entry) => entry.type === type)!);
	return new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
}

describe('BOMC up axis (SIB-BOMC-UP-AXIS-001)', () => {
	for (const [name, factory] of fixtures) {
		test(`${name}: the file is +Z up and every reader sees the Editor's own bounds`, async () => {
			const graph = factory();
			const bytes = await write(graph);
			const transforms = await section(bytes, 13);
			expect(Array.from({ length: 12 }, (_, index) => transforms.getFloat64(12 + index * 8, true))).toEqual([1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0]);
			const loaded = await new BomcLoader().load(bytes.slice().buffer as ArrayBuffer, '', { prepareSolid: false });
			// Readers leave hidden instances out of their bounds.
			const bounds = deriveGraphBounds({ ...graph, instances: graph.instances.filter((row) => row.visible) });
			for (const [index, axis] of (['x', 'y', 'z'] as const).entries()) {
				expect(loaded.bounds.min[axis]).toBeCloseTo(bounds.min[index]!, 5);
				expect(loaded.bounds.max[axis]).toBeCloseTo(bounds.max[index]!, 5);
			}
		});

		test(`${name}: reopening returns the identical graph`, async () => {
			expect(await read(await write(factory()))).toStrictEqual(BomcDocument.fromGraph(factory()).snapshot().graph);
		});
	}

	test('a file saved before the fix still opens as the same graph, and saving it heals the file', async () => {
		const legacy = Uint8Array.from(Buffer.from(LEGACY_BOX, 'base64'));
		const graph = await read(legacy);
		expect(graph).toStrictEqual(BomcDocument.fromGraph(createExtrusionPositiveGraph()).snapshot().graph);
		const healed = await write(graph);
		expect((await section(healed, 13)).getFloat64(12 + 5 * 8, true)).toBe(1);
		expect(await write(await read(healed))).toEqual(healed);
	});
});
