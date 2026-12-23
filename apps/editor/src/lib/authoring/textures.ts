/**
 * Built-in material textures (SIB-AI-ENABLE-001 C6). Data only: safe in the worker.
 *
 * A texture is a pattern at a real-world size. The material's own colour tints it, so one brick
 * pattern serves red, white and grey brick. Documents store the key, never pixels:
 * architecture materials keep it in their module, painted materials in the root metadata.
 */
import type { BomcGraph } from '@sibambo/bomc-document';
import type { ArchMetadata } from '../arch/metadata.js';

export type TextureKey = 'brick' | 'plaster' | 'concrete' | 'stone' | 'wood-plank' | 'wood' | 'roof-tile' | 'roof-metal' | 'ceramic' | 'terrazzo' | 'grass' | 'paving' | 'gravel';
export type TextureSize = readonly [number, number];
/** `size`: width and height in metres covered by one repeat. `rotation`: degrees counter-clockwise. */
export type MaterialTexture = { key: TextureKey; size?: TextureSize; rotation?: number };
export type PaintedTexture = MaterialTexture & { materialId: string };
export type TextureMetadata = { version: 1; items: PaintedTexture[] };

export const TEXTURE_LIBRARY: Readonly<Record<TextureKey, { label: string; size: TextureSize }>> = Object.freeze({
	brick: { label: 'Bata', size: [0.98, 0.64] },
	plaster: { label: 'Plester', size: [2, 2] },
	concrete: { label: 'Beton', size: [2.4, 2.4] },
	stone: { label: 'Batu alam', size: [1.6, 1.6] },
	'wood-plank': { label: 'Papan kayu', size: [2.4, 1.2] },
	wood: { label: 'Serat kayu', size: [0.6, 2.4] },
	'roof-tile': { label: 'Genteng', size: [1, 1.2] },
	'roof-metal': { label: 'Atap metal', size: [1, 1] },
	ceramic: { label: 'Keramik', size: [1.2, 1.2] },
	terrazzo: { label: 'Teraso', size: [1, 1] },
	grass: { label: 'Rumput', size: [2, 2] },
	paving: { label: 'Paving', size: [0.8, 0.8] },
	gravel: { label: 'Kerikil', size: [1, 1] }
} as const);
export const TEXTURE_KEYS = Object.freeze(Object.keys(TEXTURE_LIBRARY)) as readonly TextureKey[];
export const TEXTURE_SIZE_MIN = 0.05, TEXTURE_SIZE_MAX = 20;
export const MAX_PAINTED_TEXTURES = 512;

export function isMaterialTexture(value: unknown): value is MaterialTexture {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const texture = value as Record<string, unknown>;
	if (Object.keys(texture).some((key) => key !== 'key' && key !== 'size' && key !== 'rotation')) return false;
	if (typeof texture.key !== 'string' || !Object.hasOwn(TEXTURE_LIBRARY, texture.key)) return false;
	if (texture.size !== undefined && !(Array.isArray(texture.size) && texture.size.length === 2
		&& texture.size.every((side) => typeof side === 'number' && side >= TEXTURE_SIZE_MIN && side <= TEXTURE_SIZE_MAX))) return false;
	return texture.rotation === undefined || (typeof texture.rotation === 'number' && texture.rotation >= 0 && texture.rotation < 360);
}

export function sameTexture(a: MaterialTexture | null | undefined, b: MaterialTexture | null | undefined): boolean {
	if (!a || !b) return !a && !b;
	const sizeA = a.size ?? TEXTURE_LIBRARY[a.key].size, sizeB = b.size ?? TEXTURE_LIBRARY[b.key].size;
	return a.key === b.key && (a.rotation ?? 0) === (b.rotation ?? 0) && sizeA[0] === sizeB[0] && sizeA[1] === sizeB[1];
}

/** Throws with a reason. Items are sorted by material, unique, and point at materials that exist. */
export function validateTextureMetadata(value: unknown, graph: BomcGraph): asserts value is TextureMetadata {
	const metadata = value as TextureMetadata;
	if (typeof value !== 'object' || value === null || Object.keys(value).sort().join(',') !== 'items,version' || metadata.version !== 1
		|| !Array.isArray(metadata.items) || metadata.items.length === 0 || metadata.items.length > MAX_PAINTED_TEXTURES) throw new Error('Unsupported texture metadata.');
	const materials = new Set(graph.materials.map((material) => material.id));
	let previous = '';
	for (const item of metadata.items) {
		if (typeof item !== 'object' || item === null) throw new Error('Unsupported texture metadata.');
		const { materialId, ...texture } = item;
		if (typeof materialId !== 'string' || materialId <= previous || !materials.has(materialId) || !isMaterialTexture(texture)) throw new Error('Invalid material texture.');
		previous = materialId;
	}
}

export const archMaterialId = (documentId: string, materialId: string) => `${documentId}:material:op:arch-${materialId}`;

/** Texture of every textured material in the document, by document material ID. */
export function materialTextures(documentId: string, metadata: { arch?: ArchMetadata; textures?: TextureMetadata }): ReadonlyMap<string, MaterialTexture> {
	const result = new Map<string, MaterialTexture>();
	for (const entry of metadata.arch?.modules ?? []) for (const material of entry.module.materials) {
		if (material.texture) result.set(archMaterialId(documentId, material.materialId), material.texture);
	}
	for (const { materialId, ...texture } of metadata.textures?.items ?? []) result.set(materialId, texture);
	return result;
}
