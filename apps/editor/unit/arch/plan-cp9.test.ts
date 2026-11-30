import { describe, expect, test } from 'bun:test';
import { distanceToRings, windingNumber } from '../../src/lib/arch/elements.js';
import { AgentToolFailure } from '../../src/lib/arch/errors.js';
import { sharedKernel as kernel } from '../../src/lib/arch/kernel.js';
import { buildFloorPlan } from '../../src/lib/arch/plan.js';
import { readScene } from '../../src/lib/arch/read-model.js';
import type { FloorPlanJson } from '../../src/lib/agent/plan-types.js';
import { AgentHarness, newDocument } from './fixtures/agent-harness.js';
import { g3, g8, opening, space, wall } from './fixtures/modules.js';

function expectUntouched(harness: AgentHarness, before: ReturnType<AgentHarness['state']>) {
	expect(harness.state()).toEqual(before);
}

function polygonSignedArea(ring: readonly (readonly [number, number])[]): number {
	let area = 0;
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i]!;
		const b = ring[(i + 1) % ring.length]!;
		area += a[0] * b[1] - b[0] * a[1];
	}
	return area / 2;
}

function hasCollinearVertex(ring: readonly (readonly [number, number])[]): boolean {
	const n = ring.length;
	for (let i = 0; i < n; i++) {
		const prev = ring[(i - 1 + n) % n]!;
		const cur = ring[i]!;
		const next = ring[(i + 1) % n]!;
		const ux = cur[0] - prev[0];
		const uy = cur[1] - prev[1];
		const vx = next[0] - cur[0];
		const vy = next[1] - cur[1];
		const len1 = Math.hypot(ux, uy);
		const len2 = Math.hypot(vx, vy);
		if (len1 > 0 && len2 > 0 && ux * vx + uy * vy > 0 && Math.abs(ux * vy - uy * vx) <= 1e-7 * len1 * len2) {
			return true;
		}
	}
	return false;
}

function rotateRingToLowestXY(ring: readonly (readonly [number, number])[]): [number, number][] {
	let bestIdx = 0;
	for (let i = 1; i < ring.length; i++) {
		const p = ring[i]!;
		const b = ring[bestIdx]!;
		if (p[0] < b[0] || (p[0] === b[0] && p[1] < b[1])) bestIdx = i;
	}
	return [...ring.slice(bestIdx), ...ring.slice(0, bestIdx)].map(([x, y]) => [x, y]);
}

async function addModule(
	harness: AgentHarness,
	params: { moduleId: string; name?: string; transform?: readonly number[]; elements: readonly any[] }
) {
	const res = await harness.call('edit_model', {
		changes: [
			{
				op: 'create_module',
				moduleId: params.moduleId,
				...(params.name ? { name: params.name } : {}),
				...(params.transform ? { transform: [...params.transform] } : {})
			},
			...params.elements.map((element) => ({ op: 'add', moduleId: params.moduleId, element }))
		]
	});
	expect(res.ok).toBe(true);
	return res;
}

async function planJson(harness: AgentHarness, moduleId: string, cutHeight?: number): Promise<FloorPlanJson> {
	const args: Record<string, unknown> = { moduleId, format: 'json' };
	if (cutHeight !== undefined) args.cutHeight = cutHeight;
	const res = await harness.call('get_floor_plan', args);
	expect(res.ok).toBe(true);
	return res.result as FloorPlanJson;
}

function clearRoomParams(extraElements: any[] = [], overrides: Record<string, unknown> = {}) {
	return {
		moduleId: 'house/ground',
		name: 'Lantai <1> & "Utama"',
		elements: [
			wall('wall-loop', [[0, 0], [4, 0], [4, 3], [0, 3]], { closed: true, height: 2.8, side: 'right' }),
			...extraElements
		],
		...overrides
	};
}

