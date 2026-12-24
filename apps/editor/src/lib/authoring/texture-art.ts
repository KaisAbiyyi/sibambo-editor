/**
 * Pixels for the built-in textures: computed, deterministic, seamless, no downloads.
 *
 * RGB is the pattern; ALPHA says how much of the material's colour tints that pixel, so brick
 * takes the colour while its mortar stays grey. See `scene.ts` for the shader side.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import type { TextureKey } from './textures.js';

export const TEXTURE_PIXELS = 512;
/** [red, green, blue, tint], each 0–1. x runs right and y runs up; both wrap at 1. */
type Art = (x: number, y: number) => readonly [number, number, number, number];

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (from: number, to: number, v: number) => { const t = clamp((v - from) / (to - from)); return t * t * (3 - 2 * t); };
const wrap = (v: number, n: number) => ((v % n) + n) % n;
function hash(x: number, y: number, seed: number): number {
	let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise on an nx by ny lattice that repeats at the texture edge. */
function noise(x: number, y: number, nx: number, ny: number, seed: number): number {
	const fx = x * nx, fy = y * ny, ix = Math.floor(fx), iy = Math.floor(fy);
	const u = step(0, 1, fx - ix), v = step(0, 1, fy - iy);
	const at = (dx: number, dy: number) => hash(wrap(ix + dx, nx), wrap(iy + dy, ny), seed);
	return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
}
function layers(x: number, y: number, nx: number, ny: number, seed: number, count = 4): number {
	let sum = 0, weight = 0;
	for (let i = 0, a = 1; i < count; i += 1, a /= 2) { sum += a * noise(x, y, nx << i, ny << i, seed + i); weight += a; }
	return sum / weight;
}
/** Nearest and second-nearest of n by n scattered points, and the nearest one's random value. */
function cells(x: number, y: number, n: number, seed: number): { edge: number; id: number } {
	const fx = x * n, fy = y * n, ix = Math.floor(fx), iy = Math.floor(fy);
	let first = 9, second = 9, id = 0;
	for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
		const cx = wrap(ix + dx, n), cy = wrap(iy + dy, n);
		const distance = Math.hypot(ix + dx + 0.15 + 0.7 * hash(cx, cy, seed) - fx, iy + dy + 0.15 + 0.7 * hash(cx, cy, seed + 1) - fy);
		if (distance < first) { second = first; first = distance; id = hash(cx, cy, seed + 2); } else if (distance < second) second = distance;
	}
	return { edge: second - first, id };
}
/** Rectangular units in rows, each row shifted. `gap` is measured in fractions of the texture. */
function units(x: number, y: number, columns: number, rows: number, shift: number, gapX: number, gapY: number) {
	const row = Math.floor(y * rows), across = x * columns + (row % 2) * shift, column = Math.floor(across);
	const u = across - column, v = y * rows - row;
	const inside = Math.min(Math.min(u, 1 - u) / columns / gapX, Math.min(v, 1 - v) / rows / gapY);
	return { u, v, id: hash(wrap(column, columns), row, 91), row, column: wrap(column, columns), body: step(0.75, 1.35, inside) };
}
const grey = (value: number, tint = 1): readonly [number, number, number, number] => [clamp(value), clamp(value), clamp(value), tint];
function over(joint: readonly [number, number, number], value: number, body: number): readonly [number, number, number, number] {
	return [clamp(mix(joint[0], value, body)), clamp(mix(joint[1], value, body)), clamp(mix(joint[2], value, body)), body];
}

