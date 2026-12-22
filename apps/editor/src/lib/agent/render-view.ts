/**
 * `render_view` — a picture of the open model for the agent (SIB-AI-ENABLE-001 C5).
 *
 * Runs on the page because the authoring worker has no GPU context. It draws the acknowledged
 * checkpoint into its own detached canvas, so the owner's camera, selection and viewport are
 * never touched, and nothing in the document changes.
 *
 * Arguments and results use the agent's frame: metres, +Z up. Rendering uses (x, z, -y).
 */
import { OrthographicCamera, PerspectiveCamera, Plane, Scene, Vector3, WebGLRenderer, type Camera } from 'three';
import type { BomcSnapshot } from '@sibambo/bomc-document';
import { addRendererSceneLighting, applyRendererColorDefaults } from '@sibambo/viewport';
import { AgentToolFailure } from '../arch/errors.js';
import { disposeAuthoringProjection, projectAuthoringScene } from '../authoring/scene.js';
import { isRecord } from '../authoring/protocol.js';

export type Vec3 = [number, number, number];
export type Box = { min: Vec3; max: Vec3 };
export const RENDER_VIEWS = ['iso', 'front', 'back', 'left', 'right', 'top', 'eye'] as const;
export type RenderView = typeof RENDER_VIEWS[number];
export type RenderViewArgs = {
	view: RenderView; position: Vec3 | null; target: Vec3 | null; focus: Box | null;
	cutHeight: number | null; width: number; height: number; edges: boolean;
};
export type RenderViewResult = {
	revision: number; view: RenderView; width: number; height: number;
	camera: { position: Vec3; target: Vec3; projection: 'perspective' | 'orthographic' };
	modelBounds: Box; mimeType: 'image/jpeg'; bytes: number; image: string;
};

const KEYS = new Set(['view', 'position', 'target', 'focus', 'cutHeight', 'width', 'height', 'edges']);
const LIMIT = 100_000;
const MIN_SIZE = 256, MAX_SIZE = 1280;
const MARGIN = 1.06;
/** Direction from the target to the camera, in the agent's frame. Front looks along +Y. */
const DIRECTIONS: Record<Exclude<RenderView, 'eye'>, Vec3> = {
	iso: [0.72, -1, 0.68], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 0, 1]
};

const invalid = (message: string): never => { throw new AgentToolFailure('INVALID_REQUEST', message); };
const toRuntime = ([x, y, z]: Vec3) => new Vector3(x, z, -y);
const round = (value: number) => Math.round(value * 1000) / 1000 || 0;
const toAgent = (v: Vector3): Vec3 => [round(v.x), round(-v.z), round(v.y)];

function point(value: unknown, name: string): Vec3 {
	if (!Array.isArray(value) || value.length !== 3 || !value.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMIT)) {
		invalid(`${name} must be [x, y, z] in metres.`);
	}
	return [...value as Vec3];
}
function size(value: unknown, name: string, fallback: number): number {
	if (value === undefined || value === null) return fallback;
	if (!Number.isInteger(value) || (value as number) < MIN_SIZE || (value as number) > MAX_SIZE) invalid(`${name} must be a whole number from ${MIN_SIZE} to ${MAX_SIZE}.`);
	return value as number;
}

