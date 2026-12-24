/**
 * SIB-MCP-MODELING-001 v2.3 WP3 — AgentLink frames against the WP2 relay handshake
 * (Builder service/agent_relay.py::AgentSocket): HELLO first with a fresh single-use ticket,
 * exact agent_call / agent_result keys, superseded stops reconnecting, loopback-only URL.
 */
import { describe, expect, test } from 'bun:test';
import { AgentLink, agentUrlFromDraftUrl, assertAgentUrl, RECONNECT_DELAYS_MS, type AgentLinkNetwork, type AgentLinkStatus } from '../../src/lib/agent/agent-link.js';
import { McpHttpError, McpScopeError } from '../../src/lib/mcp/connection.js';
import type { AgentCall, AgentReply } from '../../src/lib/agent/agent-host.js';

class FakeSocket {
	readyState = 0;
	sent: string[] = [];
	closed: { code?: number; reason?: string } | null = null;
	onopen: ((event: unknown) => void) | null = null;
	onmessage: ((event: { data: unknown }) => void) | null = null;
	onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
	onerror: ((event: unknown) => void) | null = null;
	constructor(readonly url: string) {}
	send(data: string) { this.sent.push(data); }
	close(code?: number, reason?: string) { this.closed = { code, reason }; this.readyState = 3; }
	open() { this.readyState = 1; this.onopen?.({}); }
	receive(data: unknown) { this.onmessage?.({ data }); }
	drop() { this.readyState = 3; this.onclose?.({ code: 1006 }); }
}

const TICKET = 'T'.repeat(43);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(handle: (call: AgentCall) => Promise<AgentReply> = async (call) => ({ ok: true, result: { echo: call.tool } })) {
	const sockets: FakeSocket[] = [];
	const statuses: AgentLinkStatus[] = [];
	const timers: { callback: () => void; ms: number }[] = [];
	const tickets: { refresh: boolean }[] = [];
	let ticketFailure: Error | null = null;
	const handled: AgentCall[] = [];
	let online = true;
	let onlineHandler: (() => void) | null = null;
	let offlineHandler: (() => void) | null = null;
	const network: AgentLinkNetwork = {
		isOnline: () => online,
		subscribe: (onOnline, onOffline) => {
			onlineHandler = onOnline;
			offlineHandler = onOffline;
			return () => { onlineHandler = null; offlineHandler = null; };
		}
	};
	const link = new AgentLink({
		projectId: 'local-demo', csrf: 'c'.repeat(32), url: 'ws://127.0.0.1:8765/agent',
		host: { handle: async (call) => { handled.push(call); return handle(call); } },
		changed: (status) => statuses.push(status),
		tickets: { ticket: async (project, _csrf, refresh = false) => {
			tickets.push({ refresh });
			if (ticketFailure) throw ticketFailure;
			return { contract: 'se04-owner-mcp-v1', projectId: project, ticket: TICKET, ticketExpiresAt: new Date(Date.now() + 20000).toISOString() };
		} },
		socketFactory: (url) => { const socket = new FakeSocket(url); sockets.push(socket); return socket; },
		setTimer: (callback, ms) => { timers.push({ callback, ms }); return timers.length; },
		clearTimer: () => undefined,
		network
	});
	return {
		link, sockets, statuses, timers, tickets, handled,
		failTickets: (error: Error | null) => { ticketFailure = error; },
		goOffline: () => { online = false; offlineHandler?.(); },
		goOnline: () => { online = true; onlineHandler?.(); }
	};
}

