import { describe, expect, test } from 'bun:test';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { sharedKernel as kernel } from '../../src/lib/arch/kernel.js';
import { buildFloorPlan } from '../../src/lib/arch/plan.js';
import { readScene } from '../../src/lib/arch/read-model.js';
import {
	planArcPathD,
	planPochePathD,
	planViewBox,
	safeSvgFileName,
	type FloorPlanJson
} from '../../src/lib/agent/plan-types.js';
import { newDocument } from '../arch/fixtures/agent-harness.js';
import { opening, space, wall } from '../arch/fixtures/modules.js';

const ROOT = resolve(import.meta.dir, '../../src');

async function loadCompiledFloorPlanPanel() {
	const raw = readFileSync(resolve(ROOT, 'lib/agent/FloorPlanPanel.svelte'), 'utf8');
	const transpiler = new Bun.Transpiler({ loader: 'ts' });
	const jsSvelte = raw.replace(/<script lang="ts">([\s\S]*?)<\/script>/, (_m, body: string) => {
		const stripped = transpiler.transformSync(body);
		return `<script>\n${stripped}\n</script>`;
	});
	const compiled = compile(jsSvelte, { generate: 'server', filename: 'FloorPlanPanel.svelte' });
	const planTypesUrl = pathToFileURL(resolve(ROOT, 'lib/agent/plan-types.ts')).href;
	const code = compiled.js.code.replace(/(['"])\.\/plan-types\.js\1/g, `'${planTypesUrl}'`);
	const outPath = resolve(import.meta.dir, `.tmp-ssr-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
	writeFileSync(outPath, code, 'utf8');
	try {
		return (await import(pathToFileURL(outPath).href)).default;
	} finally {
		rmSync(outPath, { force: true });
	}
}

describe('WP9 Denah UI: FloorPlanPanel & wiring', () => {
	test('source guards: pure SVG Svelte template (no {@html}), no manifold-3d or kernel imports in agent UI, XMLSerializer + 300ms debounce present', () => {
		const panelSrc = readFileSync(resolve(ROOT, 'lib/agent/FloorPlanPanel.svelte'), 'utf8');
		const typesSrc = readFileSync(resolve(ROOT, 'lib/agent/plan-types.ts'), 'utf8');
		const agentPanelSrc = readFileSync(resolve(ROOT, 'lib/agent/AgentPanel.svelte'), 'utf8');
		const pageSrc = readFileSync(resolve(ROOT, 'routes/+page.svelte'), 'utf8');

		expect(panelSrc).not.toContain('{@html');
		expect(panelSrc).toContain('XMLSerializer');
		expect(panelSrc).toContain('300');
		expect(panelSrc).toContain('Unduh SVG');
		expect(panelSrc).toContain('fill-rule="evenodd"');
		expect(panelSrc).not.toMatch(/from\s+['"][^'"]*(manifold-3d|arch\/kernel|arch\/tools|arch\/plan)/);
		expect(typesSrc).not.toMatch(/from\s+['"][^'"]*(manifold-3d|three|arch\/)/);

		expect(agentPanelSrc).toContain('Denah');
		expect(pageSrc).toContain('<FloorPlanPanel');
		expect(pageSrc).toContain("tool: 'get_floor_plan'");
	});

	test('renders FloorPlanPanel via Svelte SSR from real plan.json (poche, door-swing, window, beyond, dims, 12.00 m2) with XSS escaping', async () => {
		const harness = await newDocument();
		const elements = [
			wall('w-loop', [[0, 0], [4, 0], [4, 3], [0, 3]], { closed: true, height: 2.8, side: 'right' }),
			opening('door-a', 'w-loop', 1.0, 0.9, 2.1, 0, 'door'),
			opening('win-a', 'w-loop', 4.8, 1.2, 1.1, 0.9, 'window'),
			{
				kind: 'slab',
				elementId: 'terrace',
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
			},
			space('living', 'Ruang <Tamu>', [2.0, 1.5])
		];
		const writeRes = await harness.call('edit_model', {
			changes: [
				{ op: 'create_module', moduleId: 'house/ground', name: 'Lantai <1>' },
				...elements.map((element) => ({ op: 'add', moduleId: 'house/ground', element }))
			]
		});
		expect(writeRes.ok).toBe(true);

		await kernel.init();
		const plan: FloorPlanJson = buildFloorPlan(
			readScene(harness.graph(), kernel),
			harness.revision(),
			{ moduleId: 'house/ground', cutHeight: 1.2, format: 'json' },
			kernel
		);
		expect(kernel.liveCount()).toBe(0);

		const CompiledPanel = await loadCompiledFloorPlanPanel();
		const { body } = render(CompiledPanel, {
			props: {
				open: true,
				modules: [{ id: 'house/ground', name: 'Lantai <1>' }],
				revision: harness.revision(),
				requestPlan: async () => plan,
				onClose: () => {},
				initialPlan: plan
			}
		});

		expect(body).toContain('class="denah-panel"');
		expect(body).toContain('class="poche"');
		expect(body).toContain('class="door-swing"');
		expect(body).toContain('class="window"');
		expect(body).toContain('class="beyond"');
		expect(body).toContain('class="space-label"');
		expect(body).toContain('12.00 m²');
		expect(body).toContain('Ruang &lt;Tamu');
		expect(body).toContain('4.30');
		expect(body).toContain('3.30');
		expect(body).not.toContain('Ruang <Tamu>');
	});

	test('pure plan-types helpers produce valid viewBox, SVG paths, and safe download filenames', () => {
		const d = planPochePathD([
			[
				[0, 0],
				[4, 0],
				[4, 3],
				[0, 3]
			]
		]);
		expect(d).toBe('M0 0 L4 0 L4 3 L0 3 Z');

		const arcD = planArcPathD({ cls: 'door-swing', center: [1, 0], radius: 0.8, startDeg: 0, endDeg: 90, ref: 'd1' });
		expect(arcD).toBe('M1.8 0 A0.8 0.8 0 0 1 1 0.8');

		const vb = planViewBox({
			schema: 'sibambo-plan-v1',
			moduleId: 'a/b',
			revision: 1,
			cutHeight: 1.2,
			bounds: { min: [0, 0], max: [4, 3] },
			poche: [],
			lines: [],
			arcs: [],
			spaces: [],
			dims: [{ cls: 'overall', a: [0, 0], b: [4, 0], offset: 0.8, text: '4.00' }]
		});
		expect(vb.viewBox).toBe('-1.2 -4.2 6.4 5.4');
		expect(safeSvgFileName('house/ground:01')).toBe('house-ground-01.svg');
	});
});
