/**
 * SIB-EDITOR-DETAIL-001 WP2 (C5) — EV2: consumer tolerance fixture generation & web-reader check.
 * Writes `ev2-v2.bomc` and `ev2-v3shape.bomc` to `SIB_EVIDENCE_OUT`; verifies `readWebBomc` opens both
 * and `modelMetadata` rejects the v3-shaped arch value fail-closed.
 * Skipped in default `bun test`; runs only when `SIB_EDITOR_DETAIL_EVIDENCE=1` and `SIB_EVIDENCE_OUT` is set.
 */
import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BomcDocument } from '@sibambo/bomc-document/document';
import { readWebBomc } from '@sibambo/bomc-document/reader';
import { BomcWriter } from '@sibambo/bomc-document/writer';
import { modelMetadata, validateAuthoringDocument } from '../../src/lib/authoring/model.js';
import { newDocument } from '../arch/fixtures/agent-harness.js';
import { g8 } from '../arch/fixtures/modules.js';

const RUN = process.env.SIB_EDITOR_DETAIL_EVIDENCE === '1';
const OUT = process.env.SIB_EVIDENCE_OUT;
if (RUN && (!OUT || !OUT.trim())) {
	throw new Error('SIB_EVIDENCE_OUT required');
}

function gitHead(): string {
	return spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
}

describe('WP2 EV2 — consumer tolerance fixtures (v2 vs v3-shape root label)', () => {
	test.skipIf(!RUN)('writes ev2-v2.bomc and ev2-v3shape.bomc and verifies web reader vs modelMetadata', async () => {
		const outDir = OUT!.trim();
		mkdirSync(outDir, { recursive: true });

		const harness = await newDocument();
		await harness.addModule(g8());
		const v2Graph = harness.graph();

		// 1. Write ev2-v2.bomc (G8 document as saved today)
		const v2Doc = BomcDocument.fromGraph(v2Graph);
		let v2Bytes: Uint8Array;
		try {
			v2Bytes = new Uint8Array((await new BomcWriter(v2Doc).write()).bytes);
		} finally {
			v2Doc.dispose();
		}
		const v2Path = join(outDir, 'ev2-v2.bomc');
		writeFileSync(v2Path, v2Bytes);

		// 2. Write ev2-v3shape.bomc (same graph; root label arch gains library + schema sibambo-arch-v3)
		const v3Graph = structuredClone(v2Graph) as any;
		const v3Root = v3Graph.instances.find((i: any) => i.id === v3Graph.rootInstanceId);
		const v3LabelObj = JSON.parse(v3Root.label);
		v3LabelObj.arch = {
			...v3LabelObj.arch,
			schema: 'sibambo-arch-v3',
			library: { materials: [], assemblies: [] }
		};
		v3Root.label = JSON.stringify(v3LabelObj);

		const v3Doc = BomcDocument.fromGraph(v3Graph);
		let v3Bytes: Uint8Array;
		try {
			v3Bytes = new Uint8Array((await new BomcWriter(v3Doc).write()).bytes);
		} finally {
			v3Doc.dispose();
		}
		const v3Path = join(outDir, 'ev2-v3shape.bomc');
		writeFileSync(v3Path, v3Bytes);

		// 3. Verify readWebBomc opens both without throwing
		const reopenedV2 = await readWebBomc(v2Bytes);
		const reopenedV3 = await readWebBomc(v3Bytes);
		try {
			const gV2 = reopenedV2.snapshot().graph;
			const gV3 = reopenedV3.snapshot().graph;

			const v2Meta = modelMetadata(gV2);
			expect(v2Meta.arch?.schema).toBe('sibambo-arch-v2');
			const v2Admission = validateAuthoringDocument(gV2);
			expect(v2Admission.editable).toBe(true);

			let v3ModelMetadataRejected = false;
			let v3ModelMetadataError: string | null = null;
			try {
				modelMetadata(gV3);
			} catch (err) {
				v3ModelMetadataRejected = true;
				v3ModelMetadataError = err instanceof Error ? err.message : String(err);
			}
			expect(v3ModelMetadataRejected).toBe(true);

			const v3Admission = validateAuthoringDocument(gV3);
			expect(v3Admission.editable).toBe(false);

			const receipt = {
				probe: 'EV2-web-reader',
				gitHead: gitHead(),
				bunVersion: Bun.version,
				generatedAt: new Date().toISOString(),
				files: {
					v2: { path: v2Path, bytes: v2Bytes.byteLength, readWebBomcOpens: true, modelMetadataAccepted: true, authoringEditable: v2Admission.editable },
					v3shape: {
						path: v3Path,
						bytes: v3Bytes.byteLength,
						readWebBomcOpens: true,
						modelMetadataRejected: v3ModelMetadataRejected,
						modelMetadataError: v3ModelMetadataError,
						authoringEditable: v3Admission.editable,
						authoringReason: v3Admission.editable ? null : v3Admission.reason
					}
				}
			};
			writeFileSync(join(outDir, 'ev2-web-reader.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8');
		} finally {
			reopenedV2.dispose();
			reopenedV3.dispose();
		}
	});
});
