/**
 * SIB-MCP-MODELING-001 v2.3 C14 (with v1.0 C14 contract) — `arch/plan.ts`: `get_floor_plan`.
 *
 * Cuts one architectural module horizontally at local height `z = cutHeight` (m):
 * - `poche`: `kernel.sliceAt(walls ∪ spanning slabs, z)` grouped outer-CCW + enclosed CW holes,
 * - `openings`: windows (3 lines), doors (leaf + 90° swing arc), dashed openings above/below cut,
 * - `beyond`: visible slab edges below cut plane clipped strictly outside `poche`,
 * - `cut-freeform`: visible non-managed world mesh triangles cut at world `z = module base + cutHeight`,
 *   mapped back to module-local 2D, merged across collinear/diagonal boundaries, capped at 20 000 segments,
 * - `spaces` & `dims` (`overall` X/Y over poche bounds).
 *
 * Produces one deterministic `sibambo-plan-v1` data object, plus `summary` and deterministic `<svg>` rendering.
 */
import { Matrix4 } from 'three';
import {
	formatAreaSqm,
	planArcPathD,
	planDimGeometry,
	planPochePathD,
	planViewBox,
	type FloorPlanJson,
	type PlanArc,
	type PlanBounds,
	type PlanDim,
	type PlanFormat,
	type PlanLine,
	type PlanPoche,
	type PlanPt2,
	type PlanSpace
} from '../agent/plan-types.js';
import { collectSceneFindings, findingLine, findingRow, issuesLine, totalsOf } from './checks.js';
import {
	buildSlab,
	distanceToRings,
	frameWidth,
	openingCutter,
	placeOpenings,
	windingNumber,
	type OpeningElement,
	type OpeningPlacement,
	type SlabElement
} from './elements.js';
import { AgentToolFailure } from './errors.js';
import { signedArea, type Kernel, type Solid, type Vec2 } from './kernel.js';
import { choice, invalid, strictArgs } from './read-args.js';
import { apply, freeformOccurrences, type ReadModule, type ReadScene } from './read-model.js';
import { fm, m3, p2, q } from './textfmt.js';
import { buildWallNetwork, type WallElement, type WallSegment } from './walls.js';

const FORMATS: readonly PlanFormat[] = ['summary', 'json', 'svg'];
const MAX_FREEFORM_CUT_SEGMENTS = 20_000;
const MAX_RAW_FREEFORM_CROSSINGS = 250_000;
const EPS = 1e-6;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const a2 = (n: number): number => {
	const r = Math.round(n * 100) / 100;
	return Object.is(r, -0) ? 0 : r;
};
const roundDeg = (deg: number): number => {
	const r = Math.round(deg * 1000) / 1000;
	return Object.is(r, -0) ? 0 : r;
};

export type FloorPlanArgs = {
	moduleId: string;
	cutHeight: number;
	format: PlanFormat;
};

export function parseFloorPlanArgs(raw: Record<string, unknown>): FloorPlanArgs {
	const args = strictArgs('get_floor_plan', raw, ['moduleId', 'cutHeight', 'format']);
	if (typeof args.moduleId !== 'string' || args.moduleId.trim().length === 0) {
		throw invalid('moduleId must be a non-empty string.', '/moduleId');
	}
	const cutHeight = args.cutHeight === undefined ? 1.2 : args.cutHeight;
	if (typeof cutHeight !== 'number' || !Number.isFinite(cutHeight) || cutHeight <= 0 || cutHeight > 1000) {
		throw invalid('cutHeight must be a positive finite number.', '/cutHeight');
	}
	const format = choice(args, 'format', FORMATS, 'summary');
	return { moduleId: args.moduleId, cutHeight: m3(cutHeight), format };
}

function requireModule(scene: ReadScene, moduleId: string): ReadModule {
	const read = scene.modules.get(moduleId);
	if (!read) throw new AgentToolFailure('NOT_FOUND', `No arch module ${q(moduleId)}.`, { moduleId });
	if (read.state === 'detached') {
		throw new AgentToolFailure('MODULE_DETACHED', `Arch module ${q(moduleId)} is detached and cannot generate a floor plan.`, { moduleId });
	}
	if (read.state === 'orphaned') {
		throw new AgentToolFailure('MODULE_ORPHANED', `Arch module ${q(moduleId)} has no instance in the scene.`, { moduleId });
	}
	if (!read.evaluated) {
		throw new AgentToolFailure(
			'MODULE_NOT_EVALUABLE',
			`Arch module ${q(moduleId)} cannot be evaluated: ${read.failure?.reason ?? read.state}.`,
			{ moduleId, elementId: read.failure?.elementId ?? null }
		);
	}
	return read;
}

// ── poche helpers ─────────────────────────────────────────────────────────────────────────────────

