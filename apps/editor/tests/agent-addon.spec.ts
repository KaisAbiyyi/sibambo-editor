import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BomcDocument } from '@sibambo/bomc-document/document';
import { readWebBomc } from '@sibambo/bomc-document/reader';
import { BomcWriter } from '@sibambo/bomc-document/writer';
import { readManaged } from '../src/lib/arch/managed';
import { g1, g3, g4, g8, opening } from '../unit/arch/fixtures/modules';
import { startHelper, workspace } from './agent-addon.setup';

const test = base.extend<{}, { localDemo: boolean }>({
	localDemo: [false, { option: true, scope: 'worker' }]
});
const builder = path.join(workspace, 'sibambo-bomc-builder');
const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short' }).format(new Date());
const screenshots = path.join(workspace, 'outputs', jakartaDate, 'mcp-addon-p1');
const session = randomUUID().replaceAll('-', '');
const room = g3();
const door = opening('door', 'shell', 1, 0.9, 2.1, 0, 'door');

let context: BrowserContext | undefined;
let page: Page;
let work: string;
let savedBomc: string;
let closedScene: string;
let g10Pins: Record<'G1' | 'G4' | 'G8', string>;
let revision = 0;

async function relay<T>(tool: string, args: object = {}): Promise<T> {
	const request = startHelper(['call', builder, path.join(work, 'run')]);
	request.child.stdin.end(JSON.stringify({ tool, args, session }));
	await expectHelperExit(request);
	const reply = JSON.parse(request.stdout());
	expect(reply.ok, JSON.stringify(reply.error)).toBe(true);
	return reply.result as T;
}

async function expectHelperExit(command: ReturnType<typeof startHelper>) {
	const result = await command.exited;
	expect(result, command.stderr()).toEqual({ code: 0, signal: null });
}

const agent = (tab: Page) => tab.getByRole('dialog', { name: 'Agent', exact: true });
const writable = (tab: Page) => tab.locator('.mode-badge');
const footer = (tab: Page) => tab.locator('.footer-status');

async function menu(tab: Page, name: string) {
	const details = tab.locator('.editor-menubar details.menu-root').filter({
		has: tab.locator('summary').filter({ hasText: new RegExp('^' + name + '$') })
	});
	if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) await details.locator('summary').click();
	return details;
}

async function openAgent(tab: Page) {
	await (await menu(tab, 'Extensions')).getByRole('button', { name: 'Agent…', exact: true }).click();
}

async function connect(tab: Page) {
	await agent(tab).getByRole('button', { name: 'Hubungkan agent', exact: true }).click();
	await expect(agent(tab)).toHaveAttribute('data-agent-status', 'connected');
	await expect(agent(tab).getByRole('status')).toContainText('Relay: connected');
}

async function openBomc(tab: Page, file: string) {
	const fileMenu = await menu(tab, 'File');
	const chooser = tab.waitForEvent('filechooser');
	await fileMenu.getByRole('button', { name: /^Open Model/ }).click();
	await (await chooser).setFiles(file);
	await expect(footer(tab)).toContainText('This file is inside the supported Editor planar-face topology subset.');
	await expect(writable(tab)).toHaveText('Writable BOMC');
}

async function saveBomc(tab: Page, file: string) {
	const menuFile = await menu(tab, 'File');
	const downloaded = tab.waitForEvent('download');
	await menuFile.getByRole('button', { name: /^Save BOMC/ }).click();
	const download = await downloaded;
	expect(download.suggestedFilename()).toMatch(/\.bomc$/);
	await download.saveAs(file);
	expect((await stat(file)).size).toBeGreaterThan(0);
	await expect(footer(tab)).toContainText('Saved BOMC');
}

function createModuleChanges(module: ReturnType<typeof g3>) {
	return [
		{ op: 'create_module', moduleId: module.moduleId, transform: module.transform, materials: module.materials },
		...module.elements.map((element) => ({ op: 'add', moduleId: module.moduleId, element }))
	];
}

async function edit(changes: object[]) {
	await relay('edit_model', { changes, baseRevision: revision });
	revision += 1;
	await expect(agent(page)).toHaveAttribute('data-authoring-revision', String(revision));
}

async function textScene() {
	return (await relay<{ text: string }>('describe_scene')).text;
}

function withoutDocumentRevision(text: string) {
	return text.replace(/^(Sibambo · document .+? · revision )\d+( · mode )/, '$1<revision>$2');
}

async function expectOneModule(openings: number) {
	const scene = await relay<{
		modules: { count: number; items: { moduleId: string; hardEdges: number }[] };
		freeform: { groups: number; components: number };
	}>('describe_scene', { format: 'json' });
	expect(scene.modules.count).toBe(1);
	expect(scene.modules.items).toEqual([
		expect.objectContaining({ moduleId: room.moduleId, state: 'ok', occurrences: 1, openings })
	]);
	expect(scene.freeform).toMatchObject({ groups: 0, components: 0 });
	return scene.modules.items[0]!.hardEdges;
}