const ART: Record<TextureKey, Art> = {
	brick: (x, y) => {
		const b = units(x, y, 4, 8, 0.5, 0.0055, 0.0085);
		const grain = layers(x, y, 32, 32, 11, 3);
		return over([0.74, 0.72, 0.68], 0.8 + 0.2 * b.id - 0.16 * grain + 0.04, b.body);
	},
	plaster: (x, y) => grey(0.93 + 0.07 * layers(x, y, 6, 6, 21, 5) - 0.05 * noise(x, y, 128, 128, 27)),
	concrete: (x, y) => {
		const pore = noise(x, y, 90, 90, 36);
		return grey(0.8 + 0.2 * layers(x, y, 4, 4, 31, 5) - (pore > 0.93 ? 0.16 : 0) - 0.04 * noise(x, y, 200, 200, 38));
	},
	stone: (x, y) => {
		const c = cells(x + 0.015 * (noise(x, y, 12, 12, 48) - 0.5), y + 0.015 * (noise(x, y, 12, 12, 49) - 0.5), 6, 41);
		return over([0.5, 0.49, 0.47], 0.68 + 0.27 * c.id + 0.18 * (layers(x, y, 14, 14, 44, 4) - 0.5), step(0.03, 0.1, c.edge));
	},
	'wood-plank': (x, y) => {
		const rows = 8, row = Math.floor(y * rows), v = y * rows - row;
		const along = wrap(x + hash(row, 3, 51), 1), joint = Math.min(along, 1 - along);
		const tone = hash(row, 7, 52);
		const fibre = layers(wrap(x + tone, 1), y, 4, 128, 53, 3);
		const value = 0.72 + 0.2 * tone + 0.26 * (fibre - 0.5);
		const body = Math.min(step(0.008, 0.03, Math.min(v, 1 - v)), step(0.0006, 0.0018, joint));
		return grey(mix(0.34, value, body));
	},
	wood: (x, y) => {
		const bend = 0.09 * (noise(x, y, 3, 2, 61) - 0.5);
		const ring = 0.5 + 0.5 * Math.sin(2 * Math.PI * (9 * x + 14 * bend));
		return grey(0.8 + 0.1 * ring + 0.24 * (layers(x, y, 64, 4, 64, 3) - 0.5));
	},
	'roof-tile': (x, y) => {
		const rows = 4, columns = 4, row = Math.floor(y * rows), v = y * rows - row;
		const across = x * columns, column = Math.floor(across), u = across - column;
		const curve = Math.sin(Math.PI * u); // rounded pan: dark at the sides, light on the crest
		const lip = step(0, 0.1, v); // shadow under the tile above lies at the top of the next row
		const shade = 0.52 + 0.4 * Math.pow(curve, 0.7);
		return grey((shade + 0.1 * (hash(column, row, 71) - 0.5) + 0.05 * (noise(x, y, 60, 60, 72) - 0.5)) * mix(0.45, 1, lip) * mix(1, 0.86, step(0.75, 1, v)));
	},
	'roof-metal': (x, y) => {
		const u = x * 5 - Math.floor(x * 5);
		const rib = step(0.36, 0.42, u) * (1 - step(0.58, 0.64, u));
		const edge = step(0.36, 0.39, u) * (1 - step(0.39, 0.42, u)) - step(0.58, 0.61, u) * (1 - step(0.61, 0.64, u));
		return grey(0.82 + 0.1 * rib + 0.2 * edge + 0.03 * (noise(x, y, 8, 3, 81) - 0.5));
	},
	ceramic: (x, y) => {
		const t = units(x, y, 2, 2, 0, 0.0028, 0.0028);
		return over([0.62, 0.62, 0.6], 0.93 + 0.05 * t.id + 0.05 * (layers(x, y, 5, 5, 92, 4) - 0.5), t.body);
	},
	terrazzo: (x, y) => {
		const c = cells(x, y, 26, 101);
		const chip = step(0.16, 0.26, c.edge) * (c.id > 0.35 ? 1 : 0);
		const tone = c.id > 0.8 ? 0.45 : c.id > 0.6 ? 0.68 : 1;
		return [clamp(mix(0.92, tone, chip)), clamp(mix(0.92, tone * 0.97, chip)), clamp(mix(0.92, tone * 0.92, chip)), mix(1, 0.45, chip)];
	},
	grass: (x, y) => {
		const blades = noise(x, y, 170, 90, 111), patches = layers(x, y, 5, 5, 113, 4);
		return grey(0.5 + 0.34 * blades + 0.3 * patches);
	},
	paving: (x, y) => {
		const p = units(x, y, 4, 8, 0.5, 0.006, 0.006);
		return over([0.4, 0.39, 0.37], 0.78 + 0.18 * p.id + 0.14 * (noise(x, y, 120, 120, 121) - 0.5), p.body);
	},
	gravel: (x, y) => {
		const c = cells(x, y, 34, 131);
		return grey(mix(0.34, 0.62 + 0.38 * c.id, step(0.02, 0.3, c.edge)));
	}
};

export function texturePixels(key: TextureKey, size = TEXTURE_PIXELS): Uint8Array {
	const art = ART[key], data = new Uint8Array(size * size * 4);
	for (let row = 0; row < size; row += 1) for (let column = 0; column < size; column += 1) {
		const pixel = art((column + 0.5) / size, (row + 0.5) / size), offset = (row * size + column) * 4;
		for (let channel = 0; channel < 4; channel += 1) data[offset + channel] = Math.round(pixel[channel]! * 255);
	}
	return data;
}

const shared = new Map<TextureKey, DataTexture>();
/** One texture object per key for the life of the page. Projections use it but never dispose it. */
export function textureFor(key: TextureKey): DataTexture {
	let texture = shared.get(key);
	if (!texture) {
		texture = new DataTexture(texturePixels(key), TEXTURE_PIXELS, TEXTURE_PIXELS, RGBAFormat);
		texture.name = `sibambo-${key}`;
		texture.wrapS = texture.wrapT = RepeatWrapping;
		texture.magFilter = LinearFilter;
		texture.minFilter = LinearMipmapLinearFilter;
		texture.generateMipmaps = true;
		texture.anisotropy = 8;
		texture.colorSpace = SRGBColorSpace;
		texture.needsUpdate = true;
		shared.set(key, texture);
	}
	return texture;
}