function cleanRing(raw: readonly Vec2[]): PlanPt2[] {
	let pts: PlanPt2[] = [];
	for (const pt of raw) {
		const qpt: PlanPt2 = p2([pt[0], pt[1]]);
		const prev = pts.at(-1);
		if (!prev || Math.hypot(qpt[0] - prev[0], qpt[1] - prev[1]) > 1e-6) {
			pts.push(qpt);
		}
	}
	if (pts.length > 1) {
		const first = pts[0]!;
		const last = pts[pts.length - 1]!;
		if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-6) pts.pop();
	}
	// Strip intermediate collinear vertices left by kernel prism splits / T-junctions.
	let changed = true;
	while (changed && pts.length > 3) {
		changed = false;
		const nextPts: PlanPt2[] = [];
		const n = pts.length;
		for (let i = 0; i < n; i++) {
			const prev = nextPts.at(-1) ?? pts[(i - 1 + n) % n]!;
			const cur = pts[i]!;
			const next = pts[(i + 1) % n]!;
			const ux = cur[0] - prev[0];
			const uy = cur[1] - prev[1];
			const vx = next[0] - cur[0];
			const vy = next[1] - cur[1];
			const len1 = Math.hypot(ux, uy);
			const len2 = Math.hypot(vx, vy);
			const dot = ux * vx + uy * vy;
			const cross = ux * vy - uy * vx;
			if (dot > 0 && len1 > 0 && len2 > 0 && Math.abs(cross) <= 1e-7 * len1 * len2) {
				changed = true;
				continue;
			}
			nextPts.push(cur);
		}
		pts = nextPts;
	}
	return pts;
}

function ringBounds(ring: readonly PlanPt2[]): { minX: number; minY: number; maxX: number; maxY: number } {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [x, y] of ring) {
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (y < minY) minY = y;
		if (y > maxY) maxY = y;
	}
	return { minX, minY, maxX, maxY };
}

function pointInsideRings(pt: Vec2, outer: readonly Vec2[], holes: readonly (readonly Vec2[])[]): boolean {
	if (windingNumber(pt, outer) === 0) return false;
	for (const hole of holes) {
		if (windingNumber(pt, hole) !== 0) return false;
	}
	return true;
}

function groupPochePolygons(
	rawRings: readonly (readonly Vec2[])[],
	segments: readonly WallSegment[],
	spanningSlabs: readonly SlabElement[],
	z: number
): PlanPoche[] {
	type OuterGroup = {
		outer: PlanPt2[];
		area: number;
		bounds: ReturnType<typeof ringBounds>;
		holes: PlanPt2[][];
	};
	const outers: OuterGroup[] = [];
	const holes: { ring: PlanPt2[]; sample: Vec2 }[] = [];

	for (const raw of rawRings) {
		const ring = cleanRing(raw);
		if (ring.length < 3) continue;
		const area = signedArea(ring);
		if (Math.abs(area) <= 1e-9) continue;
		if (area > 0) {
			outers.push({ outer: ring, area, bounds: ringBounds(ring), holes: [] });
		} else {
			// Pick an edge midpoint shifted slightly inward or vertex test; vertex + midpoint avoids degeneracy.
			holes.push({ ring, sample: ring[0]! });
		}
	}

	for (const hole of holes) {
		const candidates = outers
			.filter((o) => windingNumber(hole.sample, o.outer) !== 0)
			.sort((a, b) => a.area - b.area);
		if (candidates[0]) candidates[0].holes.push(hole.ring);
	}

	const activeSegments = segments.filter((s) => s.z0 + EPS < z && z < s.z0 + s.h - EPS);
	const defaultId = spanningSlabs[0]?.elementId ?? activeSegments[0]?.elementId ?? 'poche';

	const pickElementId = (outer: readonly PlanPt2[], holeList: readonly (readonly PlanPt2[])[]): string => {
		const weights = new Map<string, number>();
		for (const s of activeSegments) {
			const samples: Vec2[] = [
				[(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2],
				[s.a[0] + s.d[0] * (s.length * 0.25), s.a[1] + s.d[1] * (s.length * 0.25)],
				[s.a[0] + s.d[0] * (s.length * 0.75), s.a[1] + s.d[1] * (s.length * 0.75)]
			];
			const hits = samples.filter((pt) => pointInsideRings(pt, outer, holeList)).length;
			if (hits > 0) {
				weights.set(s.elementId, (weights.get(s.elementId) ?? 0) + (s.length * hits) / samples.length);
			}
		}
		if (weights.size === 0) {
			for (const slab of spanningSlabs) {
				const pt = slab.outline[0] as Vec2 | undefined;
				if (pt && (pointInsideRings(pt, outer, holeList) || distanceToRings(pt, [outer, ...holeList]) <= 1e-4)) {
					return slab.elementId;
				}
			}
			return defaultId;
		}
		return [...weights.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]![0];
	};

	const grouped = outers.map((g) => ({
		elementId: pickElementId(g.outer, g.holes),
		rings: [g.outer, ...g.holes.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))],
		bounds: g.bounds
	}));

	grouped.sort(
		(a, b) =>
			a.bounds.minX - b.bounds.minX ||
			a.bounds.minY - b.bounds.minY ||
			cmp(a.elementId, b.elementId)
	);
	return grouped.map(({ elementId, rings }) => ({ elementId, rings }));
}

// ── openings ──────────────────────────────────────────────────────────────────────────────────────

