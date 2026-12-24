import { describe, expect, test } from 'bun:test';
import { MeshStandardMaterial, Mesh as ThreeMesh, type BufferAttribute } from 'three';
import type { BomcGraph } from '@sibambo/bomc-document';
import { AuthoringClient } from '../../src/lib/authoring/bomc-authoring-client.js';
import { AuthoringWorkerDispatcher } from '../../src/lib/authoring/bomc-authoring.worker.js';
import { buildModelEdit, nextModelSequence, readMetadata, validateAuthoringDocument } from '../../src/lib/authoring/model.js';
import { AUTHORING_PROTOCOL_VERSION, isAuthoringRequest, type ModelAction } from '../../src/lib/authoring/protocol.js';
import { disposeAuthoringProjection, projectAuthoringScene } from '../../src/lib/authoring/scene.js';
import { textureFor, texturePixels } from '../../src/lib/authoring/texture-art.js';
import { archMaterialId, isMaterialTexture, materialTextures, sameTexture, TEXTURE_KEYS, type MaterialTexture } from '../../src/lib/authoring/textures.js';
import editModelSchema from '../../src/lib/arch/schemas/edit-model.schema.json';
import moduleSchema from '../../src/lib/arch/schemas/arch-module-v2.schema.json';
import { AgentHarness, newDocument } from '../arch/fixtures/agent-harness.js';

const DISPLAY = { faceStyle: 'shaded-textures', effects: { xray: false, ambientOcclusion: false } } as const;
const texturesOf = (graph: BomcGraph) => materialTextures(graph.documentId, readMetadata(graph));

const wall = (materialId: string, y = 0) => ({ elementId: `wall-${y}`, kind: 'wall', path: [[0, y], [4, y]], thickness: 0.2, height: 3, baseElevation: 0, materialId });
const brick = (texture?: MaterialTexture) => ({ materialId: 'brick', rgba: [180, 90, 70, 255], opacity: 1, ...(texture ? { texture } : {}) });

async function floor(harness: AgentHarness, at = 0): Promise<string> {
	const reply = await harness.ok('model_ops', { ops: [{ command: { kind: 'CREATE_RECTANGLE', points: [[at, 0, 0], [at + 2, 0, 0], [at + 2, 0, 2], [at, 0, 2]], normal: [0, 1, 0] } }] });
	return reply.entityIds[0];
}
const paint = (faceId: string, texture?: MaterialTexture) => ({ ops: [{ action: { type: 'paint', selection: [{ type: 'face', id: faceId }], name: 'Paint', rgba: [200, 150, 100, 255], opacityU16: 65535, side: 'both', ...(texture ? { texture } : {}) } }] });

function meshesOf(graph: BomcGraph) {
	const projection = projectAuthoringScene({ documentId: graph.documentId, revision: 1, graph } as never, DISPLAY);
	const meshes: ThreeMesh[] = [];
	projection.group.traverse((object) => { if (object instanceof ThreeMesh && object.material instanceof MeshStandardMaterial) meshes.push(object); });
	return { projection, meshes };
}

