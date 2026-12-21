/**
 * SIB-EDITOR-DETAIL-001 WP2 (C5) — EV3: detail triangle cost against per-module bake limits.
 * Builds three throw-away assemblies using only `kernel.boxLocal`, `kernel.union`, and `kernel.difference`:
 *   (a) today's door (frame + closed leaf)
 *   (b) professional door (3-step rebate frame, 2-panel recessed leaf, 2 hinge boxes, 1 handle box)
 *   (c) professional window (rebated frame, 2 sashes each frame + glass, sill with drip groove)
 * Skipped in default `bun test`; runs only when `SIB_EDITOR_DETAIL_EVIDENCE=1` and `SIB_EVIDENCE_OUT` is set.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Mesh } from '@sibambo/bomc-document';
import { DOOR_GAP, frameWidth } from '../../src/lib/arch/elements.js';
import { evaluateModule } from '../../src/lib/arch/evaluate.js';
import { createKernel, type Kernel, type Solid, type Vec2 } from '../../src/lib/arch/kernel.js';
import { extractPartTopology, type PartKind, type TagInfo } from '../../src/lib/arch/topology.js';
import { faceFromRing, v2FaceLabel } from '../../src/lib/authoring/geometry.js';
import { g3 } from '../arch/fixtures/modules.js';

const RUN = process.env.SIB_EDITOR_DETAIL_EVIDENCE === '1';
const OUT = process.env.SIB_EVIDENCE_OUT;
if (RUN && (!OUT || !OUT.trim())) {
	throw new Error('SIB_EVIDENCE_OUT required');
}

const BAKE_LIMITS = {
	positions: 8192,
	faces: 4096,
	triangles: 20000
} as const;

type ProbePart = { partId: string; elementId: string; kind: PartKind; solid: Solid; materialId: string; tag: number };

type BakedStats = {
	positions: number;
	faces: number;
	triangles: number;
	rawVertices: number;
	rawTriangles: number;
};

function gitHead(): string {
	return spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
}

function measureBakedParts(parts: readonly { partId: string; elementId?: string; kind: PartKind; mesh: ReturnType<Kernel['exportMesh']>; tags: readonly TagInfo[] }[]): BakedStats {
	let totalPositions = 0;
	let totalFaces = 0;
	let totalTriangles = 0;
	let rawVertices = 0;
	let rawTriangles = 0;

	for (const part of parts) {
		rawVertices += part.mesh.positions.length / 3;
		rawTriangles += part.mesh.triangles.length / 3;
		const topo = extractPartTopology(
			{ partId: part.partId, elementId: part.elementId, kind: part.kind, mesh: part.mesh },
			part.tags,
			{ regions: [], spaces: [] }
		);
		const posArr: number[] = [];
		const remap = new Map<number, number>();
		const mapVert = (idx: number): number => {
			let mapped = remap.get(idx);
			if (mapped === undefined) {
				mapped = posArr.length / 3;
				remap.set(idx, mapped);
				posArr.push(topo.positions[idx * 3]!, topo.positions[idx * 3 + 1]!, topo.positions[idx * 3 + 2]!);
			}
			return mapped;
		};
		const meshDraft: Mesh = { id: 'probe:mesh', definitionId: 'probe:def', positions: posArr, faces: [] };
		const specs = topo.faces.map((f) => ({
			outer: f.outer.map(mapVert),
			holes: f.holes.map((h) => h.map(mapVert)),
			normal: f.normal
		}));
		totalPositions += posArr.length / 3;
		totalFaces += specs.length;
		for (let i = 0; i < specs.length; i += 1) {
			const spec = specs[i]!;
			const face = faceFromRing(meshDraft, `probe:f${i}`, spec.outer, 'probe:mat', null, v2FaceLabel(`probe:f${i}`, 'line'), spec.normal, spec.holes);
			totalTriangles += face.triangles.length / 3;
		}
	}

	return { positions: totalPositions, faces: totalFaces, triangles: totalTriangles, rawVertices, rawTriangles };
}

let kernel: Kernel;
beforeAll(async () => {
	if (!RUN) return;
	kernel = createKernel();
	await kernel.init();
});

describe('WP2 EV3 — detail triangle cost against per-module bake limits', () => {
	test.skipIf(!RUN)('measures today-door, professional-door, and professional-window against 8192/4096/20000 limits', () => {
		const outDir = OUT!.trim();
		mkdirSync(outDir, { recursive: true });

		// 0. Measure a 4-wall room baseline (G3)
		const g3Eval = evaluateModule(g3(), kernel, { cache: false });
		const roomBaseline = measureBakedParts(
			g3Eval.parts.map((p) => ({ partId: p.partId, elementId: p.elementId, kind: p.kind, mesh: p.mesh, tags: g3Eval.tags }))
		);

		const remaining = {
			positions: BAKE_LIMITS.positions - roomBaseline.positions,
			faces: BAKE_LIMITS.faces - roomBaseline.faces,
			triangles: BAKE_LIMITS.triangles - roomBaseline.triangles
		};

		const origin: Vec2 = [0, 0];
		const ux: Vec2 = [1, 0];
		const uy: Vec2 = [0, 1];
		const yR = -0.15;
		const yL = 0;

		const runAssembly = (name: string, build: () => { parts: ProbePart[]; tags: TagInfo[] }) => {
			kernel.resetTags();
			const { parts, tags } = build();
			try {
				const exported = parts.map((p) => {
					const st = kernel.stats(p.solid);
					expect(st.status).toBe('NoError');
					return { partId: p.partId, elementId: p.elementId, kind: p.kind, mesh: kernel.exportMesh(p.solid), tags };
				});
				const stats = measureBakedParts(exported);
				const maxByPositions = Math.floor(remaining.positions / stats.positions);
				const maxByFaces = Math.floor(remaining.faces / stats.faces);
				const maxByTriangles = Math.floor(remaining.triangles / stats.triangles);
				const maxFit = Math.min(maxByPositions, maxByFaces, maxByTriangles);
				const limitingFactor =
					maxFit === maxByPositions ? 'positions' : maxFit === maxByFaces ? 'faces' : 'triangles';
				return {
					name,
					...stats,
					fitNextTo4WallRoom: {
						maxByPositions,
						maxByFaces,
						maxByTriangles,
						maxFit,
						limitingFactor
					}
				};
			} finally {
				kernel.release(...parts.map((p) => p.solid));
				expect(kernel.liveCount()).toBe(0);
			}
		};

		const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tag: number) =>
			kernel.boxLocal(origin, ux, uy, x0, x1, y0, y1, z0, z1, tag);

		// (a) Today's door: 0.9 × 2.1 m, t = 0.15 m, closed leaf (E-1)
		const todayDoor = runAssembly('today-door', () => {
			const x0 = 1.0, x1 = 1.9, z0 = 0, z1 = 2.1;
			const fw = frameWidth(0.9, 2.1, 0.15);
			const lt = Math.min(0.035, 0.75 * fw);
			const tags: TagInfo[] = [
				{ elementId: 'door', role: 'frame', materialId: 'sib-frame' },
				{ elementId: 'door', role: 'leaf', materialId: 'sib-door' }
			];
			const fb = [
				box(x0, x0 + fw, yR, yL, z0, z1, 0),
				box(x1 - fw, x1, yR, yL, z0, z1, 0),
				box(x0, x1, yR, yL, z1 - fw, z1, 0)
			];
			const frame = kernel.union(fb);
			kernel.release(...fb);
			const leaf = box(x0 + fw + DOOR_GAP, x1 - fw - DOOR_GAP, yL - lt, yL, z0, z1 - fw - DOOR_GAP, 1);
			return {
				tags,
				parts: [
					{ partId: 'door/frame', elementId: 'door', kind: 'frame', solid: frame, materialId: 'sib-frame', tag: 0 },
					{ partId: 'door/leaf', elementId: 'door', kind: 'leaf', solid: leaf, materialId: 'sib-door', tag: 1 }
				]
			};
		});

		// (b) Professional door: 3 profile steps (rebate) per jamb/head, leaf with 2 panel recesses, 2 hinge boxes, 1 handle box
		const proDoor = runAssembly('professional-door', () => {
			const x0 = 1.0, x1 = 1.9, z0 = 0, z1 = 2.1;
			const fw = 0.045;
			const stop = 0.014; // rebate stop projection
			const casingW = 0.065;
			const casingD = 0.015;
			const lt = 0.04;
			const tags: TagInfo[] = [
				{ elementId: 'pro_door', role: 'frame', materialId: 'sib-frame' },
				{ elementId: 'pro_door', role: 'leaf', materialId: 'sib-door' }
			];
			// Frame: 3 profile steps per jamb & head (main jamb + outer casing both sides + inner doorstop rebate)
			const fb: Solid[] = [
				// Left jamb (3 steps)
				box(x0, x0 + fw, yR, yL, z0, z1, 0), // step 1: main jamb
				box(x0 - 0.02, x0 + casingW - 0.02, yL, yL + casingD, z0, z1 + 0.02, 0), // step 2: front casing
				box(x0 + fw, x0 + fw + stop, yR, yL - lt - 0.002, z0, z1 - fw, 0), // step 3: rebate stop
				// Right jamb (3 steps)
				box(x1 - fw, x1, yR, yL, z0, z1, 0),
				box(x1 - casingW + 0.02, x1 + 0.02, yL, yL + casingD, z0, z1 + 0.02, 0),
				box(x1 - fw - stop, x1 - fw, yR, yL - lt - 0.002, z0, z1 - fw, 0),
				// Head (3 steps)
				box(x0, x1, yR, yL, z1 - fw, z1, 0),
				box(x0 - 0.02, x1 + 0.02, yL, yL + casingD, z1 - fw + 0.01, z1 + 0.02, 0),
				box(x0 + fw, x1 - fw, yR, yL - lt - 0.002, z1 - fw - stop, z1 - fw, 0)
			];
			const frame = kernel.union(fb);
			kernel.release(...fb);

			// Leaf with 2 recessed panels (subtracted on both front and back faces)
			const lx0 = x0 + fw + DOOR_GAP;
			const lx1 = x1 - fw - DOOR_GAP;
			const lz0 = z0;
			const lz1 = z1 - fw - DOOR_GAP;
			const ly0 = yL - lt;
			const ly1 = yL;
			const leafBlank = box(lx0, lx1, ly0, ly1, lz0, lz1, 1);
			const stile = 0.11;
			const recessDepth = 0.008;
			const recesses: Solid[] = [
				// Upper panel front & back
				box(lx0 + stile, lx1 - stile, ly1 - recessDepth, ly1 + 0.005, 1.10, lz1 - 0.12, 1),
				box(lx0 + stile, lx1 - stile, ly0 - 0.005, ly0 + recessDepth, 1.10, lz1 - 0.12, 1),
				// Lower panel front & back
				box(lx0 + stile, lx1 - stile, ly1 - recessDepth, ly1 + 0.005, 0.16, 0.96, 1),
				box(lx0 + stile, lx1 - stile, ly0 - 0.005, ly0 + recessDepth, 0.16, 0.96, 1)
			];
			const leaf = kernel.difference(leafBlank, recesses);
			kernel.release(leafBlank, ...recesses);

			// 2 hinge boxes + 1 handle box
			const hwBoxes: Solid[] = [
				box(lx0 - 0.006, lx0 + 0.006, ly1 - 0.006, ly1 + 0.008, 0.25, 0.35, 0), // lower hinge
				box(lx0 - 0.006, lx0 + 0.006, ly1 - 0.006, ly1 + 0.008, 1.65, 1.75, 0), // upper hinge
				box(lx1 - 0.14, lx1 - 0.03, ly1, ly1 + 0.055, 0.98, 1.03, 0) // handle
			];
			const hardware = kernel.union(hwBoxes);
			kernel.release(...hwBoxes);

			return {
				tags,
				parts: [
					{ partId: 'pro_door/frame', elementId: 'pro_door', kind: 'frame', solid: frame, materialId: 'sib-frame', tag: 0 },
					{ partId: 'pro_door/leaf', elementId: 'pro_door', kind: 'leaf', solid: leaf, materialId: 'sib-door', tag: 1 },
					{ partId: 'pro_door/hardware', elementId: 'pro_door', kind: 'frame', solid: hardware, materialId: 'sib-frame', tag: 0 }
				]
			};
		});

		// (c) Professional window: frame with rebate, 2 sashes each with frame + glass, sill with drip
		const proWindow = runAssembly('professional-window', () => {
			const x0 = 2.0, x1 = 3.2, z0 = 0.9, z1 = 2.1; // 1.2 × 1.2 m
			const fw = 0.05;
			const stop = 0.015;
			const sashW = 0.045;
			const sashY0 = -0.095, sashY1 = -0.055;
			const glassY0 = -0.079, glassY1 = -0.071;
			const tags: TagInfo[] = [
				{ elementId: 'pro_win', role: 'frame', materialId: 'sib-frame' },
				{ elementId: 'pro_win', role: 'glazing', materialId: 'sib-glass' }
			];

			// Outer frame with rebate + centre mullion
			const midX = (x0 + x1) / 2;
			const fb: Solid[] = [
				box(x0, x0 + fw, yR, yL, z0, z1, 0), // left jamb
				box(x1 - fw, x1, yR, yL, z0, z1, 0), // right jamb
				box(x0, x1, yR, yL, z1 - fw, z1, 0), // head
				box(x0, x1, yR, yL, z0, z0 + fw, 0), // sill base
				box(midX - 0.02, midX + 0.02, yR + 0.02, yL - 0.02, z0 + fw, z1 - fw, 0), // centre mullion
				// Rebate steps inside all 4 sides
				box(x0 + fw, x0 + fw + stop, yR, sashY0, z0 + fw, z1 - fw, 0),
				box(x1 - fw - stop, x1 - fw, yR, sashY0, z0 + fw, z1 - fw, 0),
				box(x0 + fw, x1 - fw, yR, sashY0, z1 - fw - stop, z1 - fw, 0),
				box(x0 + fw, x1 - fw, yR, sashY0, z0 + fw, z0 + fw + stop, 0)
			];
			const frame = kernel.union(fb);
			kernel.release(...fb);

			// Two sashes: left [x0+fw+gap .. midX-0.02-gap] and right [midX+0.02+gap .. x1-fw-gap]
			const buildSash = (sx0: number, sx1: number, sz0: number, sz1: number) => {
				const members: Solid[] = [
					box(sx0, sx0 + sashW, sashY0, sashY1, sz0, sz1, 0),
					box(sx1 - sashW, sx1, sashY0, sashY1, sz0, sz1, 0),
					box(sx0, sx1, sashY0, sashY1, sz0, sz0 + sashW, 0),
					box(sx0, sx1, sashY0, sashY1, sz1 - sashW, sz1, 0)
				];
				const sashFrame = kernel.union(members);
				kernel.release(...members);
				const glass = box(sx0 + sashW, sx1 - sashW, glassY0, glassY1, sz0 + sashW, sz1 - sashW, 1);
				return { sashFrame, glass };
			};
			const gap = 0.002;
			const s1 = buildSash(x0 + fw + gap, midX - 0.02 - gap, z0 + fw + gap, z1 - fw - gap);
			const s2 = buildSash(midX + 0.02 + gap, x1 - fw - gap, z0 + fw + gap, z1 - fw - gap);

			// Projecting exterior sill with underside drip groove
			const sillBlank = box(x0 - 0.03, x1 + 0.03, yR - 0.05, yL + 0.02, z0 - 0.03, z0, 0);
			const dripGroove = box(x0 - 0.02, x1 + 0.02, yR - 0.038, yR - 0.028, z0 - 0.035, z0 - 0.022, 0);
			const sill = kernel.difference(sillBlank, [dripGroove]);
			kernel.release(sillBlank, dripGroove);

			return {
				tags,
				parts: [
					{ partId: 'pro_win/frame', elementId: 'pro_win', kind: 'frame', solid: frame, materialId: 'sib-frame', tag: 0 },
					{ partId: 'pro_win/sash1_frame', elementId: 'pro_win', kind: 'frame', solid: s1.sashFrame, materialId: 'sib-frame', tag: 0 },
					{ partId: 'pro_win/sash1_glass', elementId: 'pro_win', kind: 'glazing', solid: s1.glass, materialId: 'sib-glass', tag: 1 },
					{ partId: 'pro_win/sash2_frame', elementId: 'pro_win', kind: 'frame', solid: s2.sashFrame, materialId: 'sib-frame', tag: 0 },
					{ partId: 'pro_win/sash2_glass', elementId: 'pro_win', kind: 'glazing', solid: s2.glass, materialId: 'sib-glass', tag: 1 },
					{ partId: 'pro_win/sill', elementId: 'pro_win', kind: 'frame', solid: sill, materialId: 'sib-frame', tag: 0 }
				]
			};
		});

		const receipt = {
			probe: 'EV3',
			gitHead: gitHead(),
			bunVersion: Bun.version,
			generatedAt: new Date().toISOString(),
			bakeLimits: BAKE_LIMITS,
			room4WallBaseline: roomBaseline,
			remainingBudgetAfterRoom: remaining,
			assemblies: [todayDoor, proDoor, proWindow]
		};
		writeFileSync(join(outDir, 'ev3.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8');
	});
});
