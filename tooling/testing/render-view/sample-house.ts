/** A small house with a gable roof, built only through the agent tools. */
import { AuthoringClient } from '../../../apps/editor/src/lib/authoring/bomc-authoring-client';
import { AuthoringWorkerDispatcher } from '../../../apps/editor/src/lib/authoring/bomc-authoring.worker';
import { TEXTURE_KEYS, type TextureKey } from '../../../apps/editor/src/lib/authoring/textures';
import type { AgentToolName } from '../../../apps/editor/src/lib/authoring/protocol';
import { opening, wall } from '../../../apps/editor/unit/arch/fixtures/modules';

class InlineWorker extends EventTarget {
	private readonly dispatcher = new AuthoringWorkerDispatcher((message) => {
		const data = structuredClone(message);
		queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })));
	});
	postMessage(message: unknown) { this.dispatcher.receive(structuredClone(message)); }
	terminate() {}
}

type P3 = [number, number, number];
export type Paint = Record<'wall' | 'floor' | 'roof' | 'lawn', { rgba: [number, number, number, number]; texture?: unknown }>;
export const PLAIN: Paint = {
	wall: { rgba: [236, 226, 208, 255] }, floor: { rgba: [201, 160, 112, 255] },
	roof: { rgba: [168, 82, 58, 255] }, lawn: { rgba: [122, 158, 96, 255] }
};

export const TEXTURED: Paint = {
	wall: { rgba: [186, 98, 70, 255], texture: { key: 'brick' } }, floor: { rgba: [232, 226, 214, 255], texture: { key: 'ceramic' } },
	roof: { rgba: [186, 92, 64, 255], texture: { key: 'roof-tile' } }, lawn: { rgba: [124, 166, 84, 255], texture: { key: 'grass' } }
};

async function open() {
	const client = new AuthoringClient({ workerFactory: () => new InlineWorker() as unknown as Worker });
	const call = async (tool: AgentToolName, args: Record<string, unknown>) => {
		const write = tool === 'edit_model' || tool === 'model_ops';
		const reply = await client.agent({ tool, args, slot: 'sample', context: { mode: 'authoring', path: [], selection: [] } }, write ? 'current' : null);
		if (!reply.toolResult.ok) throw new Error(`${tool}: ${JSON.stringify(reply.toolResult.error)}`);
		return reply.toolResult.result as Record<string, any>;
	};
	await client.create();
	return { client, call };
}

export async function sampleHouse(paint: Paint = PLAIN) {
	const { client, call } = await open();
	const ring: [number, number][] = [[0, 0], [9, 0], [9, 7], [0, 7]];
	const outline: [number, number][] = [[-0.15, -0.15], [9.15, -0.15], [9.15, 7.15], [-0.15, 7.15]];
	const lawn: [number, number][] = [[-3, -4], [12, -4], [12, 9], [-3, 9]];
	await call('edit_model', { changes: [
		{ op: 'create_module', moduleId: 'rumah/lantai-1', name: 'Lantai 1' },
		...(['wall', 'floor', 'lawn'] as const).map((id) => ({ op: 'set_material', moduleId: 'rumah/lantai-1', material: { materialId: `m-${id}`, opacity: 1, ...paint[id] } })),
		...[
			wall('shell', ring, { closed: true, side: 'right', height: 3, materialId: 'm-wall' }),
			wall('mid', [[5, 0], [5, 7]], { height: 3, materialId: 'm-wall' }),
			wall('bath', [[5, 4], [9, 4]], { height: 3, materialId: 'm-wall' }),
			opening('door', 'shell', 1, 1, 2.2, 0, 'door'), opening('win-front', 'shell', 6, 1.8, 1.4, 0.9, 'window'),
			opening('win-side', 'shell', 11, 1.4, 1.4, 0.9, 'window'), opening('win-back', 'shell', 21, 2, 1.4, 0.9, 'window'),
			opening('inner', 'mid', 2, 0.9, 2.1, 0, 'door'),
			{ elementId: 'floor', kind: 'slab', outline, holes: [], thickness: 0.15, topElevation: 0, materialId: 'm-floor' },
			{ elementId: 'lawn', kind: 'slab', outline: lawn, holes: [], thickness: 0.1, topElevation: -0.15, materialId: 'm-lawn' }
		].map((element) => ({ op: 'add', moduleId: 'rumah/lantai-1', element }))
	] });
	// Roof in the Editor frame: (x, up, -y).
	const at = ([x, y, z]: P3): P3 => [x, z, -y || 0];
	const slope = (a: P3, b: P3, c: P3, d: P3, normal: P3) => ({ command: { kind: 'CREATE_FACE_LOOP', points: [a, b, c, d].map(at), normal: at(normal) } });
	const s = Math.hypot(2.4, 4.3), n = (y: number): P3 => [0, y * 2.4 / s, 4.3 / s];
	const roof = await call('model_ops', { ops: [
		slope([-0.8, -0.8, 2.9], [9.8, -0.8, 2.9], [9.8, 3.5, 5.3], [-0.8, 3.5, 5.3], n(-1)),
		slope([-0.8, 3.5, 5.3], [9.8, 3.5, 5.3], [9.8, 7.8, 2.9], [-0.8, 7.8, 2.9], n(1))
	] });
	const faces = client.checkpoint!.snapshot.graph.meshes.find((mesh) => mesh.definitionId === client.checkpoint!.snapshot.graph.rootDefinitionId)!.faces;
	await call('model_ops', { ops: [{ action: { type: 'paint', selection: faces.map((face) => ({ type: 'face', id: face.id })), name: 'Genteng', opacityU16: 65535, side: 'both', ...paint.roof } }] });
	return { client, call, roof, snapshot: client.checkpoint!.snapshot };
}

/** Every built-in texture on its own 1.8 m board. */
export async function swatches() {
	const { client, call } = await open();
	const tints: Partial<Record<TextureKey, [number, number, number]>> = {
		brick: [186, 98, 70], stone: [168, 160, 148], 'wood-plank': [176, 126, 80], wood: [168, 112, 68], 'roof-tile': [186, 92, 64],
		'roof-metal': [120, 134, 146], grass: [124, 166, 84], paving: [178, 128, 110], gravel: [190, 184, 172], concrete: [190, 188, 184]
	};
	for (const [index, key] of TEXTURE_KEYS.entries()) {
		const x = (index % 5) * 2, y = -Math.floor(index / 5) * 2;
		await call('model_ops', { ops: [{ command: { kind: 'CREATE_RECTANGLE', points: [[x, y, 0], [x + 1.8, y, 0], [x + 1.8, y + 1.8, 0], [x, y + 1.8, 0]], normal: [0, 0, 1] } }] });
		const mesh = client.checkpoint!.snapshot.graph.meshes[0]!;
		const face = mesh.faces.find((f) => f.outer.some((v) => mesh.positions[v * 3] === x && mesh.positions[v * 3 + 1] === y))!;
		await call('model_ops', { ops: [{ action: { type: 'paint', selection: [{ type: 'face', id: face.id }], name: key, rgba: [...(tints[key] ?? [240, 236, 228]), 255], opacityU16: 65535, side: 'both', texture: { key } } }] });
	}
	return { client, snapshot: client.checkpoint!.snapshot };
}
