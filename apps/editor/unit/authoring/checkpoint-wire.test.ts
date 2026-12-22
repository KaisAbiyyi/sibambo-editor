import { describe, expect, test } from 'bun:test';
import { BomcDocument, isImmutableRow } from '@sibambo/bomc-document/document';
import type { BomcGraph, Mesh } from '@sibambo/bomc-document';
import { AuthoringWorkerDispatcher } from '../../src/lib/authoring/bomc-authoring.worker.js';
import { AuthoringClient } from '../../src/lib/authoring/bomc-authoring-client.js';
import { CheckpointDecoder, CheckpointEncoder } from '../../src/lib/authoring/checkpoint-wire.js';
import { validateEditableSubset } from '../../src/lib/authoring/geometry.js';
import { buildModelEdit } from '../../src/lib/authoring/model.js';

/** The real worker boundary: encoded, cloned. `tamper` can damage one message in transit. */
class WireWorker extends EventTarget {
	readonly originals: any[] = [];
	bytes = 0;
	terminated = false;
	tamper: ((message: any) => any) | null = null;
	private readonly dispatcher: AuthoringWorkerDispatcher;
	constructor() {
		super();
		const encoder = new CheckpointEncoder();
		this.dispatcher = new AuthoringWorkerDispatcher((message, transfer) => {
			if ((message as any).event === 'RESULT') this.originals.push(message);
			let data: any = structuredClone(encoder.encode(message), { transfer: transfer ?? [] });
			this.bytes = JSON.stringify(data).length;
			if (this.tamper) { data = this.tamper(data); this.tamper = null; }
			queueMicrotask(() => { if (!this.terminated) this.dispatchEvent(new MessageEvent('message', { data })); });
		});
	}
	postMessage(message: unknown, transfer: Transferable[] = []) {
		const data = structuredClone(message, { transfer });
		queueMicrotask(() => this.dispatcher.receive(data));
	}
	terminate() { this.terminated = true; }
}

function setup() {
	const workers: WireWorker[] = [];
	const client = new AuthoringClient({ workerFactory: () => { const worker = new WireWorker(); workers.push(worker); return worker as unknown as Worker; } });
	return { client, workers };
}
const rectangle = (client: AuthoringClient, i: number) => client.command({ kind: 'CREATE_RECTANGLE', first: [i * 2, 0, 0], opposite: [i * 2 + 1, 0, 1] });
const graphOf = (client: AuthoringClient) => client.checkpoint!.snapshot.graph;

describe('checkpoint transport', () => {
	test('every reply decodes to exactly the checkpoint the worker holds, through 50 edits, undo and redo', async () => {
		const { client, workers } = setup();
		let seed = 7;
		const random = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
		try {
			await client.create();
			let created = 0;
			for (let step = 0; step < 50; step += 1) {
				const roll = random(10);
				if (roll < 5 || created < 3) await rectangle(client, created++);
				else if (roll < 7) {
					const faces = graphOf(client).meshes[0]?.faces ?? [];
					const face = faces[random(faces.length || 1)];
					if (face) await client.command({ kind: 'PUSH_PULL_FACE', faceId: face.id, distance: 0.25 }).catch(() => undefined);
				} else if (roll < 9) await client.undo().catch(() => undefined);
				else await client.redo().catch(() => undefined);
				const sent = workers[0]!.originals.at(-1).result.checkpoint;
				expect(client.checkpoint!).toEqual(structuredClone(sent));
			}
			expect(workers).toHaveLength(1);
		} finally { await client.close(); }
	}, 30_000);

	test('an untouched row keeps its identity and the message stays small', async () => {
		const { client, workers } = setup();
		try {
			await client.create();
			for (let i = 0; i < 40; i += 1) await rectangle(client, i);
			const before = graphOf(client);
			expect(isImmutableRow(before)).toBe(true);
			await client.command({ kind: 'MODEL_EDIT', path: [], action: { type: 'guide', guideKind: 'line', start: [0, 0, 0], end: [1, 0, 0] } });
			expect(graphOf(client)).not.toBe(before);
			expect(graphOf(client).meshes[0]).toBe(before.meshes[0]!);
			const full = JSON.stringify(client.checkpoint).length;
			expect(workers[0]!.bytes).toBeLessThan(full / 10);
			expect(graphOf(client).materials[0]).toBe(before.materials[0]);
		} finally { await client.close(); }
	});

	test('a reply naming an unknown row restarts the worker from the complete checkpoint', async () => {
		const { client, workers } = setup();
		try {
			await client.create();
			await rectangle(client, 0);
			const before = structuredClone(graphOf(client));
			workers[0]!.tamper = (message) => { message.result.checkpoint.graph.value.meshes = [999_999]; return message; };
			await rectangle(client, 1).catch(() => undefined);
			for (let i = 0; i < 200 && (client.isRestoring || workers.length < 2); i += 1) await new Promise((resolve) => setTimeout(resolve, 1));
			expect(workers).toHaveLength(2);
			const faces = graphOf(client).meshes[0]!.faces.map((face) => face.id);
			expect(faces).toContain(before.meshes[0]!.faces[0]!.id);
			const count = faces.length;
			await rectangle(client, 5);
			expect(graphOf(client).meshes[0]!.faces).toHaveLength(count + 1);
		} finally { await client.close(); }
	});

	test('messages without references pass through unchanged', () => {
		const plain = { event: 'RESULT', result: { checkpoint: { snapshot: {}, sequence: 1 } } };
		expect((new CheckpointDecoder().decode(plain) as any).result.checkpoint).toBe(plain.result.checkpoint);
	});
});

