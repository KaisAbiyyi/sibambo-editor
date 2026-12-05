import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { g3, opening } from '../unit/arch/fixtures/modules';

const test = base.extend<{}, { localDemo: boolean }>({
	localDemo: [false, { option: true, scope: 'worker' }]
});
const editor = fileURLToPath(new URL('../../../', import.meta.url));
const workspace = path.dirname(path.resolve(editor));
const builder = path.join(workspace, 'sibambo-bomc-builder');
const scratch = path.join(workspace, 'scratch', 'wp12');
const python = process.env.SIBAMBO_PYTHON ?? (process.platform === 'win32'
	? path.join(workspace, 'outputs', 'venvs', 'builder-v2', 'Scripts', 'python.exe')
	: 'python3');
const helper = path.join(editor, 'tooling', 'testing', 'agent-addon-relay.py');
const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short' }).format(new Date());
const screenshots = path.join(workspace, 'outputs', jakartaDate, 'mcp-addon-p1');
const session = randomUUID().replaceAll('-', '');
const room = g3();
const door = opening('door', 'shell', 1, 0.9, 2.1, 0, 'door');

function startHelper(args: string[]) {
	const child = spawn(python, ['-B', helper, ...args], { cwd: editor, windowsHide: true });
	let stdout = '';
	let stderr = '';
	child.stdout.setEncoding('utf8');
	child.stderr.setEncoding('utf8');
	child.stdout.on('data', (chunk) => { stdout += chunk; });
	child.stderr.on('data', (chunk) => { stderr += chunk; });
	child.stdin.on('error', () => { /* The close result includes an early child exit. */ });
	const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
		child.once('error', reject);
		child.once('close', (code, signal) => resolve({ code, signal }));
	});
	return { child, exited, stdout: () => stdout, stderr: () => stderr };
}

let demo: ReturnType<typeof startHelper> | undefined;
let context: BrowserContext | undefined;
let page: Page;
let work: string;
let savedBomc: string;
let closedScene: string;
let beforeSave: string;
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
		await mkdir(scratch, { recursive: true });
		work = await mkdtemp(path.join(scratch, 'local-demo-'));
		demo = startHelper(['serve', editor, work]);
		const running = demo;
		await Promise.race([
			new Promise<void>((resolve) => {
				running.child.stdout.on('data', () => {
					if (running.stdout().includes('WP12_READY')) resolve();
				});
			}),
			running.exited.then((result) => {
				throw new Error('Local demo exited before readiness: ' + JSON.stringify(result) + '\n'
					+ running.stderr() + '\nLauncher log: ' + path.join(work, 'launcher.log'));
			})
		]);
		context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
		page = await context.newPage();
	});

	test.afterAll(async ({}, testInfo) => {
		try {
			await context?.close();
		} finally {
			if (demo) {
				demo.child.stdin.end();
				const status = await demo.exited;
				const receipt = await readFile(path.join(work, 'cleanup.json'), 'utf8');
				await testInfo.attach('local-demo-process-cleanup', { body: receipt, contentType: 'application/json' });
				expect(JSON.parse(receipt)).toMatchObject({ orphans: 0, remaining: 0, discovery: 0, forced: false });
				expect(status, demo.stderr()).toEqual({ code: 0, signal: null });
			}
		}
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
			'measure', 'model_ops', 'query_region', 'read_guide', 'undo'
		]);
	});

	test('T-I2 G3 adds one revision and yields one module with 24 hard edges', async ({}, testInfo) => {
		await edit([
			{ op: 'create_module', moduleId: room.moduleId, transform: room.transform, materials: room.materials },
			...room.elements.map((element) => ({ op: 'add', moduleId: room.moduleId, element }))
		]);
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
		beforeSave = await textScene();
		await agent(page).getByRole('button', { name: 'Tutup panel Agent' }).click();
		const file = await menu(page, 'File');
		const downloaded = page.waitForEvent('download');
		await file.getByRole('button', { name: /^Save BOMC/ }).click();
		const download = await downloaded;
		expect(download.suggestedFilename()).toMatch(/\.bomc$/);
		savedBomc = path.join(work, download.suggestedFilename());
		await download.saveAs(savedBomc);
		expect((await stat(savedBomc)).size).toBeGreaterThan(0);
		await expect(footer(page)).toContainText('Saved BOMC');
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
});
