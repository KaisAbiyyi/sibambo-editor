/**
 * SIB-EDITOR-DETAIL-001 WP2 (C5) — EV1: arch size ceiling & label-only codec probe.
 * Skipped in default `bun test`; runs only when `SIB_EDITOR_DETAIL_EVIDENCE=1` and `SIB_EVIDENCE_OUT` is set.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BomcGraph } from '@sibambo/bomc-document';
import { BomcDocument } from '@sibambo/bomc-document/document';
import { readWebBomc } from '@sibambo/bomc-document/reader';
import { BomcWriter } from '@sibambo/bomc-document/writer';
import { bakeModule } from '../../src/lib/arch/bake.js';
import { evaluateModule } from '../../src/lib/arch/evaluate.js';
import { createKernel, type Kernel } from '../../src/lib/arch/kernel.js';
import { canonicalJson, utf8Bytes, type ArchElement, type ArchModule } from '../../src/lib/arch/schema.js';
import { validateAuthoringDocument } from '../../src/lib/authoring/model.js';
import { newDocument } from '../arch/fixtures/agent-harness.js';
import { g8, moduleOf, opening, wall } from '../arch/fixtures/modules.js';

const RUN = process.env.SIB_EDITOR_DETAIL_EVIDENCE === '1';
const OUT = process.env.SIB_EVIDENCE_OUT;
if (RUN && (!OUT || !OUT.trim())) {
	throw new Error('SIB_EVIDENCE_OUT required');
}

type Ev1Row = {
	probe: 'managed-arch' | 'label-codec';
	modules: number;
	targetKiB?: number;
	targetMiB?: number;
	moduleCanonicalBytes?: number;
	elementsPerModule?: number;
	openingsPerModule?: number;
	materialsPerModule?: number;
	status: 'ok' | 'rejected';
	failedAtModule?: number;
	error?: string;
	archBytes: number;
	labelBytes: number;
	validateMs: number | null;
	writeMs: number | null;
	reopenMs: number | null;
	fileBytes: number | null;
	equal: boolean;
};

function gitHead(): string {
	return spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
}

function roundMs(ms: number): number {
	return Math.round(ms * 1000) / 1000;
}

function applyEdits(graph: BomcGraph, edits: readonly any[]): BomcGraph {
	const doc = BomcDocument.fromGraph(graph);
	try {
		doc.transact(edits);
		return structuredClone(doc.snapshot().graph);
	} finally {
		doc.dispose();
	}
}

/**
 * Build a G8-derived module plus N extra `opening` elements on a longer wall (up to the v2 schema
 * 128-element cap, then shared declared `materials` up to 128 to reach 60 KiB within v2 schema).
 */
function buildSizedModule(targetBytes: number): {
	template: ArchModule;
	canonicalBytes: number;
	extraOpenings: number;
	materialsCount: number;
} {
	const hostId = ('ev1-long-wall-host-' + 'x'.repeat(64)).slice(0, 64);
	const matRef = ('ev1-shared-opening-material-' + 'm'.repeat(64)).slice(0, 64);
	const materials: ArchModule['materials'] = [{ materialId: matRef, rgba: [180, 180, 180, 255], opacity: 1 }];
	const elements: ArchElement[] = [
		...g8().elements,
		wall(hostId, [[0, 10], [250, 10]], { side: 'right', thickness: 0.15, height: 2.7 })
	];
	let extraOpenings = 0;
	const makeMod = (): ArchModule => ({
		...moduleOf(elements, 'ev1/m000'),
		materials: [...materials]
	});

	let mod = makeMod();
	while (utf8Bytes(canonicalJson(mod)) < targetBytes && elements.length < 128) {
		const along = Math.round((0.5 + extraOpenings * 1.5) * 1000) / 1000;
		const id = (`ev1-opening-${String(extraOpenings).padStart(4, '0')}-` + 'o'.repeat(64)).slice(0, 64);
		elements.push(
			opening(id, hostId, along, 0.6, 1.0, 0.9, 'void', {
				swing: { hinge: 'start', side: 'left' },
				materialId: matRef
			})
		);
		extraOpenings += 1;
		mod = makeMod();
	}

	let matIdx = 0;
	while (utf8Bytes(canonicalJson(mod)) < targetBytes && materials.length < 128) {
		const id = (`ev1-pad-material-${String(matIdx).padStart(4, '0')}-` + 'p'.repeat(64)).slice(0, 64);
		materials.push({ materialId: id, rgba: [120, 130, 140, 255], opacity: 1 });
		matIdx += 1;
		mod = makeMod();
	}

	return {
		template: mod,
		canonicalBytes: utf8Bytes(canonicalJson(mod)),
		extraOpenings,
		materialsCount: materials.length
	};
}

