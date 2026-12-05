/**
 * Pure floor-plan transport types and SVG geometry helpers shared by the
 * Svelte Denah panel (`FloorPlanPanel.svelte`) and archival/headless callers.
 *
 * Intentionally free of `manifold-3d`, `three`, or `arch/*` kernel imports so
 * the browser main-thread UI bundle stays lightweight and isolated.
 */

export type PlanFormat = 'summary' | 'json' | 'svg';
export type PlanPt2 = [number, number];

export type PlanLineClass =
	| 'window'
	| 'door-leaf'
	| 'opening-above'
	| 'opening-below'
	| 'beyond'
	| 'cut-freeform';

export interface PlanPoche {
	elementId: string;
	rings: PlanPt2[][];
}

export interface PlanLine {
	cls: PlanLineClass;
	a: PlanPt2;
	b: PlanPt2;
	ref: string;
}

export interface PlanArc {
	cls: 'door-swing';
	center: PlanPt2;
	radius: number;
	startDeg: number;
	endDeg: number;
	ref: string;
}

export interface PlanSpace {
	elementId: string;
	name: string;
	area: number;
	ring: PlanPt2[] | null;
	label: PlanPt2;
	enclosed: boolean;
}

export interface PlanDim {
	cls: 'overall';
	a: PlanPt2;
	b: PlanPt2;
	offset: number;
	text: string;
}

export interface PlanBounds {
	min: PlanPt2;
	max: PlanPt2;
}

export interface FloorPlanJson {
	schema: 'sibambo-plan-v1';
	moduleId: string;
	revision: number;
	cutHeight: number;
	bounds: PlanBounds | null;
	poche: PlanPoche[];
	lines: PlanLine[];
	arcs: PlanArc[];
	spaces: PlanSpace[];
	dims: PlanDim[];
}

export interface FloorPlanModuleOption {
	id: string;
	name?: string;
}

export interface PlanViewBox {
	minX: number;
	minY: number;
	width: number;
	height: number;
	viewBox: string;
}

function n3(n: number): number {
	const v = Math.round(n * 1000) / 1000;
	return Object.is(v, -0) ? 0 : v;
}

function degToRad(deg: number): number {
	return (deg * Math.PI) / 180;
}

export function planPochePathD(rings: readonly (readonly PlanPt2[])[]): string {
	const parts: string[] = [];
	for (const ring of rings) {
		if (ring.length < 3) continue;
		const head = `M${n3(ring[0][0])} ${n3(ring[0][1])}`;
		const tail = ring
			.slice(1)
			.map((pt) => `L${n3(pt[0])} ${n3(pt[1])}`)
			.join(' ');
		parts.push(`${head} ${tail} Z`);
	}
	return parts.join(' ');
}

export function planArcPathD(arc: PlanArc): string {
	const r = Math.max(0, n3(arc.radius));
	if (r <= 0) return '';
	const a0 = degToRad(arc.startDeg);
	const a1 = degToRad(arc.endDeg);
	const x1 = n3(arc.center[0] + r * Math.cos(a0));
	const y1 = n3(arc.center[1] + r * Math.sin(a0));
	const x2 = n3(arc.center[0] + r * Math.cos(a1));
	const y2 = n3(arc.center[1] + r * Math.sin(a1));
	const delta = arc.endDeg - arc.startDeg;
	const largeArc = Math.abs(delta) > 180 ? 1 : 0;
	const sweep = delta >= 0 ? 1 : 0;
	return `M${x1} ${y1} A${r} ${r} 0 ${largeArc} ${sweep} ${x2} ${y2}`;
}

export function planDimGeometry(dim: PlanDim): {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	tx: number;
	ty: number;
	vertical: boolean;
} {
	const [ax, ay] = dim.a;
	const [bx, by] = dim.b;
	const horizontal = Math.abs(by - ay) <= Math.abs(bx - ax);
	if (horizontal) {
		const y = n3(ay - dim.offset);
		return {
			x1: n3(ax),
			y1: y,
			x2: n3(bx),
			y2: y,
			tx: n3((ax + bx) / 2),
			ty: n3(y - 0.16),
			vertical: false
		};
	}
	const x = n3(ax - dim.offset);
	return {
		x1: x,
		y1: n3(ay),
		x2: x,
		y2: n3(by),
		tx: n3(x - 0.22),
		ty: n3((ay + by) / 2),
		vertical: true
	};
}

/**
 * Computes an SVG `viewBox` in metres for `<g transform="scale(1,-1)">`
 * plan coordinates (`svgX = x`, `svgY = -y`).
 */
export function planViewBox(plan: FloorPlanJson, pad = 1.2): PlanViewBox {
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	const expand = (x: number, y: number): void => {
		if (!Number.isFinite(x) || !Number.isFinite(y)) return;
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (y < minY) minY = y;
		if (y > maxY) maxY = y;
	};
	if (plan.bounds) {
		expand(plan.bounds.min[0], plan.bounds.min[1]);
		expand(plan.bounds.max[0], plan.bounds.max[1]);
	}
	for (const p of plan.poche) {
		for (const ring of p.rings) {
			for (const [x, y] of ring) expand(x, y);
		}
	}
	for (const l of plan.lines) {
		expand(l.a[0], l.a[1]);
		expand(l.b[0], l.b[1]);
	}
	for (const a of plan.arcs) {
		expand(a.center[0] - a.radius, a.center[1] - a.radius);
		expand(a.center[0] + a.radius, a.center[1] + a.radius);
	}
	for (const s of plan.spaces) {
		expand(s.label[0], s.label[1]);
		if (s.ring) {
			for (const [x, y] of s.ring) expand(x, y);
		}
	}
	if (!Number.isFinite(minX)) {
		return { minX: -2, minY: -2, width: 4, height: 4, viewBox: '-2 -2 4 4' };
	}
	let bx0 = minX - pad;
	let bx1 = maxX + pad;
	let by0 = minY - pad;
	let by1 = maxY + pad;
	for (const d of plan.dims) {
		const g = planDimGeometry(d);
		const extra = 0.18;
		bx0 = Math.min(bx0, g.x1 - extra, g.x2 - extra, g.tx - extra);
		bx1 = Math.max(bx1, g.x1 + extra, g.x2 + extra, g.tx + extra);
		by0 = Math.min(by0, g.y1 - extra, g.y2 - extra, g.ty - extra);
		by1 = Math.max(by1, g.y1 + extra, g.y2 + extra, g.ty + extra);
	}
	const vbMinX = n3(bx0);
	const vbMinY = n3(-by1);
	const width = Math.max(0.5, n3(bx1 - bx0));
	const height = Math.max(0.5, n3(by1 - by0));
	return {
		minX: vbMinX,
		minY: vbMinY,
		width,
		height,
		viewBox: `${vbMinX} ${vbMinY} ${width} ${height}`
	};
}

export function safeSvgFileName(moduleId: string): string {
	const cleaned = moduleId
		.trim()
		.replace(/[^a-zA-Z0-9._-]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return `${cleaned || 'denah'}.svg`;
}

export function formatAreaSqm(area: number): string {
	const rounded = Math.round(area * 100) / 100;
	return `${(Object.is(rounded, -0) ? 0 : rounded).toFixed(2)} m²`;
}
