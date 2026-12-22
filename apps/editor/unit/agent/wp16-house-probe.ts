/**
 * Run with Bun from apps/editor. Synthetic 48-room residence, no LLM or owner model.
 * Exercises the production authoring dispatcher and serializes the actual BOMC.
 * Measurements are local single-run observations, not production budget changes.
 */
import { AuthoringWorkerDispatcher } from '../../src/lib/authoring/bomc-authoring.worker';
import { AUTHORING_PROTOCOL_VERSION, type AuthoringWorkerMessage } from '../../src/lib/authoring/protocol';
import { wall, opening, space } from '../arch/fixtures/modules';

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const context = { mode: 'authoring', path: [], selection: [] };
const documentId = '8f3a1c2b-9d4e-4f50-8a1b-2c3d4e5f6a7b';
type Row = Record<string, unknown>;

class House {
	private requestId = 0;
	private revision = 0;
	private readonly sessionId = crypto.randomUUID();
	private pending: ((reply: any) => void) | null = null;
	private readonly dispatcher = new AuthoringWorkerDispatcher((message: AuthoringWorkerMessage) => {
		if (message.event === 'RESULT' || message.event === 'ERROR') this.pending?.(message);
	}, () => crypto.randomUUID());

	async send(type: string, data: Row) {
		const reply = await new Promise<any>((resolve) => {
			this.pending = resolve;
			this.dispatcher.receive({ protocolVersion: AUTHORING_PROTOCOL_VERSION, sessionId: this.sessionId, requestId: ++this.requestId, type, ...data });
		});
		this.pending = null;
		if (reply.event === 'ERROR') throw new Error(JSON.stringify(reply.error));
		return reply.result;
	}
	async start() { await this.send('CREATE', { data: { documentId, name: 'Untitled' } }); }
	async call(label: string, tool: string, args: Row) {
		const before = this.revision;
		const rss = process.memoryUsage().rss;
		const t = performance.now();
		const { toolResult } = await this.send('AGENT', { expectedRevision: before, data: { tool, args, slot: 'claude-code', context } });
		if (toolResult.ok && typeof toolResult.result.revision === 'number') this.revision = toolResult.result.revision;
		const receipt = {
			label, tool, requestBytes: bytes(args), resultBytes: bytes(toolResult),
			ms: Math.round(performance.now() - t), rssBefore: rss, rssAfter: process.memoryUsage().rss,
			ok: toolResult.ok, before, after: this.revision, error: toolResult.error ?? null,
			...(toolResult.ok ? { total: toolResult.result.total, hidden: toolResult.result.hidden } : {})
		};
		console.log(JSON.stringify(receipt));
		return toolResult;
	}
	async save(label: string) {
		const t = performance.now();
		const result = await this.send('WRITE', { expectedRevision: this.revision });
		console.log(JSON.stringify({ label, bomcBytes: result.ownedBuffer.byteLength, ms: Math.round(performance.now() - t), rss: process.memoryUsage().rss }));
		await this.send('ACK_DOWNLOAD', { expectedRevision: this.revision, data: { writeId: result.writeId, revision: result.revision } });
	}
}

function roomChanges(moduleId: string, i: number): Row[] {
	// 4 × 3 m rooms spaced on a 5 × 4 m grid. Shared domain primitives, each
	// room has shell, doorway, slab and space seed. This stresses detail volume.
	const x = (i % 8) * 5, y = Math.floor(i / 8) * 4;
	const ring: [number, number][] = [[x, y], [x + 4, y], [x + 4, y + 3], [x, y + 3]];
	const elements = [
		wall(`wall-${i}`, ring, { closed: true, side: 'right' }),
		opening(`door-${i}`, `wall-${i}`, 1, 0.9, 2.1, 0, 'door'),
		{ elementId: `slab-${i}`, kind: 'slab', outline: ring, holes: [], thickness: 0.2, topElevation: 0 },
		space(`space-${i}`, `Room ${i + 1}`, [x + 2, y + 1.5])
	];
	return elements.map((element) => ({ op: 'add', moduleId, element }));
}
const module = (moduleId: string) => ({ op: 'create_module', moduleId, name: moduleId });
const allRooms = Array.from({ length: 48 }, (_, i) => i);
const requireOk = (reply: any) => { if (!reply.ok) throw new Error(JSON.stringify(reply.error)); };

const one = new House();
await one.start();
const monolith = 'house/ground';
const longCall = await one.call('48 rooms, single call', 'edit_model', { changes: [module(monolith), ...allRooms.flatMap((i) => roomChanges(monolith, i))] });
if (longCall.ok || longCall.error.code !== 'BUDGET_EXCEEDED') throw new Error('expected call budget rejection');
requireOk(await one.call('create monolithic module', 'edit_model', { changes: [module(monolith)] }));
for (let i = 0; i < allRooms.length; i += 8) {
	const reply = await one.call(`monolith rooms ${i + 1}–${i + 8}`, 'edit_model', { changes: allRooms.slice(i, i + 8).flatMap((j) => roomChanges(monolith, j)) });
	if (!reply.ok) break;
}
await one.save('monolith last successful BOMC');

const partitioned = new House();
await partitioned.start();
for (let i = 0; i < allRooms.length; i += 8) {
	const moduleId = `house/zone-${i / 8}`;
	const reply = await partitioned.call(`partition rooms ${i + 1}–${i + 8}`, 'edit_model', { changes: [module(moduleId), ...allRooms.slice(i, i + 8).flatMap((j) => roomChanges(moduleId, j))] });
	requireOk(reply);
}
await partitioned.call('scene default overview', 'describe_scene', { format: 'json' });
await partitioned.call('scene raised from default 50 to supported 500', 'describe_scene', { format: 'json', limit: 500 });
await partitioned.call('whole model checks', 'check_model', { format: 'json', limit: 1000 });
const region = { box: { min: [-1, -1, -1], max: [40, 30, 5] }, include: ['elements', 'instances'], format: 'json' };
const defaultRegion = await partitioned.call('region default 100', 'query_region', region);
const fullRegion = await partitioned.call('region supported max 1000', 'query_region', { ...region, limit: 1000 });
requireOk(defaultRegion);
requireOk(fullRegion);
await partitioned.save('partitioned BOMC');

const details = Array.from({ length: 33 }, (_, i) => {
	const x = i * 2;
	return { command: { kind: 'CREATE_RECTANGLE', points: [[x, 0, 30], [x + 1, 0, 30], [x + 1, 0, 31], [x, 0, 31]], normal: [0, 1, 0] } };
});
const denied = await partitioned.call('33 freeform detail ops', 'model_ops', { ops: details });
if (denied.ok || denied.error.code !== 'BUDGET_EXCEEDED') throw new Error('expected model_ops count rejection');
requireOk(await partitioned.call('32 freeform detail ops', 'model_ops', { ops: details.slice(0, 32) }));
requireOk(await partitioned.call('remaining freeform detail op', 'model_ops', { ops: details.slice(32) }));
await partitioned.save('BOMC with freeform details');
