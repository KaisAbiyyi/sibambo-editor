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
import { g8, opening, space, wall } from '../arch/fixtures/modules.js';

const ROOT = resolve(import.meta.dir, '../../src');

async function loadCompiledFloorPlanPanel(generate: 'server' | 'client') {
	const raw = readFileSync(resolve(ROOT, 'lib/agent/FloorPlanPanel.svelte'), 'utf8');
	const transpiler = new Bun.Transpiler({ loader: 'ts' });
	const jsSvelte = raw.replace(/<script lang="ts">([\s\S]*?)<\/script>/, (_m, body: string) => {
		const stripped = transpiler.transformSync(body);
		return `<script>\n${stripped}\n</script>`;
	});
	const compiled = compile(jsSvelte, { generate, filename: 'FloorPlanPanel.svelte' });
	const planTypesUrl = pathToFileURL(resolve(ROOT, 'lib/agent/plan-types.ts')).href;
	const code = compiled.js.code.replace(/(['"])\.\/plan-types\.js\1/g, `'${planTypesUrl}'`);
	const outPath = resolve(
		import.meta.dir,
		`.tmp-${generate}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`
	);
	writeFileSync(outPath, code, 'utf8');
	try {
		return (await import(pathToFileURL(outPath).href)).default;
	} finally {
		rmSync(outPath, { force: true });
	}
}

/**
 * Minimal DOM stub sufficient for Svelte 5 client `mount()` and `unmount()` to execute
 * real keyed `#each` diffing (`each_key_duplicate` detection) inside Bun unit tests.
 */
function installMinimalDom() {
	class MockNode {
		nodeType: number;
		parentNode: MockNode | null = null;
		childNodes: MockNode[] = [];
		attributes = new Map<string, string>();
		nodeValue: string | null = null;
		style: Record<string, string> = {};
		value = '';
		disabled = false;
		selected = false;
		defaultSelected = false;
		selectedIndex = 0;
		constructor(nodeType: number, nodeValue: string | null = null) {
			this.nodeType = nodeType;
			this.nodeValue = nodeValue;
		}
		get firstChild(): MockNode | null {
			return this.childNodes[0] ?? null;
		}
		get lastChild(): MockNode | null {
			return this.childNodes.at(-1) ?? null;
		}
		get nextSibling(): MockNode | null {
			if (!this.parentNode) return null;
			const idx = this.parentNode.childNodes.indexOf(this);
			return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
		}
		get previousSibling(): MockNode | null {
			if (!this.parentNode) return null;
			const idx = this.parentNode.childNodes.indexOf(this);
			return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
		}
		get textContent(): string {
			if (this.nodeType === 3) return this.nodeValue ?? '';
			return this.childNodes.map((c) => c.textContent).join('');
		}
		set textContent(v: string) {
			if (this.nodeType === 3) {
				this.nodeValue = v;
				return;
			}
			for (const c of this.childNodes) c.parentNode = null;
			this.childNodes = v ? [new MockNode(3, v)] : [];
			if (this.childNodes[0]) this.childNodes[0].parentNode = this;
		}
		appendChild<T extends MockNode>(child: T): T {
			return this.insertBefore(child, null);
		}
		insertBefore<T extends MockNode>(child: T, ref: MockNode | null): T {
			if ((child as any).nodeType === 11) {
				const kids = [...child.childNodes];
				for (const k of kids) this.insertBefore(k, ref);
				return child;
			}
			if (child.parentNode) {
				const prevIdx = child.parentNode.childNodes.indexOf(child);
				if (prevIdx >= 0) child.parentNode.childNodes.splice(prevIdx, 1);
			}
			child.parentNode = this;
			const idx = ref ? this.childNodes.indexOf(ref) : -1;
			if (idx >= 0) this.childNodes.splice(idx, 0, child);
			else this.childNodes.push(child);
			return child;
		}
		removeChild(child: MockNode) {
			const idx = this.childNodes.indexOf(child);
			if (idx >= 0) this.childNodes.splice(idx, 1);
			child.parentNode = null;
			return child;
		}
		remove() {
			this.parentNode?.removeChild(this);
		}
		before(...nodes: (MockNode | string)[]) {
			if (!this.parentNode) return;
			for (const n of nodes) {
				this.parentNode.insertBefore(typeof n === 'string' ? new MockNode(3, n) : n, this);
			}
		}
		append(...nodes: (MockNode | string)[]) {
			for (const n of nodes) {
				this.appendChild(typeof n === 'string' ? new MockNode(3, n) : n);
			}
		}
		cloneNode(deep = false): MockNode {
			const copy =
				this instanceof MockElement
					? new MockElement(this.tagName, this.namespaceURI)
					: new MockNode(this.nodeType, this.nodeValue);
			for (const [k, v] of this.attributes) copy.attributes.set(k, v);
			if (deep) {
				for (const c of this.childNodes) copy.appendChild(c.cloneNode(true));
			}
			return copy;
		}
	}

	class MockElement extends MockNode {
		tagName: string;
		namespaceURI: string;
		__events: Record<string, Function[]> = {};
		private _content: MockNode | null = null;
		constructor(tagName: string, namespaceURI = 'http://www.w3.org/1999/xhtml') {
			super(1);
			this.tagName = tagName;
			this.namespaceURI = namespaceURI;
		}
		get nodeName(): string {
			return this.tagName;
		}
		get parentElement(): MockElement | null {
			return this.parentNode instanceof MockElement ? this.parentNode : null;
		}
		dispatchEvent(): boolean {
			return true;
		}
		get content(): MockNode {
			return (this._content ??= new MockNode(11));
		}
		get options(): MockElement[] {
			return this.querySelectorAll('option');
		}
		get ownerDocument(): any {
			return (globalThis as any).document;
		}
		get innerHTML(): string {
			return '';
		}
		set innerHTML(html: string) {
			const container = this.tagName.toLowerCase() === 'template' ? this.content : this;
			for (const c of container.childNodes) c.parentNode = null;
			container.childNodes = [];
			if (html.trim().length > 0) {
				const parsed = parseHtmlIntoNodes(html, this.namespaceURI);
				for (const node of parsed) container.appendChild(node);
			}
		}
		setAttribute(k: string, v: unknown) {
			this.attributes.set(k, String(v));
		}
		removeAttribute(k: string) {
			this.attributes.delete(k);
		}
		getAttribute(k: string) {
			return this.attributes.get(k) ?? null;
		}
		addEventListener(type: string, fn: Function) {
			(this.__events[type] ??= []).push(fn);
		}
		removeEventListener() {}
		querySelectorAll(selector: string): MockElement[] {
			const out: MockElement[] = [];
			const cls = selector.startsWith('.') ? selector.slice(1) : null;
			const tag = selector.includes('.') ? selector.split('.')[0] : null;
			const walk = (node: MockNode) => {
				for (const c of node.childNodes) {
					if (c instanceof MockElement) {
						const cClass = (c.getAttribute('class') ?? '').split(/\s+/);
						if ((cls ? cClass.includes(cls) : true) && (!tag || c.tagName.toLowerCase() === tag.toLowerCase())) {
							if (selector.includes('.')) {
								const wantCls = selector.split('.')[1]!;
								if (cClass.includes(wantCls)) out.push(c);
							} else {
								out.push(c);
							}
						}
					}
					walk(c);
				}
			};
			walk(this);
			return out;
		}
	}

	function parseHtmlIntoNodes(html: string, defaultNs: string): MockNode[] {
		const root = new MockElement('root', defaultNs);
		const stack: MockElement[] = [root];
		const tokenRe = /<!---->|<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)>|<([a-zA-Z0-9-]+)([^>]*?)\s*(\/?)>|([^<]+)/g;
		let m: RegExpExecArray | null;
		while ((m = tokenRe.exec(html)) !== null) {
			const top = stack[stack.length - 1]!;
			if (m[0].startsWith('<!--')) {
				top.appendChild(new MockNode(8, m[0].slice(4, -3)));
			} else if (m[1]) {
				if (stack.length > 1) stack.pop();
			} else if (m[2]) {
				const tag = m[2];
				const attrsRaw = m[3] ?? '';
				const selfClose = m[4] === '/' || tag.toLowerCase() === 'input';
				const ns = tag.toLowerCase() === 'svg' ? 'http://www.w3.org/2000/svg' : top.namespaceURI;
				const el = new MockElement(tag, ns);
				const attrRe = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
				let am: RegExpExecArray | null;
				while ((am = attrRe.exec(attrsRaw)) !== null) {
					el.setAttribute(am[1]!, am[2] ?? '');
				}
				top.appendChild(el);
				if (!selfClose) stack.push(el);
			} else if (m[5]) {
				top.appendChild(new MockNode(3, m[5]));
			}
		}
		return root.childNodes;
	}

	const g = globalThis as any;
	const prev = {
		document: g.document,
		window: g.window,
		Node: g.Node,
		Element: g.Element,
		HTMLElement: g.HTMLElement,
		SVGElement: g.SVGElement,
		Text: g.Text,
		Comment: g.Comment,
		MutationObserver: g.MutationObserver
	};
	const doc = {
		createElement: (tag: string) => new MockElement(tag),
		createElementNS: (ns: string, tag: string) => new MockElement(tag, ns),
		createTextNode: (v: string) => new MockNode(3, v),
		createComment: (v = '') => new MockNode(8, v),
		createDocumentFragment: () => new MockNode(11),
		importNode: (n: MockNode, deep?: boolean) => n.cloneNode(deep),
		addEventListener: () => {},
		removeEventListener: () => {}
	};
	g.document = doc;
	g.window = g;
	g.Node = MockNode;
	g.Element = MockElement;
	g.HTMLElement = MockElement;
	g.SVGElement = MockElement;
	g.Text = MockNode;
	g.Comment = MockNode;
	g.MutationObserver = class {
		observe() {}
		disconnect() {}
		takeRecords() {
			return [];
		}
	};
	return {
		host: new MockElement('div'),
		restore: () => Object.assign(g, prev)
	};
}

describe('WP9 Denah UI: FloorPlanPanel & wiring', () => {
	test('source guards: pure SVG Svelte template (no {@html}), keyed by index (no duplicate key crash), bundle isolation, XMLSerializer + 300ms debounce', () => {
		const panelSrc = readFileSync(resolve(ROOT, 'lib/agent/FloorPlanPanel.svelte'), 'utf8');
		const typesSrc = readFileSync(resolve(ROOT, 'lib/agent/plan-types.ts'), 'utf8');
		const agentPanelSrc = readFileSync(resolve(ROOT, 'lib/agent/AgentPanel.svelte'), 'utf8');
		const pageSrc = readFileSync(resolve(ROOT, 'routes/+page.svelte'), 'utf8');

		expect(panelSrc).not.toContain('{@html');
		expect(panelSrc).toContain('plan.poche as item, i (i)');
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

	test('client mount with real G8 plan (two shell:1 poche segments) mounts without each_key_duplicate and switches modules cleanly on failure', async () => {
		const harness = await newDocument();
		const g8Mod = g8();
		const writeRes = await harness.call('edit_model', {
			changes: [
				{ op: 'create_module', moduleId: g8Mod.moduleId, name: 'G8 Ground' },
				...g8Mod.elements.map((element) => ({ op: 'add', moduleId: g8Mod.moduleId, element }))
			]
		});
		expect(writeRes.ok).toBe(true);

		await kernel.init();
		const g8Plan = buildFloorPlan(
			readScene(harness.graph(), kernel),
			harness.revision(),
			{ moduleId: g8Mod.moduleId, cutHeight: 1.2, format: 'json' },
			kernel
		);
		expect(kernel.liveCount()).toBe(0);
		// Confirm real G8 data produces two poche pieces sharing elementId='shell' and rings.length===1
		expect(g8Plan.poche).toHaveLength(2);
		expect(g8Plan.poche.map((p) => `${p.elementId}:${p.rings.length}`)).toEqual(['shell:1', 'shell:1']);

		const dom = installMinimalDom();
		try {
			const ClientPanel = await loadCompiledFloorPlanPanel('client');
			const svelteClientUrl = pathToFileURL(resolve(ROOT, '../../../node_modules/svelte/src/index-client.js')).href;
			const { mount, unmount, flushSync } = await import(svelteClientUrl);

			const app = mount(ClientPanel, {
				target: dom.host as unknown as Element,
				props: {
					open: true,
					modules: [{ id: g8Mod.moduleId, name: 'G8 Ground' }],
					revision: harness.revision(),
					requestPlan: async () => g8Plan,
					onClose: () => {},
					initialPlan: g8Plan
				}
			});
			flushSync();

			const pochePaths = (dom.host as any).querySelectorAll('path.poche');
			expect(pochePaths).toHaveLength(2);
			expect((dom.host as any).querySelectorAll('path.door-swing')).toHaveLength(1);
			expect((dom.host as any).querySelectorAll('line.window')).toHaveLength(3);

			// P2-4 regression: switching to a different module whose request fails must NOT display the previous module's plan
			const app2Target = dom.host.cloneNode(false) as any;
			const app2 = mount(ClientPanel, {
				target: app2Target,
				props: {
					open: true,
					modules: [{ id: 'other/floor', name: 'Upper Floor' }],
					revision: harness.revision(),
					requestPlan: async () => {
						throw new Error('module fail');
					},
					onClose: () => {},
					initialPlan: g8Plan
				}
			});
			flushSync();
			expect(app2Target.querySelectorAll('path.poche')).toHaveLength(0);

			await unmount(app2);
			await unmount(app);
		} finally {
			dom.restore();
		}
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

		const CompiledPanel = await loadCompiledFloorPlanPanel('server');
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
