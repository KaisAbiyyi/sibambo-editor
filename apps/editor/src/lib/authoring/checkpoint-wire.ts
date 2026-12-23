/**
 * Checkpoint transport between the authoring worker and its client.
 *
 * Every reply carries the whole checkpoint: the graph, the Undo and Redo journals and the saved
 * graph. Almost all of it is unchanged since the reply before. The encoder therefore sends each
 * immutable row, graph and journal entry once, and a number after that; the decoder puts back
 * the exact object the client already holds. Object identity then survives the worker boundary,
 * which is what lets the client skip checks that object already passed.
 *
 * Both sides keep exactly the objects named in the latest message, so the tables stay as small
 * as one checkpoint and stay in step without acknowledgements. A number the client does not
 * know means the two sides disagree: decoding throws, and the client restarts the worker from
 * its own complete checkpoint. Nothing here is persisted.
 */
import { freezeRow, isImmutableRow } from '@sibambo/bomc-document/document';
import type { BomcGraph, DocumentEdit } from '@sibambo/bomc-document';
import { isRecord, type AuthoringCheckpoint, type AuthoringJournalEntry } from './protocol.js';

type Ref = number | { id: number; value: unknown };
const WIRE_KEY = '$checkpointWire';
const GRAPH_TABLES = ['materials', 'definitions', 'meshes', 'instances'] as const;

/** The checkpoint sits at result.checkpoint, or at result.authoring.checkpoint for agent calls. */
function mapCheckpoint(message: unknown, change: (checkpoint: unknown) => unknown): unknown {
	if (!isRecord(message) || message.event !== 'RESULT' || !isRecord(message.result)) return message;
	const result = message.result;
	if (isRecord(result.checkpoint)) return { ...message, result: { ...result, checkpoint: change(result.checkpoint) } };
	if (isRecord(result.authoring) && isRecord(result.authoring.checkpoint)) {
		return { ...message, result: { ...result, authoring: { ...result.authoring, checkpoint: change(result.authoring.checkpoint) } } };
	}
	return message;
}

export class CheckpointEncoder {
	private known = new Map<object, number>();
	private current = new Map<object, number>();
	private nextId = 1;

	encode(message: unknown): unknown {
		return mapCheckpoint(message, (value) => {
			const { snapshot, sequence, history } = value as AuthoringCheckpoint;
			this.current = new Map();
			const encoded = {
				[WIRE_KEY]: 1,
				graph: this.graph(snapshot.graph), revision: snapshot.revision, tokens: snapshot.tokens, sequence,
				undo: history.undo.map((entry) => this.entry(entry)),
				redo: history.redo.map((entry) => this.entry(entry)),
				savedGraph: history.savedGraph === null ? null : this.graph(history.savedGraph)
			};
			this.known = this.current;
			return encoded;
		});
	}

	private ref(object: object, value: () => unknown): Ref {
		const id = this.current.get(object) ?? this.known.get(object);
		if (id !== undefined) { this.current.set(object, id); return id; }
		// Only objects that can no longer change may be replaced by a number next time.
		const fresh = isImmutableRow(object) ? this.nextId++ : 0;
		const encoded = value();
		if (fresh) this.current.set(object, fresh);
		return { id: fresh, value: encoded };
	}

	private graph(graph: BomcGraph): Ref {
		const ref = this.ref(graph, () => null);
		// The rows are always listed, so the rows of a known graph stay in both tables.
		return { id: typeof ref === 'number' ? ref : ref.id, value: { ...graph, ...Object.fromEntries(GRAPH_TABLES.map((table) => [table, graph[table].map((row) => this.ref(row, () => row))])) } };
	}

	private entry(entry: AuthoringJournalEntry): Ref {
		const edits = (list: readonly DocumentEdit[]) => list.map((edit) => 'value' in edit ? { type: edit.type, value: this.ref(edit.value, () => edit.value) } : edit);
		return this.ref(entry, () => ({ ...entry, forward: edits(entry.forward), inverse: edits(entry.inverse) }));
	}
}

export class CheckpointDecoder {
	private known = new Map<number, object>();
	private current = new Map<number, object>();

	/** Messages without references (other adapters, tests) pass through unchanged. */
	decode(message: unknown): unknown {
		return mapCheckpoint(message, (value) => {
			const wire = value as Record<string, any>;
			if (wire[WIRE_KEY] !== 1) return value;
			this.current = new Map();
			const checkpoint = {
				snapshot: { graph: this.graph(wire.graph), revision: wire.revision, tokens: wire.tokens },
				sequence: wire.sequence,
				history: {
					undo: wire.undo.map((ref: Ref) => this.entry(ref)),
					redo: wire.redo.map((ref: Ref) => this.entry(ref)),
					savedGraph: wire.savedGraph === null ? null : this.graph(wire.savedGraph)
				}
			};
			this.known = this.current;
			return checkpoint;
		});
	}

	private take(ref: Ref, build: (value: any) => object): object {
		if (typeof ref === 'number') {
			const object = this.current.get(ref) ?? this.known.get(ref);
			if (!object) throw new Error(`Authoring reply names unknown row ${ref}.`);
			this.current.set(ref, object);
			return object;
		}
		const object = freezeRow(build(ref.value));
		if (ref.id) this.current.set(ref.id, object);
		return object;
	}

	private graph(ref: Ref): BomcGraph {
		if (typeof ref === 'number') throw new Error('Authoring reply names a graph without its rows.');
		const source = ref.value as Record<string, any>;
		const rows = Object.fromEntries(GRAPH_TABLES.map((table) => [table, source[table].map((row: Ref) => this.take(row, (value) => value))]));
		const known = ref.id ? this.current.get(ref.id) ?? this.known.get(ref.id) : undefined;
		if (known) { this.current.set(ref.id, known); return known as BomcGraph; }
		return this.take(ref, (value) => ({ ...value, ...rows })) as BomcGraph;
	}

	private entry(ref: Ref): AuthoringJournalEntry {
		const edits = (list: any[]) => list.map((edit) => 'value' in edit ? { type: edit.type, value: this.take(edit.value, (value) => value) } : edit);
		return this.take(ref, (value) => ({ ...value, forward: edits(value.forward), inverse: edits(value.inverse) })) as AuthoringJournalEntry;
	}
}