describe('AgentLink', () => {
	test('only a loopback ws://…/agent URL is accepted; the draft URL maps to /agent', () => {
		expect(agentUrlFromDraftUrl('ws://127.0.0.1:8765/draft')).toBe('ws://127.0.0.1:8765/agent');
		expect(() => assertAgentUrl('ws://127.0.0.1:8765/agent')).not.toThrow();
		for (const bad of ['wss://127.0.0.1:8765/agent', 'ws://example.com/agent', 'ws://127.0.0.1:8765/draft', 'ws://127.0.0.1:8765/agent?ticket=x']) {
			expect(() => assertAgentUrl(bad)).toThrow();
		}
	});

	test('sends HELLO with the ticket only in the first frame, then answers agent_call with exact keys', async () => {
		const { link, sockets, handled } = setup();
		await flush();
		const socket = sockets[0]!;
		expect(socket.url).toBe('ws://127.0.0.1:8765/agent');
		socket.open();
		expect(JSON.parse(socket.sent[0]!)).toEqual({ type: 'HELLO', ticket: TICKET, projectId: 'local-demo', epoch: null, lastAppliedRevision: 0, lastRenderedRevision: 0 });
		expect(link.status.phase).toBe('connected');
		socket.receive(JSON.stringify({ type: 'agent_call', id: 'r1', slot: 'codex', session: 'abc', tool: 'describe_scene', args: { limit: 5 } }));
		await flush(); await flush();
		expect(handled).toEqual([{ id: 'r1', slot: 'codex', session: 'abc', tool: 'describe_scene', args: { limit: 5 } }]);
		expect(JSON.parse(socket.sent[1]!)).toEqual({ type: 'agent_result', id: 'r1', ok: true, result: { echo: 'describe_scene' } });
		expect(socket.sent.slice(1).every((frame) => !frame.includes(TICKET))).toBe(true);
		link.dispose();
	});

	test('ping, malformed and extra-key frames are ignored; errors reply ok:false', async () => {
		const { link, sockets, handled } = setup(async () => ({ ok: false, error: { code: 'BUSY', message: 'm', retryable: true, nextAction: 'n' } }));
		await flush();
		const socket = sockets[0]!;
		socket.open();
		socket.receive(JSON.stringify({ type: 'ping' }));
		socket.receive('not json');
		socket.receive(JSON.stringify({ type: 'agent_call', id: 'r1', slot: 'codex', session: null, tool: 'undo', args: {}, extra: 1 }));
		socket.receive(new ArrayBuffer(4));
		await flush();
		expect(handled).toHaveLength(0);
		socket.receive(JSON.stringify({ type: 'agent_call', id: 'r2', slot: 'codex', session: null, tool: 'undo', args: {} }));
		await flush(); await flush();
		expect(JSON.parse(socket.sent.at(-1)!)).toEqual({ type: 'agent_result', id: 'r2', ok: false, error: { code: 'BUSY', message: 'm', retryable: true, nextAction: 'n' } });
		link.dispose();
	});

	test('reconnects with backoff and a fresh ticket; superseded stops for good', async () => {
		const { link, sockets, timers, tickets, statuses } = setup();
		await flush();
		sockets[0]!.open();
		sockets[0]!.drop();
		expect(link.status.phase).toBe('reconnecting');
		expect(timers.map((t) => t.ms)).toEqual([RECONNECT_DELAYS_MS[0]]);
		timers[0]!.callback();
		await flush();
		expect(tickets).toEqual([{ refresh: false }, { refresh: true }]);
		sockets[1]!.open();
		sockets[1]!.receive(JSON.stringify({ type: 'superseded' }));
		expect(link.status).toMatchObject({ phase: 'superseded', error: 'Agent tersambung di tab lain.' });
		expect(sockets[1]!.closed).not.toBeNull();
		sockets[1]!.onclose?.({ code: 1000 });
		expect(timers).toHaveLength(1);
		expect(statuses.at(-1)!.phase).toBe('superseded');
	});

	test('finding 2: an old in-flight call overlapping a new socket generation does not stall calls on the new socket', async () => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => { release = resolve; });
		const { link, sockets, timers, handled } = setup(async (call) => {
			if (call.id === 'old') await gate;
			return { ok: true, result: { id: call.id } };
		});
		await flush();
		sockets[0]!.open();
		sockets[0]!.receive(JSON.stringify({ type: 'agent_call', id: 'old', slot: 'codex', session: null, tool: 'describe_scene', args: {} }));
		await flush();
		expect(handled.map((c) => c.id)).toEqual(['old']);
		sockets[0]!.drop();
		timers[0]!.callback();
		await flush();
		sockets[1]!.open();
		sockets[1]!.receive(JSON.stringify({ type: 'agent_call', id: 'new-1', slot: 'codex', session: null, tool: 'check_model', args: {} }));
		await flush();
		release();
		for (let i = 0; i < 6; i += 1) await flush();
		// new-1 must be answered on its own; no later call may be needed to restart the pump.
		expect(sockets[1]!.sent.slice(1).map((frame) => JSON.parse(frame).id)).toEqual(['new-1']);
		sockets[1]!.receive(JSON.stringify({ type: 'agent_call', id: 'new-2', slot: 'codex', session: null, tool: 'measure', args: {} }));
		for (let i = 0; i < 6; i += 1) await flush();
		const replies = sockets[1]!.sent.slice(1).map((frame) => JSON.parse(frame));
		expect(replies.map((frame) => frame.id)).toEqual(['new-1', 'new-2']);
		expect(sockets[0]!.sent.slice(1)).toEqual([]); // the old reply is dropped, never sent anywhere
		link.dispose();
	});

	test('finding 3: an oversized result of a committed write stays a committed success, never BUDGET_EXCEEDED', async () => {
		const huge = 'x'.repeat(4 * 1024 * 1024 + 16);
		const replies: AgentReply[] = [
			{ ok: true, result: { receipt: huge }, committed: { revision: 9, entityIds: ['a', 'b'] } },
			{ ok: false, error: { code: 'EDITOR_RENDER_FAILED', message: 'm', retryable: false, nextAction: 'n', detail: { committed: true, revision: 10, entityIds: [huge] } }, committed: { revision: 10, entityIds: [huge] } },
			{ ok: true, result: { page: huge } }
		];
		let index = 0;
		const { link, sockets } = setup(async () => replies[index++]!);
		await flush();
		const socket = sockets[0]!;
		socket.open();
		for (const id of ['c1', 'c2', 'c3']) {
			socket.receive(JSON.stringify({ type: 'agent_call', id, slot: 'codex', session: null, tool: 'model_ops', args: {} }));
			for (let i = 0; i < 4; i += 1) await flush();
		}
		const frames = socket.sent.slice(1);
		expect(frames).toHaveLength(3);
		for (const frame of frames) expect(new TextEncoder().encode(frame).length).toBeLessThanOrEqual(4 * 1024 * 1024);
		const [committedOk, renderFailed, read] = frames.map((frame) => JSON.parse(frame));
		expect(Object.keys(committedOk).sort()).toEqual(['id', 'ok', 'result', 'type']);
		expect(committedOk).toMatchObject({ id: 'c1', ok: true, result: { committed: true, truncated: true, revision: 9, entityIds: ['a', 'b'], entityCount: 2 } });
		expect(renderFailed).toMatchObject({ id: 'c2', ok: false, error: { code: 'EDITOR_RENDER_FAILED', retryable: false, detail: { committed: true, truncated: true, revision: 10, entityCount: 1 } } });
		expect(read).toMatchObject({ id: 'c3', ok: false, error: { code: 'BUDGET_EXCEEDED' } });
		link.dispose();
	});

	test('a rejected owner session (401) stops with an error instead of retrying', async () => {
		const setupResult = setup();
		setupResult.failTickets(new McpHttpError(401, 'Sesi login habis. Masuk ulang.'));
		await flush();
		setupResult.sockets[0]!.drop();
		setupResult.timers[0]!.callback();
		await flush();
		expect(setupResult.link.status).toMatchObject({ phase: 'error', error: 'Sesi login habis. Masuk ulang.' });
		expect(setupResult.timers).toHaveLength(1);
		// Online transition must stay fail-closed after 401.
		setupResult.goOnline();
		await flush();
		expect(setupResult.sockets).toHaveLength(1);
		expect(setupResult.link.status.phase).toBe('error');
	});

	test('SE-05: offline -> online transitions to reconnecting without timer churn and auto-reconnects with fresh ticket', async () => {
		const { link, sockets, timers, tickets, handled, goOffline, goOnline } = setup();
		await flush();
		sockets[0]!.open();
		expect(link.status.phase).toBe('connected');

		// Simulate DevTools Offline: socket closes / network goes offline.
		goOffline();
		expect(link.status.phase).toBe('reconnecting');
		expect(sockets[0]!.closed).not.toBeNull();
		expect(timers).toHaveLength(0);

		// Simulate returning Online: immediately refreshes session/ticket and reconnects.
		goOnline();
		await flush();
		expect(tickets).toEqual([{ refresh: false }, { refresh: true }]);
		expect(sockets).toHaveLength(2);
		sockets[1]!.open();
		expect(link.status.phase).toBe('connected');

		// Subsequent agent_call succeeds without manual re-link.
		sockets[1]!.receive(JSON.stringify({ type: 'agent_call', id: 'after-online', slot: 'other', session: 's1', tool: 'describe_scene', args: {} }));
		await flush(); await flush();
		expect(handled.map((c) => c.id)).toEqual(['after-online']);
		expect(JSON.parse(sockets[1]!.sent.at(-1)!)).toEqual({ type: 'agent_result', id: 'after-online', ok: true, result: { echo: 'describe_scene' } });
		link.dispose();
	});

	test('SE-05: remains fail-closed on 403/McpScopeError/superseded/dispose even after online event', async () => {
		const s403 = setup();
		await flush();
		s403.sockets[0]!.open();
		s403.failTickets(new McpHttpError(403, 'Forbidden'));
		s403.sockets[0]!.drop();
		s403.timers[0]!.callback();
		await flush();
		expect(s403.link.status.phase).toBe('error');
		s403.goOnline();
		await flush();
		expect(s403.sockets).toHaveLength(1);

		const sScope = setup();
		await flush();
		sScope.sockets[0]!.open();
		sScope.failTickets(new McpScopeError());
		sScope.sockets[0]!.drop();
		sScope.timers[0]!.callback();
		await flush();
		expect(sScope.link.status.phase).toBe('error');
		sScope.goOnline();
		await flush();
		expect(sScope.sockets).toHaveLength(1);

		const sDisp = setup();
		await flush();
		sDisp.sockets[0]!.open();
		sDisp.link.dispose();
		sDisp.goOnline();
		await flush();
		expect(sDisp.sockets).toHaveLength(1);
		expect(sDisp.link.status.phase).toBe('closed');
	});

	test('SE-05: synchronous onclose from stale socket during goOnline does not schedule duplicate reconnect or leak old socket', async () => {
		const { link, sockets, timers, tickets, goOnline } = setup();
		await flush();
		const stale = sockets[0]!;
		// Override close() to synchronously fire onclose, mimicking browser/WebSocket close during reconnect.
		stale.close = function (code?: number, reason?: string) {
			this.closed = { code, reason };
			this.readyState = 3;
			this.onclose?.({ code: code ?? 1000, reason });
		};
		// Trigger online while stale socket is still connecting (not OPEN/connected).
		goOnline();
		await flush();
		expect(stale.closed).toEqual({ code: 1000, reason: 'reconnecting online' });
		expect(timers).toHaveLength(0);
		expect(tickets).toEqual([{ refresh: false }, { refresh: true }]);
		expect(sockets).toHaveLength(2);
		sockets[1]!.open();
		expect(link.status.phase).toBe('connected');
		link.dispose();
	});
});
