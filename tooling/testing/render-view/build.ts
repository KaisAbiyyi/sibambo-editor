/** bun tooling/testing/render-view/build.ts <outDir> [plain] — bundle the page and write the sample model. */
import { sampleHouse, swatches, PLAIN, TEXTURED } from './sample-house';
const out = process.argv[2]!;
const built = await Bun.build({ entrypoints: [`${import.meta.dir}/page.ts`], target: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } });
if (!built.success) throw new Error(built.logs.join('\n'));
await Bun.write(`${out}/page.js`, await built.outputs[0]!.text());
const paint = process.argv[3] === 'plain' ? PLAIN : TEXTURED;
await Bun.write(`${out}/swatches.json`, JSON.stringify((await swatches()).snapshot));
await Bun.write(`${out}/house.json`, JSON.stringify((await sampleHouse(paint)).snapshot));
process.exit(0);