function openingSymbols(
	moduleId: string,
	placements: readonly OpeningPlacement[],
	z: number
): { lines: PlanLine[]; arcs: PlanArc[] } {
	const lines: PlanLine[] = [];
	const arcs: PlanArc[] = [];

	for (const placement of placements) {
		const { opening, segment: s, x0, x1, zBottom, zTop } = placement;
		const ref = `${moduleId}:${opening.elementId}`;
		const toPlan = (x: number, y: number): PlanPt2 =>
			p2([s.a[0] + s.d[0] * x + s.n[0] * y, s.a[1] + s.d[1] * x + s.n[1] * y]);

		if (z <= zBottom || z >= zTop) {
			const cls = z <= zBottom ? 'opening-above' : 'opening-below';
			lines.push(
				{ cls, a: toPlan(x0, s.yR), b: toPlan(x1, s.yR), ref },
				{ cls, a: toPlan(x0, s.yL), b: toPlan(x1, s.yL), ref }
			);
			continue;
		}

		if (opening.openingType === 'void') continue;

		if (opening.openingType === 'window') {
			const yMid = (s.yL + s.yR) / 2;
			lines.push(
				{ cls: 'window', a: toPlan(x0, s.yR), b: toPlan(x1, s.yR), ref },
				{ cls: 'window', a: toPlan(x0, yMid), b: toPlan(x1, yMid), ref },
				{ cls: 'window', a: toPlan(x0, s.yL), b: toPlan(x1, s.yL), ref }
			);
			continue;
		}

		const fw = frameWidth(opening.width, opening.height, s.t);
		const radius = Math.max(0.01, m3(opening.width - 2 * fw));
		const swing = opening.swing ?? { hinge: 'start', side: 'left' };
		const hingeX = swing.hinge === 'start' ? x0 + fw : x1 - fw;
		const closedX = swing.hinge === 'start' ? x1 - fw : x0 + fw;
		const hingeY = swing.side === 'left' ? s.yL : s.yR;
		const openY = swing.side === 'left' ? hingeY + radius : hingeY - radius;

		const center = toPlan(hingeX, hingeY);
		const closedPt = toPlan(closedX, hingeY);
		const openPt = toPlan(hingeX, openY);

		lines.push({ cls: 'door-leaf', a: center, b: openPt, ref });

		const closedDegRaw = (Math.atan2(closedPt[1] - center[1], closedPt[0] - center[0]) * 180) / Math.PI;
		const openDegRaw = (Math.atan2(openPt[1] - center[1], openPt[0] - center[0]) * 180) / Math.PI;
		const closedDeg = ((closedDegRaw % 360) + 360) % 360;
		const delta = ((openDegRaw - closedDeg + 540) % 360) - 180;
		arcs.push({
			cls: 'door-swing',
			center,
			radius,
			startDeg: roundDeg(closedDeg),
			endDeg: roundDeg(closedDeg + delta),
			ref
		});
	}

	return { lines, arcs };
}

// ── slab `beyond` & `cut-freeform` segment utilities ──────────────────────────────────────────────

function clipSegmentOutsidePoche(
	a: Vec2,
	b: Vec2,
	poche: readonly PlanPoche[],
	allPocheEdges: readonly [PlanPt2, PlanPt2][]
): [PlanPt2, PlanPt2][] {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const len = Math.hypot(dx, dy);
	if (len <= 1e-6) return [];

	const ts: number[] = [0, 1];
	for (const [c, d] of allPocheEdges) {
		const ex = d[0] - c[0];
		const ey = d[1] - c[1];
		const denom = dx * ey - dy * ex;
		const rx = c[0] - a[0];
		const ry = c[1] - a[1];
		if (Math.abs(denom) > 1e-9) {
			const t = (rx * ey - ry * ex) / denom;
			const u = (rx * dy - ry * dx) / denom;
			if (t >= -1e-7 && t <= 1 + 1e-7 && u >= -1e-7 && u <= 1 + 1e-7) {
				ts.push(Math.max(0, Math.min(1, t)));
			}
		} else {
			const perp = Math.abs(dx * ry - dy * rx) / len;
			if (perp <= 1e-6) {
				const tc = ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (len * len);
				const td = ((d[0] - a[0]) * dx + (d[1] - a[1]) * dy) / (len * len);
				if (tc > 1e-7 && tc < 1 - 1e-7) ts.push(tc);
				if (td > 1e-7 && td < 1 - 1e-7) ts.push(td);
			}
		}
	}

	ts.sort((p, qv) => p - qv);
	const unique: number[] = [];
	for (const t of ts) {
		if (unique.length === 0 || t - unique[unique.length - 1]! > 1e-6) unique.push(t);
	}

	const kept: [PlanPt2, PlanPt2][] = [];
	const allRings = poche.flatMap((p) => p.rings);
	for (let i = 0; i + 1 < unique.length; i++) {
		const t0 = unique[i]!;
		const t1 = unique[i + 1]!;
		if ((t1 - t0) * len <= 1e-5) continue;
		const tm = (t0 + t1) / 2;
		const mid: Vec2 = [a[0] + dx * tm, a[1] + dy * tm];
		const insideAny = poche.some((poly) => {
			const [outer, ...holes] = poly.rings;
			return outer ? pointInsideRings(mid, outer, holes) : false;
		});
		if (insideAny || distanceToRings(mid, allRings) <= 1e-5) continue;
		kept.push([p2([a[0] + dx * t0, a[1] + dy * t0]), p2([a[0] + dx * t1, a[1] + dy * t1])]);
	}
	return kept;
}