export function parseRenderViewArgs(args: Record<string, unknown>): RenderViewArgs {
	const unknown = Object.keys(args).find((key) => !KEYS.has(key));
	if (unknown) invalid(`Unknown argument ${unknown}.`);
	const view = args.view ?? 'iso';
	if (!(RENDER_VIEWS as readonly unknown[]).includes(view)) invalid(`view must be one of: ${RENDER_VIEWS.join(', ')}.`);
	const given = (key: string) => args[key] !== undefined && args[key] !== null;
	const eye = view === 'eye';
	if (eye !== given('position') || eye !== given('target')) invalid("position and target are both required for view 'eye' and not allowed for other views.");
	if (eye && given('focus')) invalid("focus does not apply to view 'eye'; aim with position and target.");
	const position = eye ? point(args.position, 'position') : null, target = eye ? point(args.target, 'target') : null;
	if (position && target && toRuntime(position).distanceTo(toRuntime(target)) < 1e-3) invalid('position and target must differ.');
	let focus: Box | null = null;
	if (given('focus')) {
		const box = args.focus;
		if (!isRecord(box) || Object.keys(box).some((key) => key !== 'min' && key !== 'max')) invalid('focus must be {min:[x,y,z], max:[x,y,z]}.');
		focus = { min: point((box as Record<string, unknown>).min, 'focus.min'), max: point((box as Record<string, unknown>).max, 'focus.max') };
		if (focus.min.some((value, axis) => value >= focus!.max[axis]!)) invalid('focus.min must be below focus.max on every axis.');
	}
	const cutHeight = given('cutHeight') ? args.cutHeight : null;
	if (cutHeight !== null && (typeof cutHeight !== 'number' || !Number.isFinite(cutHeight) || Math.abs(cutHeight) > LIMIT)) invalid('cutHeight must be a number in metres.');
	if (given('edges') && typeof args.edges !== 'boolean') invalid('edges must be true or false.');
	return {
		view: view as RenderView, position, target, focus, cutHeight: cutHeight as number | null,
		width: size(args.width, 'width', 1024), height: size(args.height, 'height', 768), edges: args.edges !== false
	};
}

/**
 * Camera that shows the whole box. Elevations and top are orthographic, so lengths compare;
 * with `focus` they start at the near side of that box and therefore cut away what is in front.
 */
export function frameCamera(args: RenderViewArgs, bounds: Box): { camera: Camera; position: Vec3; target: Vec3; projection: 'perspective' | 'orthographic' } {
	const aspect = args.width / args.height;
	const whole = corners(bounds);
	if (args.view === 'eye') {
		const position = toRuntime(args.position!), target = toRuntime(args.target!);
		const far = Math.max(...whole.map((corner) => corner.distanceTo(position)), position.distanceTo(target)) * 1.1 + 1;
		const camera = new PerspectiveCamera(65, aspect, 0.05, far);
		// Looking straight up or down needs another up vector.
		const forward = target.clone().sub(position).normalize();
		if (Math.abs(forward.y) > 0.999) camera.up.set(0, 0, -1);
		aim(camera, position, target);
		return { camera, position: toAgent(position), target: toAgent(target), projection: 'perspective' };
	}
	const box = args.focus ?? bounds;
	const shown = corners(box);
	const target = shown[0]!.clone().add(shown[7]!).multiplyScalar(0.5);
	const direction = toRuntime(DIRECTIONS[args.view]).normalize();
	const up = args.view === 'top' ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
	const right = up.clone().cross(direction).normalize(), above = direction.clone().cross(right);
	const local = (corner: Vector3) => { const v = corner.clone().sub(target); return { x: Math.abs(v.dot(right)), y: Math.abs(v.dot(above)), z: v.dot(direction) }; };
	const nearSide = Math.max(...shown.map((corner) => local(corner).z)), farSide = Math.min(...whole.map((corner) => local(corner).z), ...shown.map((corner) => local(corner).z));
	if (args.view === 'iso') {
		const fov = 35, tanY = Math.tan((fov * Math.PI) / 360), tanX = tanY * aspect;
		const distance = Math.max(...shown.map((corner) => { const v = local(corner); return Math.max(v.x / tanX, v.y / tanY) * MARGIN + v.z; }), 0.5);
		const camera = new PerspectiveCamera(fov, aspect, Math.max(0.02, distance / 2000), distance - farSide + 1);
		camera.up.copy(up);
		const position = target.clone().addScaledVector(direction, distance);
		aim(camera, position, target);
		return { camera, position: toAgent(position), target: toAgent(target), projection: 'perspective' };
	}
	const halfWidth = Math.max(...shown.map((corner) => local(corner).x), 0.05) * MARGIN, halfHeight = Math.max(...shown.map((corner) => local(corner).y), 0.05) * MARGIN;
	const half = Math.max(halfHeight, halfWidth / aspect), gap = 0.01;
	const camera = new OrthographicCamera(-half * aspect, half * aspect, half, -half, 0, nearSide - farSide + 2 * gap + 1);
	camera.up.copy(up);
	const position = target.clone().addScaledVector(direction, nearSide + gap);
	aim(camera, position, target.clone().addScaledVector(direction, nearSide - 1));
	return { camera, position: toAgent(position), target: toAgent(target), projection: 'orthographic' };
}