describe('texture values', () => {
	test('schema, protocol and library list the same keys', () => {
		const keys = [...TEXTURE_KEYS].sort();
		expect([...(editModelSchema as any).$defs.texture.properties.key.enum].sort()).toEqual(keys);
		expect([...(moduleSchema as any).$defs.texture.properties.key.enum].sort()).toEqual(keys);
	});
	test('bad textures are refused', () => {
		for (const good of [{ key: 'brick' }, { key: 'wood', size: [0.05, 20], rotation: 359.5 }]) expect(isMaterialTexture(good)).toBe(true);
		for (const bad of [null, [], {}, { key: 'marble' }, { key: 'toString' }, { key: 'brick', size: [0.01, 1] }, { key: 'brick', size: [1] }, { key: 'brick', size: [NaN, 1] }, { key: 'brick', rotation: 360 }, { key: 'brick', url: 'x' }])
			expect(isMaterialTexture(bad), JSON.stringify(bad)).toBe(false);
	});
	test('a size equal to the default is the same texture', () => {
		expect(sameTexture({ key: 'brick' }, { key: 'brick', size: [0.98, 0.64], rotation: 0 })).toBe(true);
		expect(sameTexture({ key: 'brick' }, { key: 'brick', rotation: 90 })).toBe(false);
		expect(sameTexture(undefined, null)).toBe(true);
		expect(sameTexture({ key: 'brick' }, undefined)).toBe(false);
	});
	test('pixels are deterministic, varied, and continue across the repeat', () => {
		for (const key of TEXTURE_KEYS) {
			const size = 128, data = texturePixels(key, size);
			expect(data).toEqual(texturePixels(key, size));
			const row = (y: number) => Array.from({ length: size }, (_, x) => data[(y * size + x) * 4]!);
			const column = (x: number) => Array.from({ length: size }, (_, y) => data[(y * size + x) * 4]!);
			const gap = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / size;
			// The step over the seam is about as large as the largest step inside the picture.
			const steps = Array.from({ length: size - 1 }, (_, i) => i);
			expect(gap(column(size - 1), column(0)), `${key} left-right seam`).toBeLessThanOrEqual(Math.max(...steps.map((i) => gap(column(i), column(i + 1)))) * 1.1 + 1);
			expect(gap(row(size - 1), row(0)), `${key} top-bottom seam`).toBeLessThanOrEqual(Math.max(...steps.map((i) => gap(row(i), row(i + 1)))) * 1.1 + 1);
			expect(new Set(data).size).toBeGreaterThan(8);
		}
	});
});