function mergeCollinearLines(rawLines: readonly PlanLine[]): PlanLine[] {
	if (rawLines.length === 0) return [];
	type BucketEntry = { dir: [number, number]; origin: [number, number]; s: number; e: number; cls: PlanLine['cls']; ref: string };
	const buckets = new Map<string, BucketEntry[]>();

	for (const line of rawLines) {
		let dx = line.b[0] - line.a[0];
		let dy = line.b[1] - line.a[1];
		const len = Math.hypot(dx, dy);
		if (len <= 1e-6) continue;
		dx /= len;
		dy /= len;
		if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) {
			dx = -dx;
			dy = -dy;
		}
		const perp = dx * line.a[1] - dy * line.a[0];
		const key = `${line.cls}|${line.ref}|${Math.round(dx * 1e5)}|${Math.round(dy * 1e5)}|${Math.round(perp * 1e5)}`;
		const origin: [number, number] = [-dy * perp, dx * perp];
		const t0 = dx * line.a[0] + dy * line.a[1];
		const t1 = dx * line.b[0] + dy * line.b[1];
		const entry: BucketEntry = {
			dir: [dx, dy],
			origin,
			s: Math.min(t0, t1),
			e: Math.max(t0, t1),
			cls: line.cls,
			ref: line.ref
		};
		const list = buckets.get(key);
		if (list) list.push(entry);
		else buckets.set(key, [entry]);
	}

	const merged: PlanLine[] = [];
	const seen = new Set<string>();
	for (const list of buckets.values()) {
		list.sort((a, b) => a.s - b.s || a.e - b.e);
		let cur = list[0]!;
		for (let i = 1; i <= list.length; i++) {
			const next = list[i];
			if (next && next.s <= cur.e + 2e-5) {
				if (next.e > cur.e) cur = { ...cur, e: next.e };
				continue;
			}
			const a = p2([cur.origin[0] + cur.dir[0] * cur.s, cur.origin[1] + cur.dir[1] * cur.s]);
			const b = p2([cur.origin[0] + cur.dir[0] * cur.e, cur.origin[1] + cur.dir[1] * cur.e]);
			if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-5) {
				const [pA, pB] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
				const sig = `${cur.cls}|${cur.ref}|${pA[0]},${pA[1]}->${pB[0]},${pB[1]}`;
				if (!seen.has(sig)) {
					seen.add(sig);
					merged.push({ cls: cur.cls, a: pA, b: pB, ref: cur.ref });
				}
			}
			if (next) cur = next;
		}
	}

	merged.sort(
		(u, v) =>
			cmp(u.cls, v.cls) ||
			cmp(u.ref, v.ref) ||
			u.a[0] - v.a[0] ||
			u.a[1] - v.a[1] ||
			u.b[0] - v.b[0] ||
			u.b[1] - v.b[1]
	);
	return merged;
}

function buildBeyondLines(moduleId: string, slabs: readonly SlabElement[], poche: readonly PlanPoche[], z: number): PlanLine[] {
	const allPocheEdges: [PlanPt2, PlanPt2][] = [];
	for (const poly of poche) {
		for (const ring of poly.rings) {
			for (let i = 0; i < ring.length; i++) {
				allPocheEdges.push([ring[i]!, ring[(i + 1) % ring.length]!]);
			}
		}
	}

	const raw: PlanLine[] = [];
	const orderedSlabs = [...slabs].sort((a, b) => cmp(a.elementId, b.elementId));
	for (const slab of orderedSlabs) {
		const bottom = slab.topElevation - slab.thickness;
		const spansZ = bottom + EPS < z && z < slab.topElevation - EPS;
		if (spansZ || slab.topElevation > z + EPS) continue;
		const ref = `${moduleId}:${slab.elementId}`;
		for (const ring of [slab.outline, ...(slab.holes ?? [])]) {
			for (let i = 0; i < ring.length; i++) {
				const a = ring[i]! as Vec2;
				const b = ring[(i + 1) % ring.length]! as Vec2;
				for (const [sa, sb] of clipSegmentOutsidePoche(a, b, poche, allPocheEdges)) {
					raw.push({ cls: 'beyond', a: sa, b: sb, ref });
				}
			}
		}
	}
	return mergeCollinearLines(raw);
}

