/**
 * Regression tests for O-4 gate:
 * - Single-click / pick on managed module exterior wall or opening resolves to the architectural element face (not parent instance).
 * - Selection, hover/pick, and read-only drill-down (`enter`) never trigger `MODULE_DETACHED`.
 * - `describe_scene` reports `moduleId`, `elementId`, `kind`, and `hostWallId` (for openings) even from root context `[]`.
 * - `describe_element` on a managed container instance populates `children` with its architectural elements.
 * - `selection` metadata from `describe_scene` can be used directly to add/move an opening on the selected exterior wall.
 */
import { describe, expect, test } from 'bun:test';
import { OrthographicCamera, Raycaster, Vector2, Vector3 } from 'three';
import type { PreparedSceneViewport } from '@sibambo/viewport';
import { readManaged } from '../../src/lib/arch/managed.js';
import { createKernel } from '../../src/lib/arch/kernel.js';
import { readScene, worldZUp } from '../../src/lib/arch/read-model.js';
import { buildModelEdit } from '../../src/lib/authoring/model.js';
import { ModelingController } from '../../src/lib/authoring/model-tools.js';
import type { AuthoringCheckpoint } from '../../src/lib/authoring/protocol.js';
import { AgentHarness, newDocument } from './fixtures/agent-harness.js';
import { lHouse } from './fixtures/scenes.js';

function createViewportForGraph(harness: AgentHarness) {
	// Camera looking from (-X, +Y_yup, +Z_yup) towards the house center so exterior walls & windows are visible.
	const camera = new OrthographicCamera(-12, 12, 12, -12, 0.1, 100);
	camera.position.set(-15, 6, -3.5);
	camera.up.set(0, 1, 0);
	camera.lookAt(0, 1.5, -3.5);
	camera.updateMatrixWorld(true);

	const caster = new Raycaster();
	const overlays = new Map<string, any>();

	const viewport = {
		rayFromScreen(x: number, y: number) {
			caster.setFromCamera(new Vector2((x / 1000) * 2 - 1, 1 - (y / 1000) * 2), camera);
			return caster.ray.clone();
		},
		projectWorldToScreen(p: readonly [number, number, number]) {
			const v = new Vector3(...p).project(camera);
			return { x: (v.x + 1) * 500, y: (1 - v.y) * 500, inFront: true, visible: true };
		},
		setDomainOverlay(key: string, value: any) {
			overlays.get(key)?.traverse((o: any) => {
				o.geometry?.dispose();
				o.material?.dispose();
			});
			overlays.delete(key);
			if (value) overlays.set(key, value);
		}
	};

	let cachedSeq = -1;
	let cachedCheckpoint: AuthoringCheckpoint | null = null;
	const checkpoint = (): AuthoringCheckpoint => {
		const seq = (harness.dispatcher as any).sequence as number;
		if (!cachedCheckpoint || cachedSeq !== seq) {
			cachedSeq = seq;
			cachedCheckpoint = {
				snapshot: (harness.dispatcher as any).document.snapshot(),
				sequence: seq,
				history: (harness.dispatcher as any).history.checkpoint()
			};
		}
		return cachedCheckpoint;
	};

	const controller = new ModelingController({
		checkpoint,
		viewport: () => viewport as unknown as PreparedSceneViewport,
		enabled: () => true,
		submit: async () => {
			throw new Error('Selection / drill-down must not submit geometry edits.');
		},
		change: () => {},
		contextChanged: () => {},
		error: (m) => {
			throw new Error(m);
		}
	});
	controller.refresh();

	// Project a Z-up module-local point into screen coordinates (Runtime is Y-up: [x, z, -y]).
	const clickZUp = (x: number, y: number, z: number) => {
		const screen = viewport.projectWorldToScreen([x, z, -y]);
		const event = {
			clientX: screen.x,
			clientY: screen.y,
			button: 0,
			shiftKey: false,
			ctrlKey: false,
			metaKey: false
		} as PointerEvent;
		controller.down(event);
		controller.up(event);
	};

	const dispose = () => {
		controller.dispose();
		expect(overlays.size).toBe(0);
	};

	return { controller, viewport, clickZUp, dispose };
}