test.describe('WP12 production local demo through the scripted Builder relay', () => {
	test.describe.configure({ mode: 'serial' });
	test.skip(({ localDemo }) => !localDemo, 'Use playwright.agent-addon.config.ts to start the cross-repo local demo.');

	test.beforeAll(async ({ browser, baseURL }) => {
		const run = process.env.WP12_E2E_WORK;
		if (!run) throw new Error('The WP12 local-demo setup did not provide a run directory.');
		work = run;
		const pins = new URL('../unit/arch/golden/g10-cp5-bake-hashes.json', import.meta.url);
		g10Pins = JSON.parse(await readFile(pins, 'utf8')).hashes;
		context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
		page = await context.newPage();
	});

	test.afterAll(async () => {
		await context?.close();
	});

	test('T-I1 one-click sign-in, new authoring document and connected relay', async () => {
		await page.goto('/?renderer=webgl2');
		await openAgent(page);
		await agent(page).getByRole('link', { name: 'Masuk (demo lokal)', exact: true }).click();
		await page.getByRole('button', { name: 'New BOMC', exact: true }).click();
		await expect(writable(page)).toHaveText('Writable BOMC');
		await openAgent(page);
		await connect(page);
		await expect(agent(page)).toHaveAttribute('data-authoring-revision', /^\d+$/);
		revision = Number(await agent(page).getAttribute('data-authoring-revision'));
		const stdio = startHelper(['stdio', builder, path.join(work, 'run')]);
		stdio.child.stdin.end();
		await expectHelperExit(stdio);
		expect(JSON.parse(stdio.stdout())).toEqual([
			'check_model', 'describe_element', 'describe_scene', 'edit_model', 'get_floor_plan',
			'measure', 'model_ops', 'query_region', 'read_brief', 'read_guide', 'render_view', 'undo'
		]);
	});

	test('T-I2 G3 adds one revision and yields one module with 24 hard edges', async ({}, testInfo) => {
		await edit(createModuleChanges(room));
		expect(await expectOneModule(0)).toBe(24);
		closedScene = await textScene();
		expect(closedScene).toMatch(/^Arch modules 1:$/m);
		expect(closedScene).toMatch(/openings 0  spaces 1  faces 10  hard-edges 24(?: |$)/);
		await testInfo.attach('g3-scene', { body: closedScene, contentType: 'text/plain' });
		await agent(page).getByRole('button', { name: 'Tutup panel Agent' }).click();
		await page.getByRole('navigation', { name: 'Camera and selection tools' })
			.getByRole('button', { name: 'Zoom Extents', exact: true }).click();
		await expect(footer(page)).toContainText('Zoom Extents · camera framed to canonical document bounds.');
		await page.locator('.viewport canvas').screenshot({ path: path.join(screenshots, 'g3-room-edges.png'), animations: 'disabled' });
		await openAgent(page);
	});

	test('T-I3 adding a door adds one revision and keeps one managed group', async ({}, testInfo) => {
		await edit([{ op: 'add', moduleId: room.moduleId, element: door }]);
		const edges = await expectOneModule(1);
		expect(edges).toBeGreaterThan(24);
		await testInfo.attach('g3-door', { body: JSON.stringify({ revision, edges }), contentType: 'application/json' });
	});

	test('T-I3b render_view returns a picture of the open document and changes nothing', async ({}, testInfo) => {
		const before = await textScene();
		for (const args of [{ view: 'iso' }, { view: 'top', cutHeight: 1.2, width: 640, height: 480 }]) {
			const reply = await relay<{ revision: number; width: number; height: number; mimeType: string; bytes: number; image: string }>('render_view', args);
			const picture = Buffer.from(reply.image, 'base64');
			expect(reply).toMatchObject({ mimeType: 'image/jpeg', bytes: picture.length, width: args.width ?? 1024, height: args.height ?? 768 });
			expect(picture.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
			// A blank picture of this size compresses to far less.
			expect(picture.length).toBeGreaterThan(6_000);
			await testInfo.attach('render-view-' + args.view, { body: picture, contentType: 'image/jpeg' });
			await writeFile(path.join(work, 'render-view-' + args.view + '.jpg'), picture);
		}
		expect(await textScene()).toBe(before);
		await expect(agent(page)).toHaveAttribute('data-authoring-revision', String(revision));
	});

	test('T-I4 owner Ctrl+Z removes the door from the same document', async () => {
		await page.keyboard.press('Control+z');
		revision += 1;
		await expect(agent(page)).toHaveAttribute('data-authoring-revision', String(revision));
		expect(await expectOneModule(0)).toBe(24);
		expect(withoutDocumentRevision(await textScene())).toBe(withoutDocumentRevision(closedScene));
	});

	test('T-I5 Denah displays wall fill, 12.00 m² and a measured door swing', async () => {
		// Put the door back after the owner undo so this assertion sees an actual opening.
		await edit([{ op: 'add', moduleId: room.moduleId, element: door }]);
		await agent(page).getByRole('button', { name: 'Denah', exact: true }).click();
		const plan = page.getByRole('dialog', { name: 'Denah 2D', exact: true });
		const svg = plan.getByRole('img', { name: 'Denah ' + room.moduleId, exact: true });
		const poche = svg.locator('path.poche[data-element-id="shell"]');
		await expect(poche).toHaveCount(1);
		await expect(poche).toHaveAttribute('d', /^M.+Z$/);
		await expect(svg.locator('text.space-label[data-element-id="sp"] tspan')).toHaveText(['Room', '12.00 m²']);
		const arc = svg.locator('path.door-swing');
		await expect(arc).toHaveCount(1);
		await expect(arc).toHaveAttribute('data-ref', room.moduleId + ':door');
		await expect(arc).toHaveAttribute('d', 'M1.863 0 A0.825 0.825 0 0 1 1.038 0.825');
		await plan.screenshot({ path: path.join(screenshots, 'g3-denah.png'), animations: 'disabled' });
		await plan.getByRole('button', { name: 'Tutup denah' }).click();
		await openAgent(page);
	});

	test('T-I6 downloaded BOMC reopens as authoring with identical scene description', async ({}, testInfo) => {
		const beforeSave = await textScene();
		await agent(page).getByRole('button', { name: 'Tutup panel Agent' }).click();
		savedBomc = path.join(work, 'saved-room.bomc');
		await saveBomc(page, savedBomc);
		await openBomc(page, savedBomc);
		await openAgent(page);
		await expect(agent(page)).toHaveAttribute('data-authoring-revision', /^\d+$/);
		const reopened = await textScene();
		expect(withoutDocumentRevision(reopened)).toBe(withoutDocumentRevision(beforeSave));
		await testInfo.attach('reopened-scene', { body: reopened, contentType: 'text/plain' });
	});

	test('T-I7 a second tab supersedes the first, then reload reconnects one managed group', async () => {
		const second = await page.context().newPage();
		try {
			await second.goto('/?renderer=webgl2');
			await openBomc(second, savedBomc);
			await openAgent(second);
			await connect(second);
			await expect(agent(page)).toHaveAttribute('data-agent-status', 'superseded');
			await expect(agent(page).getByRole('status')).toContainText('Relay: superseded');
			await expectOneModule(1);
			await page.reload();
			await openBomc(page, savedBomc);
			await openAgent(page);
			await connect(page);
			await expect(agent(second)).toHaveAttribute('data-agent-status', 'superseded');
			await expectOneModule(1);
		} finally {
			await second.close();
		}
	});

	test('SE-05 offline -> online auto-reconnects agent add-on without manual re-link', async () => {
		await expect(agent(page)).toHaveAttribute('data-agent-status', 'connected');
		await context!.setOffline(true);
		await expect(agent(page)).toHaveAttribute('data-agent-status', 'reconnecting');
		await context!.setOffline(false);
		await expect(agent(page)).toHaveAttribute('data-agent-status', 'connected');
		await expect(agent(page).getByRole('status')).toContainText('Relay: connected');
		expect(await textScene()).toContain(room.moduleId);
	});

	for (const [name, make] of [['G1', g1], ['G4', g4], ['G8', g8]] as const) {
		for (const sample of [1, 2]) {
			test('G10 Chromium ' + name + ' fresh kernel ' + sample + ' matches the CP5 pin', async ({}, testInfo) => {
				// Match the document ID in verify-g10-cp5.ts because canonical face and material IDs participate in the digest.
				const documentId = '4a2e1c9b-7d3f-4a8e-9b2c-1d4e5f6a7b8c';
				const stem = name + '-' + sample;
				const seedPath = path.join(work, stem + '-seed.bomc');
				const savedPath = path.join(work, stem + '.bomc');
				const seed = BomcDocument.create({ documentId, name });
				const writer = new BomcWriter(seed);
				try {
					await writeFile(seedPath, new Uint8Array((await writer.write()).bytes));
				} finally {
					writer.dispose();
					seed.dispose();
				}
				const tab = await page.context().newPage();
				try {
					await tab.goto('/?renderer=webgl2');
					await openBomc(tab, seedPath);
					await openAgent(tab);
					await connect(tab);
					await expect(agent(tab)).toHaveAttribute('data-authoring-revision', '0');
					const module = make();
					await relay('edit_model', { changes: createModuleChanges(module), baseRevision: 0 });
					await expect(agent(tab)).toHaveAttribute('data-authoring-revision', '1');
					await agent(tab).getByRole('button', { name: 'Tutup panel Agent' }).click();
					await saveBomc(tab, savedPath);
					const saved = await readWebBomc(new Uint8Array(await readFile(savedPath)));
					try {
						const graph = saved.snapshot().graph;
						expect(graph.documentId).toBe(documentId);
						const records = readManaged(graph);
						expect([...records.keys()]).toEqual([module.moduleId]);
						const record = records.get(module.moduleId);
						const digest = record?.entry.bakedMeshSha256;
						expect(record?.state).toBe('ok');
						expect(digest, name + ' Chromium sample ' + sample).toBe(g10Pins[name]);
						await testInfo.attach('chromium-cp5-digest', { body: JSON.stringify({ name, sample, digest }), contentType: 'application/json' });
					} finally {
						saved.dispose();
					}
				} finally {
					await tab.close();
				}
			});
		}
	}
});