describe('checks are only skipped for the exact same immutable rows', () => {
	async function sample(): Promise<BomcGraph> {
		const { client } = setup();
		await client.create();
		await rectangle(client, 0);
		await rectangle(client, 1);
		const graph = graphOf(client);
		await client.close();
		return graph;
	}

	test('a damaged mesh with an accepted ID is rejected by the document', async () => {
		const graph = await sample();
		const mesh = graph.meshes[0]!;
		const lifted: Mesh = { ...mesh, positions: mesh.positions.map((value, index) => index === 1 ? value + 0.5 : value) };
		// The faces are the very objects that already passed; only a coordinate changed.
		expect(lifted.faces[0]).toBe(mesh.faces[0]!);
		expect(() => BomcDocument.fromGraph({ ...graph, meshes: [lifted] })).toThrow('planar');
		const document = BomcDocument.fromGraph(graph);
		expect(() => document.transact([{ type: 'put-mesh', value: lifted }])).toThrow('planar');
		const missing = { ...mesh, positions: mesh.positions.slice(0, 3) };
		expect(() => document.transact([{ type: 'put-mesh', value: missing }])).toThrow('missing position');
		expect(document.snapshot().graph).toEqual(graph);
	});

	test('duplicate faces and unknown materials are rejected although each face passed before', async () => {
		const graph = await sample();
		const mesh = graph.meshes[0]!;
		expect(() => BomcDocument.fromGraph({ ...graph, meshes: [{ ...mesh, faces: [mesh.faces[0]!, mesh.faces[0]!] }] })).toThrow();
		expect(() => BomcDocument.fromGraph({ ...graph, materials: [] })).toThrow();
		expect(validateEditableSubset({ ...graph, materials: [] }).editable).toBe(false);
	});

	test('the editor check sees a change made to a caller-owned graph', async () => {
		const graph = structuredClone(await sample()) as any;
		expect(validateEditableSubset(graph).editable).toBe(true);
		graph.meshes[0].faces[0].normal = graph.meshes[0].faces[0].normal.map((value: number) => -value);
		expect(validateEditableSubset(graph).editable).toBe(false);
	});

	test('building an edit does not freeze or change a caller-owned graph', async () => {
		const graph = structuredClone(await sample()) as any;
		const copy = structuredClone(graph);
		buildModelEdit(graph, [], { type: 'raw', command: { kind: 'PUSH_PULL_FACE', faceId: graph.meshes[0].faces[0].id, distance: 0.5 } }, 50);
		expect(graph).toEqual(copy);
		expect(Object.isFrozen(graph.meshes[0])).toBe(false);
		expect(Object.isFrozen(graph.instances[0])).toBe(false);
	});
});