describe('textures in the document', () => {
	test('a document without textures carries no texture key', async () => {
		const harness = await newDocument();
		await harness.ok('model_ops', paint(await floor(harness)));
		await harness.ok('edit_model', { changes: [{ op: 'create_module', moduleId: 'a/b', materials: [brick()] }, { op: 'add', moduleId: 'a/b', element: wall('brick') }] });
		const label = harness.graph().instances.find((i) => i.id === harness.graph().rootInstanceId)!.label!;
		expect(label).not.toContain('texture');
	});
	test('paint stores a texture, repaint replaces it, undo and redo restore it', async () => {
		const harness = await newDocument();
		const face = await floor(harness);
		await harness.ok('model_ops', paint(face, { key: 'wood-plank', size: [1, 0.5], rotation: 90 }));
		const painted = harness.graph();
		expect([...texturesOf(painted).values()]).toEqual([{ key: 'wood-plank', size: [1, 0.5], rotation: 90 }]);
		expect(validateAuthoringDocument(painted).editable).toBe(true);
		await harness.ok('undo');
		expect(texturesOf(harness.graph()).size).toBe(0);
		await harness.send('REDO', { expectedRevision: harness.revision() });
		expect(harness.graph()).toEqual(painted);
		await harness.ok('model_ops', paint(face, { key: 'ceramic' }));
		const front = harness.graph().meshes[0]!.faces[0]!.frontMaterialId!;
		expect(texturesOf(harness.graph()).get(front)).toEqual({ key: 'ceramic' });
	});
	test('an architecture texture change is one undoable edit, and removing it works', async () => {
		const harness = await newDocument();
		await harness.ok('edit_model', { changes: [{ op: 'create_module', moduleId: 'a/b', materials: [brick({ key: 'brick' })] }, { op: 'add', moduleId: 'a/b', element: wall('brick') }] });
		const id = archMaterialId(harness.graph().documentId, 'brick');
		expect(texturesOf(harness.graph()).get(id)).toEqual({ key: 'brick' });
		await harness.ok('edit_model', { changes: [{ op: 'set_material', moduleId: 'a/b', material: brick({ key: 'stone' }) }] });
		expect(texturesOf(harness.graph()).get(id)).toEqual({ key: 'stone' });
		await harness.ok('undo');
		expect(texturesOf(harness.graph()).get(id)).toEqual({ key: 'brick' });
		await harness.ok('edit_model', { changes: [{ op: 'set_material', moduleId: 'a/b', material: brick() }] });
		expect(texturesOf(harness.graph()).size).toBe(0);
	});
	test('two modules cannot give one material id different textures', async () => {
		const harness = await newDocument();
		const make = (moduleId: string, texture: MaterialTexture | undefined, y: number) => ({ changes: [{ op: 'create_module', moduleId, materials: [brick(texture)] }, { op: 'add', moduleId, element: wall('brick', y) }] });
		await harness.ok('edit_model', make('a/one', { key: 'brick' }, 0));
		await harness.ok('edit_model', make('a/two', { key: 'brick', size: [0.98, 0.64] }, 5));
		const error = await harness.fails('edit_model', make('a/three', { key: 'stone' }, 10));
		expect(JSON.stringify(error)).toContain('MATERIAL_COLLISION');
	});
	test('bad textures fail both write tools and change nothing', async () => {
		const harness = await newDocument();
		const face = await floor(harness);
		const before = harness.graph();
		await harness.fails('model_ops', paint(face, { key: 'marble' } as never));
		await harness.fails('edit_model', { changes: [{ op: 'create_module', moduleId: 'a/b', materials: [brick({ key: 'brick', size: [0, 1] })] }] });
		expect(harness.graph()).toBe(before);
		const isModelAction = (action: unknown) => isAuthoringRequest({ protocolVersion: AUTHORING_PROTOCOL_VERSION, sessionId: crypto.randomUUID(), requestId: 1, expectedRevision: 1, type: 'COMMAND', data: { kind: 'MODEL_EDIT', path: [], action } });
		const action = { type: 'paint', selection: [{ type: 'face', id: face }], name: 'x', rgba: [1, 2, 3, 255], opacityU16: 1, side: 'both' };
		expect(isModelAction(action)).toBe(true);
		expect(isModelAction({ ...action, texture: { key: 'brick' } })).toBe(true);
		expect(isModelAction({ ...action, texture: { key: 'marble' } })).toBe(false);
	});
	test('damaged texture metadata makes the document read-only', async () => {
		const harness = await newDocument();
		await harness.ok('model_ops', paint(await floor(harness), { key: 'brick' }));
		for (const damage of [
			(t: any) => { t.items[0].materialId = 'missing'; }, (t: any) => { t.items.push(t.items[0]); }, (t: any) => { t.items = []; },
			(t: any) => { t.version = 2; }, (t: any) => { t.items[0].key = 'marble'; }, (t: any) => { t.extra = 1; }
		]) {
			const graph = structuredClone(harness.graph()) as any;
			const root = graph.instances.find((i: any) => i.id === graph.rootInstanceId);
			const label = JSON.parse(root.label);
			damage(label.textures);
			root.label = JSON.stringify(label);
			expect(validateAuthoringDocument(graph).editable).toBe(false);
		}
	});
	test('textures survive writing and reopening a BOMC file', async () => {
		const open = () => {
			class Worker extends EventTarget {
				private readonly dispatcher = new AuthoringWorkerDispatcher((message, transfer) => {
					const data = structuredClone(message, { transfer: transfer ?? [] });
					queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })));
				});
				postMessage(message: unknown, transfer: Transferable[] = []) { const data = structuredClone(message, { transfer }); queueMicrotask(() => this.dispatcher.receive(data)); }
				terminate() {}
			}
			return new AuthoringClient({ sessionId: crypto.randomUUID(), documentIdFactory: () => crypto.randomUUID(), workerFactory: () => new Worker() as unknown as globalThis.Worker });
		};
		const first = open(), second = open();
		try {
			await first.create();
			await first.command({ kind: 'CREATE_RECTANGLE', points: [[0, 0, 0], [2, 0, 0], [2, 0, 3], [0, 0, 3]], normal: [0, 1, 0] });
			const face = first.checkpoint!.snapshot.graph.meshes[0]!.faces[0]!;
			await first.command({ kind: 'MODEL_EDIT', path: [], action: { type: 'paint', selection: [{ type: 'face', id: face.id }], name: 'Deck', rgba: [176, 126, 80, 255], opacityU16: 65535, side: 'both', texture: { key: 'wood-plank', rotation: 45 } } });
			const saved = await first.write();
			const opened = await second.open(saved.ownedBuffer.slice(0));
			if (opened.kind !== 'authoring') throw new Error(opened.reason);
			expect(opened.checkpoint.snapshot.graph).toEqual(first.checkpoint!.snapshot.graph);
			expect([...texturesOf(opened.checkpoint.snapshot.graph).values()]).toEqual([{ key: 'wood-plank', rotation: 45 }]);
		} finally { await first.close(); await second.close(); }
	});
});