function sliceFreeformMeshes(scene: ReadScene, read: ReadModule, cutHeight: number): PlanLine[] {
	const modWorld = read.placements[0] ?? new Matrix4();
	const zWorld = apply(modWorld, [0, 0, cutHeight])[2];
	const invMod = modWorld.clone().invert();
	const raw: PlanLine[] = [];

	const snapZ = (dz: number) => (Math.abs(dz) <= 1e-7 ? 0 : dz);
	const lerpPt = (
		va: readonly [number, number, number],
		vb: readonly [number, number, number],
		dza: number,
		dzb: number
	): readonly [number, number, number] => {
		const t = dza / (dza - dzb);
		return [va[0] + t * (vb[0] - va[0]), va[1] + t * (vb[1] - va[1]), va[2] + t * (vb[2] - va[2])];
	};

	for (const o of freeformOccurrences(scene)) {
		if (o.path.some((id) => !scene.visible(id))) continue;
		const { positions, faces } = o.mesh;
		const ptAt = (vi: number) =>
			apply(o.toWorld, [positions[vi * 3]!, positions[vi * 3 + 1]!, positions[vi * 3 + 2]!]);

		for (const face of faces) {
			if (face.hidden) continue;
			const tris = face.triangles;
			for (let k = 0; k + 2 < tris.length; k += 3) {
				const v0 = ptAt(tris[k]!);
				const v1 = ptAt(tris[k + 1]!);
				const v2 = ptAt(tris[k + 2]!);
				const dz0 = snapZ(v0[2] - zWorld);
				const dz1 = snapZ(v1[2] - zWorld);
				const dz2 = snapZ(v2[2] - zWorld);

				// Coplanar triangle lying on the cut plane: edges belong to non-coplanar neighbors.
				if (dz0 === 0 && dz1 === 0 && dz2 === 0) continue;
				if ((dz0 > 0 && dz1 > 0 && dz2 > 0) || (dz0 < 0 && dz1 < 0 && dz2 < 0)) continue;

				const pts: (readonly [number, number, number])[] = [];
				const pairs: [readonly [number, number, number], number, readonly [number, number, number], number][] = [
					[v0, dz0, v1, dz1],
					[v1, dz1, v2, dz2],
					[v2, dz2, v0, dz0]
				];
				for (const [va, dza, vb, dzb] of pairs) {
					if (dza === 0) pts.push(va);
					if ((dza > 0 && dzb < 0) || (dza < 0 && dzb > 0)) pts.push(lerpPt(va, vb, dza, dzb));
				}

				// Deduplicate identical vertex hits when an edge touches zWorld.
				const unique3: (readonly [number, number, number])[] = [];
				for (const pt of pts) {
					if (!unique3.some((u) => Math.hypot(u[0] - pt[0], u[1] - pt[1], u[2] - pt[2]) <= 1e-6)) {
						unique3.push(pt);
					}
				}
				if (unique3.length !== 2) continue;
				const l0 = apply(invMod, unique3[0]!);
				const l1 = apply(invMod, unique3[1]!);
				if (Math.hypot(l1[0] - l0[0], l1[1] - l0[1]) <= 1e-6) continue;
				raw.push({
					cls: 'cut-freeform',
					a: [l0[0], l0[1]],
					b: [l1[0], l1[1]],
					ref: o.owner
				});
				if (raw.length > MAX_RAW_FREEFORM_CROSSINGS) {
					throw new AgentToolFailure(
						'BUDGET_EXCEEDED',
						`Freeform cut exceeded maximum crossing budget (${MAX_FREEFORM_CUT_SEGMENTS} segments).`,
						{ max: MAX_FREEFORM_CUT_SEGMENTS }
					);
				}
			}
		}
	}

	const merged = mergeCollinearLines(raw);
	if (merged.length > MAX_FREEFORM_CUT_SEGMENTS) {
		throw new AgentToolFailure(
			'BUDGET_EXCEEDED',
			`Freeform cut produced ${merged.length} segments (limit ${MAX_FREEFORM_CUT_SEGMENTS}).`,
			{ count: merged.length, max: MAX_FREEFORM_CUT_SEGMENTS }
		);
	}
	return merged;
}

// ── spaces, bounds, dims ──────────────────────────────────────────────────────────────────────────

function polygonCentroid(outer: readonly Vec2[], holes: readonly (readonly Vec2[])[]): Vec2 | null {
	let weightedArea = 0;
	let cxSum = 0;
	let cySum = 0;
	for (const [sign, ring] of [[1, outer], ...holes.map((h) => [-1, h] as const)] as const) {
		let ring2A = 0;
		let rx = 0;
		let ry = 0;
		for (let i = 0; i < ring.length; i++) {
			const a = ring[i]!;
			const b = ring[(i + 1) % ring.length]!;
			const c = a[0] * b[1] - b[0] * a[1];
			ring2A += c;
			rx += (a[0] + b[0]) * c;
			ry += (a[1] + b[1]) * c;
		}
		const area = Math.abs(ring2A) / 2;
		if (area <= 1e-9 || Math.abs(ring2A) <= 1e-9) continue;
		const cx = rx / (3 * ring2A);
		const cy = ry / (3 * ring2A);
		weightedArea += sign * area;
		cxSum += sign * area * cx;
		cySum += sign * area * cy;
	}
	if (weightedArea <= 1e-9) return null;
	return [cxSum / weightedArea, cySum / weightedArea];
}

function planSpaces(read: ReadModule): PlanSpace[] {
	const spaces: PlanSpace[] = [];
	for (const s of read.evaluated!.spaces) {
		const ring = s.enclosed && s.ring.length >= 3 ? cleanRing(s.ring) : null;
		let label: PlanPt2 = p2(s.seed);
		if (ring && ring.length >= 3) {
			const c = polygonCentroid(ring, s.holes);
			if (c && pointInsideRings(c, ring, s.holes) && distanceToRings(c, [ring, ...s.holes]) > 0.05) {
				label = p2(c);
			}
		}
		spaces.push({
			elementId: s.elementId,
			name: s.name,
			area: s.enclosed ? a2(s.area) : 0,
			ring,
			label,
			enclosed: s.enclosed
		});
	}
	for (const seed of read.seedsInWall) {
		const el = read.module.elements.find((e) => e.elementId === seed.elementId);
		spaces.push({
			elementId: seed.elementId,
			name: (el?.name as string | undefined) ?? seed.elementId,
			area: 0,
			ring: null,
			label: p2(seed.at),
			enclosed: false
		});
	}
	return spaces.sort((a, b) => cmp(a.elementId, b.elementId));
}