describe('O-4 managed module selection, drill-down isolation & MCP perception', () => {
	test('single-click on exterior wall selects wall face with moduleId/elementId/kind and keeps module ok', async () => {
		const harness = await newDocument();
		await harness.addModule(lHouse());
		const container = harness.containerOf('house/ground');
		const { controller, clickZUp, dispose } = createViewportForGraph(harness);

		try {
			// Click on the west exterior wall (x = -0.15, y = 2.0, z = 1.5) from root path [].
			clickZUp(-0.15, 2.0, 1.5);

			expect(controller.state.path).toEqual([]);
			expect(controller.state.selection).toHaveLength(1);
			expect(controller.state.selection[0]?.type).toBe('face');

			// Status must remain 'ok' (never MODULE_DETACHED).
			expect(readManaged(harness.graph()).get('house/ground')?.state).toBe('ok');

			harness.context = {
				mode: 'authoring',
				path: controller.state.path,
				selection: controller.state.selection
			};
			const sceneJson = await harness.ok('describe_scene', { format: 'json' });
			expect(sceneJson.selection.items).toHaveLength(1);
			expect(sceneJson.selection.items[0]).toMatchObject({
				type: 'face',
				found: true,
				moduleId: 'house/ground',
				elementId: 'shell',
				kind: 'wall',
				hostWallId: null
			});

			// Selection metadata can directly drive edit_model to add a window on the selected exterior wall.
			const sel = sceneJson.selection.items[0];
			await harness.ok('edit_model', {
				changes: [
					{
						op: 'add',
						moduleId: sel.moduleId,
						element: {
							kind: 'opening',
							elementId: 'win-new',
							hostElementId: sel.elementId,
							openingType: 'window',
							along: 27.5,
							width: 1.0,
							height: 1.0,
							sillHeight: 1.0
						}
					}
				]
			});
			expect(readManaged(harness.graph()).get('house/ground')?.state).toBe('ok');
		} finally {
			dispose();
		}
	});

	test('single-click on opening (window) selects opening face with elementId and hostWallId', async () => {
		const harness = await newDocument();
		await harness.addModule(lHouse());
		const { controller, clickZUp, dispose } = createViewportForGraph(harness);

		try {
			// lHouse() has win-w on west wall (y from 5.0..6.2 at x = -0.15, z = 1.5).
			// Click on the glazing/frame of win-w.
			clickZUp(-0.075, 5.6, 1.5);

			expect(controller.state.selection).toHaveLength(1);
			expect(controller.state.selection[0]?.type).toBe('face');

			harness.context = {
				mode: 'authoring',
				path: controller.state.path,
				selection: controller.state.selection
			};
			const sceneJson = await harness.ok('describe_scene', { format: 'json' });
			expect(sceneJson.selection.items[0]).toMatchObject({
				type: 'face',
				found: true,
				moduleId: 'house/ground',
				elementId: 'win-w',
				kind: 'opening',
				hostWallId: 'shell'
			});

			// Use hostWallId / elementId from selection to move the window along its host wall.
			const sel = sceneJson.selection.items[0];
			await harness.ok('edit_model', {
				changes: [
					{
						op: 'update',
						moduleId: sel.moduleId,
						elementId: sel.elementId,
						set: { along: 24.5 }
					}
				]
			});
			expect(readManaged(harness.graph()).get('house/ground')?.state).toBe('ok');
		} finally {
			dispose();
		}
	});

	test('read-only drill-down (enter) does not trigger MODULE_DETACHED and get_floor_plan succeeds', async () => {
		const harness = await newDocument();
		await harness.addModule(lHouse());
		const container = harness.containerOf('house/ground');
		const { controller, clickZUp, dispose } = createViewportForGraph(harness);

		try {
			controller.selectOccurrence([container]);
			controller.enter();
			expect(controller.state.path).toEqual([container]);

			clickZUp(-0.15, 2.0, 1.5);
			expect(controller.state.selection).toHaveLength(1);
			expect(controller.state.selection[0]?.type).toBe('face');

			expect(readManaged(harness.graph()).get('house/ground')?.state).toBe('ok');

			harness.context = {
				mode: 'authoring',
				path: controller.state.path,
				selection: controller.state.selection
			};
			const sceneJson = await harness.ok('describe_scene', { format: 'json' });
			expect(sceneJson.selection.items[0]).toMatchObject({
				type: 'face',
				found: true,
				moduleId: 'house/ground',
				elementId: 'shell',
				kind: 'wall'
			});

			const plan = await harness.ok('get_floor_plan', { moduleId: 'house/ground', format: 'json' });
			expect(plan.moduleId).toBe('house/ground');
		} finally {
			dispose();
		}
	});

	test('describe_element on managed container instance lists all architectural children', async () => {
		const harness = await newDocument();
		await harness.addModule(lHouse());
		const container = harness.containerOf('house/ground');

		const elemJson = await harness.ok('describe_element', { ids: [container], format: 'json' });
		const item = elemJson.items[0];
		expect(item.managed).toEqual({ moduleId: 'house/ground', state: 'ok' });
		expect(item.children.length).toBeGreaterThan(0);
		expect(item.children).toContainEqual({ id: 'house/ground:shell', kind: 'wall', name: 'shell' });
		expect(item.children).toContainEqual({
			id: 'house/ground:win-w',
			kind: 'opening',
			name: 'win-w',
			hostWallId: 'shell'
		});
	});

	test('box selection picks the managed container only, so the owner can still move or erase the house', async () => {
		const harness = await newDocument();
		await harness.addModule(lHouse());
		const container = harness.containerOf('house/ground');
		const { controller, viewport, dispose } = createViewportForGraph(harness);
		const event = (clientX: number, clientY: number) => ({ clientX, clientY, button: 0, shiftKey: false, ctrlKey: false, metaKey: false }) as PointerEvent;
		const drag = (x0: number, y0: number, x1: number, y1: number) => {
			controller.down(event(x0, y0));
			controller.up(event(x1, y1));
		};

		try {
			// Window (left to right) around the whole house, then crossing (right to left).
			drag(-1000, -1000, 2000, 2000);
			expect(controller.state.selection).toEqual([{ type: 'instance', id: container }]);
			drag(2000, 2000, -1000, -1000);
			expect(controller.state.selection).toEqual([{ type: 'instance', id: container }]);
			// A small crossing box whose corners land inside one wall face must not add that face either.
			const wall = viewport.projectWorldToScreen([-0.15, 1.5, -2.0]);
			drag(wall.x + 4, wall.y + 4, wall.x - 4, wall.y - 4);
			expect(controller.state.selection).toEqual([{ type: 'instance', id: container }]);

			const graph = harness.graph();
			for (const action of [
				{ type: 'erase' as const, selection: controller.state.selection },
				{ type: 'transform' as const, selection: controller.state.selection, delta: [1, 0, 0] as [number, number, number], copy: false, count: 1, spacing: 'multiply' as const, radial: null }
			])
				expect(() => buildModelEdit(graph, [], action, 1000)).not.toThrow();
		} finally {
			dispose();
		}
	});
});