describe('textures on screen', () => {
	test('coordinates are metres, upright on walls, and follow a moved object', async () => {
		const harness = await newDocument();
		await harness.ok('model_ops', { ops: [{ command: { kind: 'CREATE_RECTANGLE', points: [[0, 0, 0], [2, 0, 0], [2, 3, 0], [0, 3, 0]], normal: [0, 0, 1] } }] });
		const face = harness.graph().meshes[0]!.faces[0]!.id;
		await harness.ok('model_ops', paint(face, { key: 'plaster', size: [2, 1] }));
		const read = () => {
			const { projection, meshes } = meshesOf(harness.graph());
			const textured = meshes.filter((mesh) => (mesh.material as MeshStandardMaterial).map);
			expect(textured).toHaveLength(1);
			const mesh = textured[0]!, position = mesh.geometry.getAttribute('position') as BufferAttribute, uv = mesh.geometry.getAttribute('uv') as BufferAttribute;
			expect((mesh.material as MeshStandardMaterial).map).toBe(textureFor('plaster'));
			const pairs = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), uv.getX(i), uv.getY(i)] as const);
			disposeAuthoringProjection(projection.group);
			return pairs;
		};
		for (const [x, y, u, v] of read()) { expect(u).toBeCloseTo(x / 2, 6); expect(v).toBeCloseTo(y, 6); }
		const group = await harness.ok('model_ops', { ops: [{ action: { type: 'group', selection: [{ type: 'face', id: face }], containerKind: 'group', name: 'Panel' } }] });
		const before = read().map(([, , u, v]) => [u, v]);
		await harness.ok('model_ops', { ops: [{ action: { type: 'transform', selection: [{ type: 'instance', id: group.entityIds[0] }], delta: [0.37, 0.11, 5], copy: false, count: 1, spacing: 'multiply', radial: null } }] });
		expect(read().map(([, , u, v]) => [u, v])).toEqual(before);
	});
	test('faces without a material of their own take the texture of their painted container', async () => {
		const harness = await newDocument();
		const face = await floor(harness);
		const group = await harness.ok('model_ops', { ops: [{ action: { type: 'group', selection: [{ type: 'face', id: face }], containerKind: 'group', name: 'Deck' } }] });
		await harness.ok('model_ops', { ops: [{ action: { type: 'paint', selection: [{ type: 'instance', id: group.entityIds[0] }], name: 'Wood', rgba: [176, 126, 80, 255], opacityU16: 65535, side: 'both', texture: { key: 'wood' } } }] });
		const { projection, meshes } = meshesOf(harness.graph());
		expect(meshes.map((mesh) => (mesh.material as MeshStandardMaterial).map)).toEqual([textureFor('wood')]);
		disposeAuthoringProjection(projection.group);
	});
	test('building an edit never changes a caller-owned graph', async () => {
		const harness = await newDocument();
		const face = await floor(harness);
		const graph = structuredClone(harness.graph()) as BomcGraph;
		const action: ModelAction = { type: 'paint', selection: [{ type: 'face', id: face }], name: 'Tile', rgba: [255, 255, 255, 255], opacityU16: 65535, side: 'front', texture: { key: 'ceramic' } };
		const before = structuredClone(graph);
		buildModelEdit(graph, [], action, nextModelSequence(graph));
		expect(graph).toEqual(before);
	});
});