function boundsOfPlan(
	poche: readonly PlanPoche[],
	lines: readonly PlanLine[],
	arcs: readonly PlanArc[],
	spaces: readonly PlanSpace[]
): { all: PlanBounds | null; pocheBounds: PlanBounds | null } {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	let pMinX = Infinity;
	let pMinY = Infinity;
	let pMaxX = -Infinity;
	let pMaxY = -Infinity;

	const expand = (x: number, y: number) => {
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (y < minY) minY = y;
		if (y > maxY) maxY = y;
	};
	for (const poly of poche) {
		for (const ring of poly.rings) {
			for (const [x, y] of ring) {
				expand(x, y);
				if (x < pMinX) pMinX = x;
				if (x > pMaxX) pMaxX = x;
				if (y < pMinY) pMinY = y;
				if (y > pMaxY) pMaxY = y;
			}
		}
	}
	for (const l of lines) {
		expand(l.a[0], l.a[1]);
		expand(l.b[0], l.b[1]);
	}
	for (const arc of arcs) {
		expand(arc.center[0] - arc.radius, arc.center[1] - arc.radius);
		expand(arc.center[0] + arc.radius, arc.center[1] + arc.radius);
	}
	for (const sp of spaces) {
		expand(sp.label[0], sp.label[1]);
		if (sp.ring) for (const [x, y] of sp.ring) expand(x, y);
	}

	const all = Number.isFinite(minX) ? { min: p2([minX, minY]), max: p2([maxX, maxY]) } : null;
	const pocheBounds = Number.isFinite(pMinX) ? { min: p2([pMinX, pMinY]), max: p2([pMaxX, pMaxY]) } : null;
	return { all, pocheBounds };
}

function overallDims(pocheBounds: PlanBounds | null): PlanDim[] {
	if (!pocheBounds) return [];
	const [minX, minY] = pocheBounds.min;
	const [maxX, maxY] = pocheBounds.max;
	const dims: PlanDim[] = [];
	if (maxX - minX > EPS) {
		dims.push({ cls: 'overall', a: p2([minX, minY]), b: p2([maxX, minY]), offset: 0.8, text: a2(maxX - minX).toFixed(2) });
	}
	if (maxY - minY > EPS) {
		dims.push({ cls: 'overall', a: p2([minX, minY]), b: p2([minX, maxY]), offset: 0.8, text: a2(maxY - minY).toFixed(2) });
	}
	return dims;
}

// ── public builder, summary & deterministic SVG ───────────────────────────────────────────────────

type BuiltPlan = { plan: FloorPlanJson; placements: OpeningPlacement[] };

function buildFloorPlanInternal(
	scene: ReadScene,
	revision: number,
	args: FloorPlanArgs,
	kernel: Kernel
): BuiltPlan {
	const read = requireModule(scene, args.moduleId);
	const walls: WallElement[] = [];
	const slabs: SlabElement[] = [];
	const openings: OpeningElement[] = [];
	for (const el of read.module.elements) {
		if (el.kind === 'wall') walls.push(el as unknown as WallElement);
		else if (el.kind === 'slab') slabs.push(el as unknown as SlabElement);
		else if (el.kind === 'opening') openings.push(el as unknown as OpeningElement);
	}

	const created: Solid[] = [];
	let rawRings: Vec2[][] = [];
	let segments: WallSegment[] = [];
	let placements: OpeningPlacement[] = [];
	const spanningSlabs = slabs
		.filter((s) => s.topElevation - s.thickness + EPS < args.cutHeight && args.cutHeight < s.topElevation - EPS)
		.sort((a, b) => cmp(a.elementId, b.elementId));

	try {
		const wallById = new Map(walls.map((w) => [w.elementId, w]));
		const network = buildWallNetwork(kernel, walls);
		if (network.solid) created.push(network.solid);
		segments = network.segments;
		placements = placeOpenings(network, wallById, openings);

		const sliceParts: Solid[] = [];
		if (network.solid) {
			const activeCutters: Solid[] = [];
			for (const p of placements) {
				if (p.zBottom + EPS < args.cutHeight && args.cutHeight < p.zTop - EPS) {
					const cutter = openingCutter(kernel, p, p.segment.tag);
					created.push(cutter);
					activeCutters.push(cutter);
				}
			}
			if (activeCutters.length > 0) {
				const cutWalls = kernel.difference(network.solid, activeCutters);
				created.push(cutWalls);
				sliceParts.push(cutWalls);
			} else {
				sliceParts.push(network.solid);
			}
		}

		for (const slab of spanningSlabs) {
			const slabSolid = buildSlab(kernel, slab, 0);
			created.push(slabSolid);
			sliceParts.push(slabSolid);
		}

		if (sliceParts.length === 1) {
			rawRings = kernel.sliceAt(sliceParts[0]!, args.cutHeight);
		} else if (sliceParts.length > 1) {
			const combined = kernel.union(sliceParts);
			created.push(combined);
			rawRings = kernel.sliceAt(combined, args.cutHeight);
		}
	} finally {
		kernel.release(...created);
	}

	const poche = groupPochePolygons(rawRings, segments, spanningSlabs, args.cutHeight);
	const openingGeom = openingSymbols(read.moduleId, placements, args.cutHeight);
	const beyond = buildBeyondLines(read.moduleId, slabs, poche, args.cutHeight);
	const freeform = sliceFreeformMeshes(scene, read, args.cutHeight);

	const allLines = [...openingGeom.lines, ...beyond, ...freeform].sort(
		(a, b) =>
			cmp(a.cls, b.cls) ||
			cmp(a.ref, b.ref) ||
			a.a[0] - b.a[0] ||
			a.a[1] - b.a[1] ||
			a.b[0] - b.b[0] ||
			a.b[1] - b.b[1]
	);
	const allArcs = [...openingGeom.arcs].sort((a, b) => cmp(a.ref, b.ref));
	const spaces = planSpaces(read);
	const { all: bounds, pocheBounds } = boundsOfPlan(poche, allLines, allArcs, spaces);
	const dims = overallDims(pocheBounds);

	return {
		placements,
		plan: {
			schema: 'sibambo-plan-v1',
			moduleId: read.moduleId,
			revision,
			cutHeight: args.cutHeight,
			bounds,
			poche,
			lines: allLines,
			arcs: allArcs,
			spaces,
			dims
		}
	};
}

