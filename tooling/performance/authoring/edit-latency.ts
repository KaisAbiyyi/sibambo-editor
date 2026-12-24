/**
 * Edit latency from an agent call to a projected scene, without a browser or GPU.
 * Real client + real worker dispatcher; structuredClone stands in for postMessage.
 *   bun tooling/performance/authoring/edit-latency.ts [out.json]
 */
import { AuthoringClient } from '../../../apps/editor/src/lib/authoring/bomc-authoring-client';
import { AuthoringWorkerDispatcher } from '../../../apps/editor/src/lib/authoring/bomc-authoring.worker';
import { CheckpointEncoder } from '../../../apps/editor/src/lib/authoring/checkpoint-wire';
import { projectAuthoringScene } from '../../../apps/editor/src/lib/authoring/scene';
import type { AgentToolName } from '../../../apps/editor/src/lib/authoring/protocol';
import { opening, space, wall } from '../../../apps/editor/unit/arch/fixtures/modules';


let cloneMs = 0;
class AdapterWorker extends EventTarget {
	private readonly dispatcher: AuthoringWorkerDispatcher;
	constructor() {
		super();
		const wire = new CheckpointEncoder();
		this.dispatcher = new AuthoringWorkerDispatcher((message, transfer) => {
			const t = performance.now();
			const data = structuredClone(wire.encode(message), transfer ? { transfer } : undefined);
			cloneMs += performance.now() - t;
			queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })));
		});
	}
	postMessage(message: unknown) { this.dispatcher.receive(structuredClone(message)); }
	terminate() {}
}

const context = { mode: 'authoring' as const, path: [], selection: [] };
const display = { faceStyle: 'shaded', effects: {} } as unknown as Parameters<typeof projectAuthoringScene>[1];
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

class Bench {
	readonly client = new AuthoringClient({ workerFactory: () => new AdapterWorker() as unknown as Worker });
	async call(tool: AgentToolName, args: Record<string, unknown>) {
		cloneMs = 0;
		const start = performance.now();
		const reply = await this.client.agent({ tool, args, slot: 'claude-code', context }, 'current');
		const edited = performance.now();
		if (!reply.toolResult.ok) throw new Error(JSON.stringify(reply.toolResult.error).slice(0, 400));
		const clone = cloneMs;
		projectAuthoringScene(this.client.checkpoint!.snapshot, display).group.clear();
		return { edit: edited - start, clone, project: performance.now() - edited };
	}
	faces() { return this.client.checkpoint!.snapshot.graph.meshes.reduce((n, m) => n + m.faces.length, 0); }
}

type Vec2 = [number, number];
function room(moduleId: string, i: number) {
	const x = (i % 8) * 5, y = Math.floor(i / 8) * 4;
	const ring: Vec2[] = [[x, y], [x + 4, y], [x + 4, y + 3], [x, y + 3]];
	return [
		wall(`wall-${i}`, ring, { closed: true, side: 'right' }),
		opening(`door-${i}`, `wall-${i}`, 1, 0.9, 2.1, 0, 'door'),
		{ elementId: `slab-${i}`, kind: 'slab', outline: ring, holes: [], thickness: 0.2, topElevation: 0 },
		space(`space-${i}`, `Room ${i + 1}`, [x + 2, y + 1.5])
	].map((element) => ({ op: 'add', moduleId, element }));
}
const rect = (i: number, y: number) => {
	const x = (i % 32) * 2, z = Math.floor(i / 32) * 2;
	return { command: { kind: 'CREATE_RECTANGLE', points: [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]], normal: [0, 1, 0] } };
};

async function repeat(bench: Bench, times: number, step: (i: number) => ReturnType<Bench['call']>) {
	const rows = [];
	for (let i = 0; i < times; i++) rows.push(await step(i));
	return {
		faces: bench.faces(), samples: times,
		editMs: Math.round(median(rows.map((r) => r.edit))), cloneMs: Math.round(median(rows.map((r) => r.clone))),
		projectMs: Math.round(median(rows.map((r) => r.project)))
	};
}

const out: Record<string, unknown> = {};
const house = new Bench();
await house.client.create();
const modules = 6, perModule = 8;
let t = performance.now();
for (let m = 0; m < modules; m++) {
	const id = `house/zone-${m}`;
	await house.call('edit_model', { changes: [{ op: 'create_module', moduleId: id, name: id }, ...Array.from({ length: perModule }, (_, k) => room(id, m * perModule + k)).flat()] });
}
out.houseBuildMs = Math.round(performance.now() - t);
out.wallEdit = await repeat(house, 7, (i) => house.call('edit_model', { changes: [{ op: 'update', moduleId: 'house/zone-0', elementId: 'wall-0', set: { height: 2.6 + i * 0.05 } }] }));
out.freeform1OnHouse = await repeat(house, 5, (i) => house.call('model_ops', { ops: [rect(i, 10)] }));
out.freeform32OnHouse = await repeat(house, 1, () => house.call('model_ops', { ops: Array.from({ length: 32 }, (_, k) => rect(k + 32, 10)) }));

const freeform = new Bench();
await freeform.client.create();
t = performance.now();
for (let b = 0; b < 16; b++) await freeform.call('model_ops', { ops: Array.from({ length: 32 }, (_, k) => rect(b * 32 + k, 0)) });
out.freeform512BuildMs = Math.round(performance.now() - t);
out.freeform1 = await repeat(freeform, 5, (i) => freeform.call('model_ops', { ops: [rect(i, 10)] }));
out.freeform32 = await repeat(freeform, 1, () => freeform.call('model_ops', { ops: Array.from({ length: 32 }, (_, k) => rect(k + 32, 10)) }));

console.log(JSON.stringify(out, null, 1));
if (process.argv[2]) await Bun.write(process.argv[2], JSON.stringify(out, null, 1));
process.exit(0);