function aim(camera: PerspectiveCamera | OrthographicCamera, position: Vector3, target: Vector3) {
	camera.position.copy(position);
	camera.lookAt(target);
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld(true);
}
function corners(box: Box): Vector3[] {
	return Array.from({ length: 8 }, (_, i) => toRuntime([i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]));
}

function unavailable(message: string): AgentToolFailure {
	return new AgentToolFailure('VIEW_UNAVAILABLE', message);
}

export class RenderViewTool {
	private renderer: WebGLRenderer | null = null;

	/** Throws AgentToolFailure; never changes the document or the owner's viewport. */
	render(rawArgs: Record<string, unknown>, snapshot: BomcSnapshot): RenderViewResult {
		const args = parseRenderViewArgs(rawArgs);
		if (snapshot.graph.meshes.length === 0) throw new AgentToolFailure('INVALID_REQUEST', 'The model is still empty, so there is nothing to look at.');
		const renderer = this.acquire();
		const projection = projectAuthoringScene(snapshot, { faceStyle: 'shaded-textures', effects: { xray: false, ambientOcclusion: false } });
		try {
			projection.group.traverse((object) => {
				if (object.name === 'construction-guides' || (!args.edges && object.name === 'editor-authoring-source-edges')) object.visible = false;
			});
			const { min, max } = projection.bounds;
			const bounds: Box = { min: [min.x, -max.z, min.y], max: [max.x, -min.z, max.y] };
			const cut = args.cutHeight;
			const shown: Box = cut !== null && cut > bounds.min[2] && cut < bounds.max[2] ? { min: bounds.min, max: [bounds.max[0], bounds.max[1], cut] } : bounds;
			const framed = frameCamera(args, shown);
			const scene = new Scene();
			addRendererSceneLighting(scene, false);
			scene.add(projection.group);
			renderer.setSize(args.width, args.height, false);
			renderer.clippingPlanes = cut === null ? [] : [new Plane(new Vector3(0, -1, 0), cut)];
			renderer.render(scene, framed.camera);
			if (renderer.getContext().isContextLost()) { this.dispose(); throw unavailable('The browser lost its graphics context.'); }
			// Read back in the same task: the drawing buffer is not preserved after it.
			const image = renderer.domElement.toDataURL('image/jpeg', 0.86).split(',')[1] ?? '';
			if (!image) throw unavailable('The browser could not encode the picture.');
			return {
				revision: snapshot.revision, view: args.view, width: args.width, height: args.height,
				camera: { position: framed.position, target: framed.target, projection: framed.projection },
				modelBounds: { min: bounds.min.map(round) as Vec3, max: bounds.max.map(round) as Vec3 },
				mimeType: 'image/jpeg', bytes: Math.floor(image.length * 3 / 4) - (image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0), image
			};
		} finally {
			disposeAuthoringProjection(projection.group);
			renderer.renderLists.dispose();
		}
	}

	dispose(): void {
		this.renderer?.dispose();
		this.renderer?.forceContextLoss();
		this.renderer = null;
	}

	private acquire(): WebGLRenderer {
		if (this.renderer && !this.renderer.getContext().isContextLost()) return this.renderer;
		this.renderer = null;
		try {
			const renderer = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: false });
			renderer.setPixelRatio(1);
			applyRendererColorDefaults(renderer);
			return this.renderer = renderer;
		} catch {
			throw unavailable('This browser cannot draw the model (WebGL is unavailable).');
		}
	}
}