describe('WP9 get_floor_plan (T-F1 .. T-F7)', () => {
	test('T-F1 & T-F5: G3 closed box produces minimal 4-vertex outer CCW 4.30x3.30 + inner CW hole 4.00x3.00 and overall dimensions', async () => {
		const harness = await newDocument();
		const g3Mod = g3();
		await addModule(harness, g3Mod);

		const before = harness.state();
		const plan = await planJson(harness, g3Mod.moduleId);
		expectUntouched(harness, before);
		expect(kernel.liveCount()).toBe(0);

		expect(plan.schema).toBe('sibambo-plan-v1');
		expect(plan.cutHeight).toBe(1.2);
		expect(plan.poche).toHaveLength(1);
		expect(plan.poche[0]!.elementId).toBe('shell');
		expect(plan.poche[0]!.rings).toHaveLength(2);

		const [outer, hole] = plan.poche[0]!.rings;
		expect(polygonSignedArea(outer!)).toBeGreaterThan(0);
		expect(polygonSignedArea(hole!)).toBeLessThan(0);
		expect(hasCollinearVertex(outer!)).toBe(false);
		expect(hasCollinearVertex(hole!)).toBe(false);
		expect(rotateRingToLowestXY(outer!)).toEqual([
			[-0.15, -0.15],
			[4.15, -0.15],
			[4.15, 3.15],
			[-0.15, 3.15]
		]);
		expect(rotateRingToLowestXY(hole!)).toEqual([
			[0, 0],
			[0, 3],
			[4, 3],
			[4, 0]
		]);

		// T-F5: overall X and Y extents over poche bounds
		expect(plan.dims).toHaveLength(2);
		const xDim = plan.dims.find((d) => d.a[1] === d.b[1])!;
		const yDim = plan.dims.find((d) => d.a[0] === d.b[0])!;
		expect(xDim).toEqual({ cls: 'overall', a: [-0.15, -0.15], b: [4.15, -0.15], offset: 0.8, text: '4.30' });
		expect(yDim).toEqual({ cls: 'overall', a: [-0.15, -0.15], b: [-0.15, 3.15], offset: 0.8, text: '3.30' });
	});

	test('T-F2: G8 splits poche cleanly without collinear vertices, emits exact door hinge/radius/arc, 3-line window, and 12.00 m2 summary', async () => {
		const harness = await newDocument();
		const g8Mod = g8();
		await addModule(harness, g8Mod);

		const plan = await planJson(harness, g8Mod.moduleId);
		// G8 splits wall 'shell' at doorway and window into two 1-ring poche pieces sharing elementId='shell'
		expect(plan.poche).toHaveLength(2);
		for (const poly of plan.poche) {
			expect(poly.elementId).toBe('shell');
			expect(poly.rings).toHaveLength(1);
			expect(hasCollinearVertex(poly.rings[0]!)).toBe(false);
		}

		// Exact door leaf + 90° swing geometry matching C8 insert math (radius = 0.9 - 2*0.0375 = 0.825)
		const leaf = plan.lines.filter((l) => l.cls === 'door-leaf');
		expect(leaf).toEqual([{ cls: 'door-leaf', a: [1.038, 0], b: [1.038, 0.825], ref: 'test/ground:door' }]);

		expect(plan.arcs).toEqual([
			{ cls: 'door-swing', center: [1.038, 0], radius: 0.825, startDeg: 0, endDeg: 90, ref: 'test/ground:door' }
		]);

		const winLines = plan.lines.filter((l) => l.cls === 'window' && l.ref === 'test/ground:win');
		expect(winLines).toEqual([
			{ cls: 'window', a: [2.5, -0.15], b: [3.5, -0.15], ref: 'test/ground:win' },
			{ cls: 'window', a: [2.5, -0.075], b: [3.5, -0.075], ref: 'test/ground:win' },
			{ cls: 'window', a: [2.5, 0], b: [3.5, 0], ref: 'test/ground:win' }
		]);

		expect(plan.spaces).toHaveLength(1);
		expect(plan.spaces[0]).toMatchObject({
			elementId: 'sp',
			name: 'Room',
			area: 12,
			enclosed: true,
			label: [2, 1.5]
		});
		expect(plan.spaces[0]!.ring).not.toBeNull();

		const summaryRes = await harness.call('get_floor_plan', { moduleId: g8Mod.moduleId, format: 'summary' });
		expect(summaryRes.ok).toBe(true);
		const summaryText = (summaryRes.result as { text: string }).text;
		expect(summaryText).toContain('clear 4.000×3.000 (bbox)');
		expect(summaryText).toContain('test/ground:door door on shell along 1.000');
		expect(summaryText).toContain('test/ground:win window on shell along 2.500');
	});

	test('T-F3: beyond lines clip floor slab and terrace strictly outside wall poche, void leaves gap', async () => {
		const harness = await newDocument();
		await addModule(
			harness,
			clearRoomParams([
				opening('door-a', 'wall-loop', 1.0, 0.9, 2.1, 0, 'door'),
				opening('void-a', 'wall-loop', 5.0, 1.0, 2.0, 0, 'void'),
				{
					kind: 'slab',
					elementId: 'slab-floor',
					outline: [
						[-0.15, -1.0],
						[4.15, -1.0],
						[4.15, 3.15],
						[-0.15, 3.15]
					],
					holes: [],
					thickness: 0.15,
					topElevation: 0,
					role: 'floor'
				}
			])
		);

		const plan = await planJson(harness, 'house/ground');
		const beyond = plan.lines.filter((l) => l.cls === 'beyond');
		expect(beyond.length).toBeGreaterThan(0);
		expect(beyond.some((l) => l.a[1] === -1 && l.b[1] === -1)).toBe(true);
		expect(plan.lines.some((l) => l.ref.endsWith(':void-a'))).toBe(false);

		// Verify NO beyond segment midpoint lies inside or on the boundary of any poche polygon
		const allPocheRings = plan.poche.flatMap((p) => p.rings);
		for (const seg of beyond) {
			const mid: [number, number] = [(seg.a[0] + seg.b[0]) / 2, (seg.a[1] + seg.b[1]) / 2];
			const insidePoche = plan.poche.some((poly) => {
				const [outer, ...holes] = poly.rings;
				return outer ? windingNumber(mid, outer) !== 0 && holes.every((h) => windingNumber(mid, h) === 0) : false;
			});
			expect(insidePoche).toBe(false);
			expect(distanceToRings(mid, allPocheRings)).toBeGreaterThan(1e-5);
		}
	});

	test('T-F4: high window emits opening-above at z=1.2 and window cut at z=1.8; cut above walls warns cleanly', async () => {
		const harness = await newDocument();
		await addModule(
			harness,
			clearRoomParams([
				opening('w-high', 'wall-loop', 1.0, 1.2, 0.9, 1.5, 'window'),
				opening('door-low', 'wall-loop', 4.8, 0.9, 2.0, 0, 'door')
			])
		);

		const cut12 = await planJson(harness, 'house/ground', 1.2);
		expect(cut12.lines.filter((l) => l.cls === 'opening-above' && l.ref === 'house/ground:w-high')).toHaveLength(2);
		expect(cut12.lines.filter((l) => l.cls === 'window')).toHaveLength(0);

		const cut18 = await planJson(harness, 'house/ground', 1.8);
		expect(cut18.lines.filter((l) => l.cls === 'window' && l.ref === 'house/ground:w-high')).toHaveLength(3);
		expect(cut18.lines.filter((l) => l.cls === 'opening-above')).toHaveLength(0);

		const cut24 = await planJson(harness, 'house/ground', 2.4);
		expect(cut24.lines.filter((l) => l.cls === 'opening-below' && l.ref === 'house/ground:door-low')).toHaveLength(2);

		const cutAbove = await planJson(harness, 'house/ground', 2.9);
		expect(cutAbove.poche).toHaveLength(0);
		expect(cutAbove.dims).toHaveLength(0);
		const sumRes = await harness.call('get_floor_plan', { moduleId: 'house/ground', cutHeight: 2.9, format: 'summary' });
		expect(sumRes.ok).toBe(true);
		expect((sumRes.result as any).text).toContain('(cut above walls)');
	});

	test('T-F6: SVG output is deterministic, escapes untrusted strings, has no script/foreignObject, and survives WRITE -> OPEN', async () => {
		const harness = await newDocument();
		await addModule(harness, clearRoomParams([space('r1', '<script>alert(1)</script> & "Lobby"', [2.0, 1.5])]));

		const svg1 = await harness.call('get_floor_plan', { moduleId: 'house/ground', format: 'svg' });
		const svg2 = await harness.call('get_floor_plan', { moduleId: 'house/ground', format: 'svg' });
		expect(svg1.ok).toBe(true);
		const xml = (svg1.result as { format: string; svg: string }).svg;
		expect(svg1).toEqual(svg2);
		expect(xml).toContain('viewBox="');
		expect(xml).toContain('class="poche"');
		expect(xml).not.toContain('<script');
		expect(xml).not.toContain('<foreignObject');
		expect(xml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

		const stripRev = (v: unknown) => JSON.stringify(v).replace(/"revision":\d+|rev \d+/g, 'REV');
		const saved = await harness.send('WRITE', { expectedRevision: harness.revision() });
		await harness.send('ACK_DOWNLOAD', {
			expectedRevision: harness.revision(),
			data: { writeId: saved.writeId, revision: saved.revision }
		});
		const reopened = new AgentHarness();
		expect((await reopened.send('OPEN', { data: { ownedBuffer: saved.ownedBuffer } })).kind).toBe('authoring');
		const svgReopened = await reopened.call('get_floor_plan', { moduleId: 'house/ground', format: 'svg' });
		expect(stripRev(svgReopened)).toBe(stripRev(svg1));
	});

	test('T-F7: cut-freeform slices visible non-managed boxes to 4 merged segments and respects visibility', async () => {
		const harness = await newDocument();
		await harness.send('COMMAND', {
			expectedRevision: harness.revision(),
			data: { kind: 'CREATE_RECTANGLE', first: [1, 0, 1], opposite: [2, 0, 2] }
		});
		const rectFaceId = harness.graph().meshes.find((m) => m.definitionId === harness.graph().rootDefinitionId)!.faces[0]!.id;
		await harness.send('COMMAND', {
			expectedRevision: harness.revision(),
			data: { kind: 'PUSH_PULL_FACE', faceId: rectFaceId, distance: 2 }
		});
		const boxFaces = harness
			.graph()
			.meshes.find((m) => m.definitionId === harness.graph().rootDefinitionId)!
			.faces.map((f) => ({ type: 'face' as const, id: f.id }));
		const grp = await harness.call('model_ops', {
			ops: [{ action: { type: 'group', selection: boxFaces, containerKind: 'group', name: 'Box' } }]
		});
		expect(grp.ok).toBe(true);
		const boxInstId = (grp.result as any).entityIds[0] as string;
		await addModule(harness, clearRoomParams([], { transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1] }));

		const cut05 = await planJson(harness, 'house/ground', 0.5);
		const ff = cut05.lines.filter((l) => l.cls === 'cut-freeform');
		expect(ff).toHaveLength(4);
		expect(ff[0]!.ref).toBe(boxInstId);

		const hide = await harness.call('model_ops', {
			ops: [{ action: { type: 'entity-info', instanceId: boxInstId, name: 'Box', visible: false } }]
		});
		expect(hide.ok).toBe(true);
		const hiddenPlan = await planJson(harness, 'house/ground', 0.5);
		expect(hiddenPlan.lines.filter((l) => l.cls === 'cut-freeform')).toHaveLength(0);
		expect(kernel.liveCount()).toBe(0);
	});

	test('errors and budget: NOT_FOUND, invalid args, and >20000 cut-freeform BUDGET_EXCEEDED', async () => {
		const harness = await newDocument();
		expect((await harness.fails('get_floor_plan', { moduleId: 'no/such' })).code).toBe('NOT_FOUND');
		expect((await harness.fails('get_floor_plan', { moduleId: 'a/b', cutHeight: 0 })).code).toBe('INVALID_REQUEST');
		expect((await harness.fails('get_floor_plan', { moduleId: 'a/b', format: 'pdf' })).code).toBe('INVALID_REQUEST');
		expect((await harness.fails('get_floor_plan', { moduleId: '' })).code).toBe('INVALID_REQUEST');

		const g3Mod = g3();
		await addModule(harness, g3Mod);
		const graph = structuredClone(harness.graph()) as any;
		const positions: number[] = [];
		const triangles: number[] = [];
		const outer: number[] = [];
		const count = 20_005;
		for (let i = 0; i < count; i++) {
			const x = i * 0.01;
			const base = positions.length / 3;
			positions.push(x, 0, 0, x + 0.005, 2, 0, x, 2, 0.002);
			triangles.push(base, base + 1, base + 2);
			if (i === 0) outer.push(base, base + 1, base + 2);
		}
		const rootMesh = graph.meshes.find((m: any) => m.definitionId === graph.rootDefinitionId) ?? {
			id: `${graph.documentId}:mesh:root`,
			definitionId: graph.rootDefinitionId,
			positions: [],
			faces: []
		};
		rootMesh.positions = positions;
		rootMesh.faces = [
			{
				id: `${graph.documentId}:face:huge`,
				outer,
				holes: [],
				triangles,
				normal: [0, 0, 1],
				frontMaterialId: null,
				backMaterialId: null,
				hidden: false,
				surfaceCode: 0,
				roleCode: 0,
				label: null
			}
		];
		if (!graph.meshes.some((m: any) => m.definitionId === graph.rootDefinitionId)) graph.meshes.push(rootMesh);

		await kernel.init();
		const scene = readScene(graph, kernel);
		let caught: unknown;
		try {
			buildFloorPlan(scene, 1, { moduleId: g3Mod.moduleId, cutHeight: 1.2, format: 'json' }, kernel);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(AgentToolFailure);
		expect((caught as AgentToolFailure).body.code).toBe('BUDGET_EXCEEDED');
		expect((caught as AgentToolFailure).body.message).toContain('20005 segments (limit 20000)');
		expect(kernel.liveCount()).toBe(0);
	});
});