export function buildFloorPlan(
	scene: ReadScene,
	revision: number,
	args: FloorPlanArgs,
	kernel: Kernel
): FloorPlanJson {
	return buildFloorPlanInternal(scene, revision, args, kernel).plan;
}

export function formatPlanSummary(scene: ReadScene, plan: FloorPlanJson, placements: readonly OpeningPlacement[] = []): string {
	const read = scene.modules.get(plan.moduleId)!;
	const name = read.module.name ? ` (${q(read.module.name)})` : '';
	const walls = read.module.elements.filter((e) => e.kind === 'wall') as unknown as WallElement[];
	const cutAbove = walls.length > 0 && plan.poche.length === 0 && walls.every((w) => (w.baseElevation ?? 0) + w.height <= plan.cutHeight + EPS);
	const dimX = plan.dims.find((d) => Math.abs(d.a[1] - d.b[1]) <= EPS)?.text;
	const dimY = plan.dims.find((d) => Math.abs(d.a[0] - d.b[0]) <= EPS)?.text;
	const ringCount = plan.poche.reduce((sum, p) => sum + p.rings.length, 0);
	const wallsLine =
		plan.poche.length === 0
			? `Walls cut: 0 poche rings${cutAbove ? ' · (cut above walls)' : ''}`
			: `Walls cut: ${ringCount} poche ${ringCount === 1 ? 'ring' : 'rings'} (${plan.poche.length} ${plan.poche.length === 1 ? 'polygon' : 'polygons'})${dimX && dimY ? ` · overall ${dimX} × ${dimY} m` : ''}`;

	const openingLines: string[] = [];
	if (placements.length > 0) {
		for (const p of [...placements].sort((a, b) => cmp(a.opening.elementId, b.opening.elementId))) {
			const op = p.opening;
			const status =
				plan.cutHeight <= p.zBottom
					? 'above cut'
					: plan.cutHeight >= p.zTop
						? 'below cut'
						: op.openingType === 'void'
							? 'cut void'
							: 'cut';
			openingLines.push(
				`  ${plan.moduleId}:${op.elementId} ${op.openingType} on ${op.hostElementId} along ${fm(op.along)} width ${fm(op.width)} [${fm(p.zBottom)}..${fm(p.zTop)}] (${status})`
			);
		}
	} else {
		const openingMap = new Map<string, string>();
		for (const line of plan.lines) {
			if (line.cls === 'window' || line.cls === 'opening-above' || line.cls === 'opening-below') {
				openingMap.set(line.ref, line.cls);
			} else if (line.cls === 'door-leaf') {
				openingMap.set(line.ref, 'door');
			}
		}
		for (const arc of plan.arcs) openingMap.set(arc.ref, 'door');
		for (const [id, kind] of [...openingMap.entries()].sort((a, b) => cmp(a[0], b[0]))) {
			openingLines.push(`  ${id} (${kind})`);
		}
	}

	const evaluatedSpaces = new Map((read.evaluated?.spaces ?? []).map((s) => [s.elementId, s]));
	const spaceLines = plan.spaces.map((s) => {
		const ev = evaluatedSpaces.get(s.elementId);
		const clear = ev?.bbox ? ` clear ${fm(ev.bbox.maxX - ev.bbox.minX)}×${fm(ev.bbox.maxY - ev.bbox.minY)} (bbox)` : '';
		return `  ${plan.moduleId}:${s.elementId} ${q(s.name)} ${s.enclosed ? formatAreaSqm(s.area) : 'unenclosed'}${clear}`;
	});

	const freeformCount = plan.lines.filter((l) => l.cls === 'cut-freeform').length;
	const beyondCount = plan.lines.filter((l) => l.cls === 'beyond').length;
	const findings = collectSceneFindings(scene).filter((f) => f.scope === plan.moduleId);

	const out = [
		`Floor plan · module ${plan.moduleId}${name} · rev ${plan.revision} · cut z = ${fm(plan.cutHeight)}`,
		wallsLine,
		...(spaceLines.length ? ['Spaces:', ...spaceLines] : ['Spaces: none']),
		...(openingLines.length ? ['Openings:', ...openingLines] : ['Openings: none']),
		...(beyondCount ? [`Beyond: ${beyondCount} slab ${beyondCount === 1 ? 'edge' : 'edges'}`] : []),
		...(freeformCount ? [`Freeform cut: ${freeformCount} ${freeformCount === 1 ? 'segment' : 'segments'}`] : []),
		issuesLine(totalsOf(findings)),
		...findings.slice(0, 10).map((f) => `  ${findingLine(findingRow(f))}`)
	];
	return out.join('\n');
}

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function planToSvg(plan: FloorPlanJson): string {
	const vb = planViewBox(plan);
	const lines: string[] = [
		`<?xml version="1.0" encoding="UTF-8"?>`,
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeXml(vb.viewBox)}" width="100%" height="100%" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">`,
		`  <title>${escapeXml(`${plan.moduleId} cut z=${plan.cutHeight.toFixed(2)}m`)}</title>`,
		`  <rect x="${vb.minX}" y="${vb.minY}" width="${vb.width}" height="${vb.height}" fill="#ffffff"/>`,
		`  <g transform="scale(1,-1)">`
	];

	for (const l of plan.lines) {
		if (l.cls !== 'beyond') continue;
		lines.push(`    <line class="beyond" x1="${l.a[0]}" y1="${l.a[1]}" x2="${l.b[0]}" y2="${l.b[1]}" stroke="#6b7280" stroke-width="0.008" data-ref="${escapeXml(l.ref)}"/>`);
	}
	for (const p of plan.poche) {
		const d = planPochePathD(p.rings);
		if (!d) continue;
		lines.push(`    <path class="poche" d="${d}" fill="#1d1f24" fill-rule="evenodd" data-element-id="${escapeXml(p.elementId)}"/>`);
	}
	for (const l of plan.lines) {
		if (l.cls === 'beyond') continue;
		const dash = l.cls === 'opening-above' || l.cls === 'opening-below' ? ` stroke="#6b7280" stroke-width="0.008" stroke-dasharray="0.06 0.04"` : ` stroke="#1d1f24" stroke-width="${l.cls === 'door-leaf' ? '0.012' : '0.01'}"`;
		lines.push(`    <line class="${l.cls}" x1="${l.a[0]}" y1="${l.a[1]}" x2="${l.b[0]}" y2="${l.b[1]}"${dash} data-ref="${escapeXml(l.ref)}"/>`);
	}
	for (const arc of plan.arcs) {
		const d = planArcPathD(arc);
		if (!d) continue;
		lines.push(`    <path class="door-swing" d="${d}" fill="none" stroke="#1d1f24" stroke-width="0.008" data-ref="${escapeXml(arc.ref)}"/>`);
	}
	for (const d of plan.dims) {
		const g = planDimGeometry(d);
		lines.push(`    <line class="dim" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="#4b5563" stroke-width="0.008"/>`);
	}
	lines.push(`  </g>`);

	if (plan.spaces.length > 0) {
		lines.push(`  <g class="spaces">`);
		for (const s of plan.spaces) {
			const lx = s.label[0];
			const ly = -s.label[1];
			const areaText = s.enclosed ? formatAreaSqm(s.area) : 'unenclosed';
			lines.push(
				`    <text class="space-label" x="${lx}" y="${ly}" text-anchor="middle" font-size="0.22" fill="#1d1f24" data-element-id="${escapeXml(s.elementId)}"><tspan x="${lx}" dy="-0.08">${escapeXml(s.name)}</tspan><tspan x="${lx}" dy="0.26">${escapeXml(areaText)}</tspan></text>`
			);
		}
		lines.push(`  </g>`);
	}
	if (plan.dims.length > 0) {
		lines.push(`  <g class="dims">`);
		for (const d of plan.dims) {
			const g = planDimGeometry(d);
			const sy = -g.ty;
			const rot = g.vertical ? ` transform="rotate(-90 ${g.tx} ${sy})"` : '';
			lines.push(`    <text class="dim-label" x="${g.tx}" y="${sy}" text-anchor="middle" font-size="0.22" fill="#4b5563"${rot}>${escapeXml(d.text)}</text>`);
		}
		lines.push(`  </g>`);
	}

	lines.push(`</svg>`);
	return lines.join('\n');
}

export function getFloorPlan(scene: ReadScene, revision: number, args: FloorPlanArgs, kernel: Kernel): Record<string, unknown> {
	const { plan, placements } = buildFloorPlanInternal(scene, revision, args, kernel);
	if (args.format === 'json') return plan as unknown as Record<string, unknown>;
	if (args.format === 'svg') return { format: 'svg', svg: planToSvg(plan) };
	return { format: 'text', text: formatPlanSummary(scene, plan, placements) };
}
