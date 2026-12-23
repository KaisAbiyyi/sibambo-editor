/** node tooling/testing/render-view/shoot.mjs <outDir> — draw the sample in real Chromium and save each picture.
 * RENDER_BROWSER may name another Chromium executable. */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../apps/editor/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const out = process.argv[2];
const snapshot = JSON.parse(readFileSync(`${out}/house.json`, 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.RENDER_BROWSER || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) console.log('console', message.text().slice(0, 300)); });
page.on('pageerror', (error) => console.log('pageerror', error.message));
await page.setContent('<!doctype html><title>render</title>');
await page.addScriptTag({ path: `${out}/page.js` });
const shots = {
	iso: {}, front: { view: 'front' }, back: { view: 'back' }, left: { view: 'left' }, right: { view: 'right' }, top: { view: 'top' },
	'iso-cut': { cutHeight: 1.5 }, 'eye-inside': { view: 'eye', position: [4.4, 6.4, 1.6], target: [1, 0, 1.3] },
	section: { view: 'front', focus: { min: [0, 3.5, 0], max: [9, 7, 5.3] } }, 'no-edges': { edges: false, width: 640, height: 480 },
	'bad-args': { view: 'eye' }
};
for (const [name, args] of Object.entries(shots)) {
	const { image, ...rest } = await page.evaluate(([a, s]) => globalThis.renderView(a, s), [args, snapshot]);
	if (image) writeFileSync(`${out}/${name}.jpg`, Buffer.from(image, 'base64'));
	console.log(name, JSON.stringify(rest));
}
const boards = JSON.parse(readFileSync(`${out}/swatches.json`, 'utf8'));
const { image } = await page.evaluate(([a, s]) => globalThis.renderView(a, s), [{ view: 'front', width: 1280, height: 780 }, boards]);
writeFileSync(`${out}/swatches.jpg`, Buffer.from(image, 'base64'));
await browser.close();
