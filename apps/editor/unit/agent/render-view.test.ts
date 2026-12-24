/** render_view: arguments, camera framing, and the host contract. Pixels: tooling/testing/render-view. */
import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three';
import { AgentHost, type AgentClientPort } from '../../src/lib/agent/agent-host.js';
import { frameCamera, parseRenderViewArgs, RENDER_VIEWS, RenderViewTool, type Box, type Vec3 } from '../../src/lib/agent/render-view.js';
import type { AuthoringCheckpoint } from '../../src/lib/authoring/protocol.js';

const bounds: Box = { min: [-3, -4, -0.2], max: [12, 9, 5.3] };
const message = (args: Record<string, unknown>) => { try { parseRenderViewArgs(args); return null; } catch (error) { return (error as Error).message; } };
const ndc = (camera: ReturnType<typeof frameCamera>['camera'], [x, y, z]: Vec3) => new Vector3(x, z, -y).project(camera);
const corners = (box: Box) => Array.from({ length: 8 }, (_, i): Vec3 => [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]);

describe('render_view arguments', () => {
	test('defaults, and null means omitted (the relay sends every argument)', () => {
		const expected = { view: 'iso', position: null, target: null, focus: null, cutHeight: null, width: 1024, height: 768, edges: true };
		expect(parseRenderViewArgs({})).toEqual(expected as never);
		expect(parseRenderViewArgs({ view: null, position: null, target: null, focus: null, cutHeight: null, width: null, height: null, edges: null })).toEqual(expected as never);
	});
	test('rejects what it cannot honour', () => {
		expect(message({ view: 'bottom' })).toContain('view must be one of');
		expect(message({ zoom: 2 })).toContain('Unknown argument zoom');
		expect(message({ view: 'eye', position: [0, 0, 1] })).toContain('both required');
		expect(message({ view: 'top', position: [0, 0, 1], target: [1, 0, 1] })).toContain('not allowed');
		expect(message({ view: 'eye', position: [0, 0, 1], target: [0, 0, 1] })).toContain('must differ');
		expect(message({ view: 'eye', position: [0, 0, Infinity], target: [0, 0, 1] })).toContain('position must be');
		expect(message({ focus: { min: [0, 0, 0], max: [1, 0, 1] } })).toContain('below focus.max');
		expect(message({ width: 4000 })).toContain('width');
		expect(message({ cutHeight: '1' })).toContain('cutHeight');
		expect(message({ edges: 'no' })).toContain('edges');
	});
});

describe('render_view framing', () => {
	for (const view of RENDER_VIEWS.filter((v) => v !== 'eye')) for (const [width, height] of [[1024, 768], [400, 1200]] as const) {
		test(`${view} at ${width}x${height} shows the whole model and fills the picture`, () => {
			const { camera } = frameCamera(parseRenderViewArgs({ view, width, height }), bounds);
			const points = corners(bounds).map((corner) => ndc(camera, corner));
			for (const p of points) for (const value of [p.x, p.y, p.z]) expect(Math.abs(value)).toBeLessThanOrEqual(1.0001);
			expect(Math.max(...points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]))).toBeGreaterThan(0.9);
		});
	}
	test('directions follow the agent frame: front has +X to the right, top has +Y up', () => {
		const at = (view: string, from: Vec3, to: Vec3) => { const { camera } = frameCamera(parseRenderViewArgs({ view }), bounds); return ndc(camera, to).sub(ndc(camera, from)); };
		expect(at('front', [0, 0, 1], [1, 0, 1]).x).toBeGreaterThan(0);
		expect(at('back', [0, 0, 1], [1, 0, 1]).x).toBeLessThan(0);
		expect(at('right', [0, 0, 1], [0, 1, 1]).x).toBeGreaterThan(0);
		expect(at('left', [0, 0, 1], [0, 1, 1]).x).toBeLessThan(0);
		expect(at('top', [0, 0, 1], [0, 1, 1]).y).toBeGreaterThan(0);
		expect(at('front', [0, 0, 1], [0, 0, 2]).y).toBeGreaterThan(0);
		expect(frameCamera(parseRenderViewArgs({ view: 'front' }), bounds).camera.position.z).toBeGreaterThan(4); // y = -4 is z = +4
	});
	test('an elevation with focus starts at the box, so what stands in front is cut away', () => {
		const { camera } = frameCamera(parseRenderViewArgs({ view: 'front', focus: { min: [0, 3, 0], max: [9, 7, 3] } }), bounds);
		expect(ndc(camera, [4, 0, 1]).z).toBeLessThan(-1);
		expect(Math.abs(ndc(camera, [4, 3.5, 1]).z)).toBeLessThan(1);
		expect(Math.abs(ndc(camera, [4, 9, 1]).z)).toBeLessThanOrEqual(1);
	});
	test('eye looks from position to target, also straight down', () => {
		for (const [position, target] of [[[1, 1, 1.6], [4, 5, 1.2]], [[4, 3, 9], [4, 3, 0]]] as [Vec3, Vec3][]) {
			const framed = frameCamera(parseRenderViewArgs({ view: 'eye', position, target }), bounds);
			const centre = ndc(framed.camera, target);
			expect(Math.hypot(centre.x, centre.y)).toBeLessThan(1e-6);
			expect(framed).toMatchObject({ position, target, projection: 'perspective' });
		}
	});
});

describe('render_view in the agent host', () => {
	const checkpoint = { snapshot: { revision: 7, graph: { meshes: [] } } } as unknown as AuthoringCheckpoint;
	function setup(render: ((args: Record<string, unknown>, c: AuthoringCheckpoint) => unknown) | null) {
		const calls: unknown[] = [];
		const busy: boolean[] = [];
		const client: AgentClientPort = { isClosed: false, agent: async (data) => { calls.push(data); throw new Error('worker must not be called'); } };
		const host = new AgentHost({
			getClient: () => client, getCheckpoint: () => checkpoint, accept: () => { throw new Error('nothing to accept'); },
			isOwnerBusy: () => false, getModeling: () => ({ path: [], selection: [] }), getMode: () => 'authoring',
			onBusy: (value) => busy.push(value), ...(render ? { pageTools: { render_view: render } } : {})
		});
		return { host, calls, busy };
	}
	const call = { id: 'c', slot: 'claude-code', session: 's', tool: 'render_view', args: { view: 'top' } };

	test('is answered by the page, works while paused, takes no writer lease and never reaches the worker', async () => {
		const seen: unknown[] = [];
		const { host, calls, busy } = setup((args, current) => { seen.push(args, current); return { view: 'top' }; });
		host.setPaused(true);
		expect(await host.handle(call)).toEqual({ ok: true, result: { view: 'top' } });
		expect(seen).toEqual([{ view: 'top' }, checkpoint]);
		expect(calls).toEqual([]);
		expect(busy).toEqual([]);
		expect(host.state.writer).toBeNull();
		expect(host.state.lastCall).toMatchObject({ tool: 'render_view', outcome: 'ok' });
	});
	test('tool errors keep their code; a page without the tool says so', async () => {
		const tool = new RenderViewTool();
		const { host } = setup((args, current) => tool.render(args, current.snapshot));
		expect(await host.handle(call)).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST', message: expect.stringContaining('empty') } });
		expect(await host.handle({ ...call, args: { view: 'x' } })).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
		expect(await setup(null).host.handle(call)).toMatchObject({ ok: false, error: { code: 'NOT_IMPLEMENTED' } });
	});
});