let kernel: Kernel;
beforeAll(async () => {
	if (!RUN) return;
	kernel = createKernel();
	await kernel.init();
});

describe('WP2 EV1 — arch size ceiling and label-only codec probe', () => {
	test.skipIf(!RUN)('measures managed arch size matrix and 0.5–4 MiB label-only codec round-trips', async () => {
		const outDir = OUT!.trim();
		mkdirSync(outDir, { recursive: true });
		const rows: Ev1Row[] = [];

		// Part A: managed-arch matrix (1, 8, 32, 64 modules × 16, 32, 60 KiB)
		const targetKiBs = [16, 32, 60];
		const moduleCounts = [1, 8, 32, 64];

		for (const targetKiB of targetKiBs) {
			const built = buildSizedModule(targetKiB * 1024);
			expect(built.canonicalBytes).toBeGreaterThanOrEqual(targetKiB * 1024);
			expect(built.canonicalBytes).toBeLessThanOrEqual(64 * 1024);
			const evaluated = evaluateModule(built.template, kernel, { cache: false });

			// Grow one document cumulatively across moduleCounts [1, 8, 32, 64] so each module is baked once.
			const harness = await newDocument();
			let graph = harness.graph();
			let bakedCount = 0;
			let lastArchBytes = 0;
			let lastLabelBytes = 0;
			let failedAt: number | undefined;
			let errorMessage: string | undefined;

			for (const count of moduleCounts) {
				while (bakedCount < count && failedAt === undefined) {
					const m = bakedCount;
					const mod: ArchModule = {
						...built.template,
						moduleId: `ev1/m${String(m).padStart(3, '0')}`,
						transform: [1, 0, 0, m * 310, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
					};
					try {
						const res = bakeModule(graph, mod, evaluated, m + 1, 1);
						graph = applyEdits(graph, res.forward);
						const rootLabelStr = graph.instances.find((i) => i.id === graph.rootInstanceId)!.label!;
						const parsed = JSON.parse(rootLabelStr);
						lastArchBytes = utf8Bytes(JSON.stringify(parsed.arch));
						lastLabelBytes = utf8Bytes(rootLabelStr);
						bakedCount += 1;
					} catch (err) {
						failedAt = m + 1;
						errorMessage = err instanceof Error ? err.message : String(err);
						break;
					}
				}

				if (failedAt !== undefined) {
					rows.push({
						probe: 'managed-arch',
						modules: count,
						targetKiB,
						moduleCanonicalBytes: built.canonicalBytes,
						elementsPerModule: built.template.elements.length,
						openingsPerModule: built.extraOpenings + 2,
						materialsPerModule: built.materialsCount,
						status: 'rejected',
						failedAtModule: failedAt,
						error: errorMessage,
						archBytes: lastArchBytes,
						labelBytes: lastLabelBytes,
						validateMs: null,
						writeMs: null,
						reopenMs: null,
						fileBytes: null,
						equal: false
					});
					continue;
				}

				const tVal0 = performance.now();
				const validation = validateAuthoringDocument(graph);
				const validateMs = performance.now() - tVal0;
				expect(validation.editable).toBe(true);

				const origLabel = graph.instances.find((i) => i.id === graph.rootInstanceId)!.label!;
				const origArchJson = JSON.stringify(JSON.parse(origLabel).arch);

				const doc = BomcDocument.fromGraph(graph);
				let bytes: Uint8Array;
				let writeMs: number;
				try {
					const tW0 = performance.now();
					bytes = new Uint8Array((await new BomcWriter(doc).write()).bytes);
					writeMs = performance.now() - tW0;
				} finally {
					doc.dispose();
				}

				const tR0 = performance.now();
				const reopenedDoc = await readWebBomc(bytes);
				const reopenMs = performance.now() - tR0;
				let equal = false;
				try {
					const reopenedGraph = reopenedDoc.snapshot().graph;
					const reopenedLabel = reopenedGraph.instances.find((i) => i.id === reopenedGraph.rootInstanceId)!.label!;
					const reopenedArchJson = JSON.stringify(JSON.parse(reopenedLabel).arch);
					equal = reopenedArchJson === origArchJson;
				} finally {
					reopenedDoc.dispose();
				}
				expect(equal).toBe(true);

				rows.push({
					probe: 'managed-arch',
					modules: count,
					targetKiB,
					moduleCanonicalBytes: built.canonicalBytes,
					elementsPerModule: built.template.elements.length,
					openingsPerModule: built.extraOpenings + 2,
					materialsPerModule: built.materialsCount,
					status: 'ok',
					archBytes: lastArchBytes,
					labelBytes: lastLabelBytes,
					validateMs: roundMs(validateMs),
					writeMs: roundMs(writeMs),
					reopenMs: roundMs(reopenMs),
					fileBytes: bytes.byteLength,
					equal
				});
			}
		}

		// Part B: label-only codec probe (0.5, 1, 2, 4 MiB) directly via BomcWriter / readWebBomc
		const g8Harness = await newDocument();
		await g8Harness.addModule(g8());
		const g8Graph = g8Harness.graph();
		const g8RootLabel = g8Graph.instances.find((i) => i.id === g8Graph.rootInstanceId)!.label!;
		const g8Meta = JSON.parse(g8RootLabel);
		const g8ArchBytes = utf8Bytes(JSON.stringify(g8Meta.arch));

		for (const targetMiB of [0.5, 1, 2, 4]) {
			const targetBytes = Math.round(targetMiB * 1024 * 1024);
			const baseObj = { ...g8Meta, pad: '' };
			const baseBytes = utf8Bytes(JSON.stringify(baseObj));
			const padLen = Math.max(0, targetBytes - baseBytes);
			const paddedLabel = JSON.stringify({ ...g8Meta, pad: 'a'.repeat(padLen) });
			const labelBytes = utf8Bytes(paddedLabel);
			expect(labelBytes).toBe(targetBytes);

			const paddedGraph = structuredClone(g8Graph) as any;
			paddedGraph.instances.find((i: any) => i.id === paddedGraph.rootInstanceId).label = paddedLabel;

			const doc = BomcDocument.fromGraph(paddedGraph);
			let bytes: Uint8Array;
			let writeMs: number;
			try {
				const tW0 = performance.now();
				bytes = new Uint8Array((await new BomcWriter(doc).write()).bytes);
				writeMs = performance.now() - tW0;
			} finally {
				doc.dispose();
			}

			const tR0 = performance.now();
			const reopenedDoc = await readWebBomc(bytes);
			const reopenMs = performance.now() - tR0;
			let equal = false;
			try {
				const reopenedGraph = reopenedDoc.snapshot().graph;
				const reopenedLabel = reopenedGraph.instances.find((i) => i.id === reopenedGraph.rootInstanceId)!.label!;
				equal = reopenedLabel === paddedLabel;
			} finally {
				reopenedDoc.dispose();
			}
			expect(equal).toBe(true);

			rows.push({
				probe: 'label-codec',
				modules: 1,
				targetMiB,
				status: 'ok',
				archBytes: g8ArchBytes,
				labelBytes,
				validateMs: null,
				writeMs: roundMs(writeMs),
				reopenMs: roundMs(reopenMs),
				fileBytes: bytes.byteLength,
				equal
			});
		}

		const receipt = {
			probe: 'EV1',
			gitHead: gitHead(),
			bunVersion: Bun.version,
			generatedAt: new Date().toISOString(),
			rows
		};
		writeFileSync(join(outDir, 'ev1.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8');
	}, 300_000);
});
