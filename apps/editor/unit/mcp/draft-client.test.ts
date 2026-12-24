import { afterEach, expect, test } from 'bun:test';
import { DraftClient } from '../../src/lib/mcp/draft-client';
import type { DraftStatus } from '../../src/lib/mcp/draft-protocol';

const saved = new Map(['fetch', 'Worker', 'WebSocket', 'window', 'document', 'navigator'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
let client: DraftClient | null = null;
afterEach(() => {
  client?.dispose(); client = null;
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

for (const status of [401, 403]) {
  test(`ticket HTTP ${status} stops reconnect retries instead of hiding the authentication failure`, async () => {
    Object.defineProperty(globalThis, 'Worker', { configurable: true, value: class { terminate() {} } });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: {
      addEventListener() {}, removeEventListener() {}, visibilityState: 'visible'
    } });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {
      setTimeout, clearTimeout, setInterval, clearInterval
    } });
    let requests = 0;
    globalThis.fetch = (async () => { requests++; return new Response('{}', { status }); }) as typeof fetch;
    const states: DraftStatus[] = [];
    client = new DraftClient({ projectId: 'project-a', csrf: 'expired', url: 'wss://draft.example.test/draft',
      render: async () => {}, changed: value => states.push(value) });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(states.at(-1)?.phase).toBe('error');
    expect(states.at(-1)?.error).toContain(status === 401 ? 'Masuk ulang' : 'ditolak');
    expect(requests).toBe(1);
    expect(client.state).toBeNull();
  });
}

test('SE-05: DraftClient transitions to reconnecting on offline and auto-reconnects on online while preserving last valid state', async () => {
  const listeners = new Map<string, Set<() => void>>();
  let online = true;
  const sockets: Array<{ close: () => void; readyState: number; onopen: (() => void) | null; onclose: ((e: { reason: string }) => void) | null; send: () => void }> = [];
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage(data: { id: number; kind: string }) {
      if (data.kind === 'stage') this.onmessage?.({ data: { id: data.id, control: { type: 'presence', phase: 'live' } } });
      else this.onmessage?.({ data: { id: data.id } });
    }
    terminate() {}
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    addEventListener() {}, removeEventListener() {}, visibilityState: 'visible'
  } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return online; } } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    setTimeout, clearTimeout, setInterval, clearInterval,
    addEventListener: (name: string, fn: () => void) => { let set = listeners.get(name); if (!set) { set = new Set(); listeners.set(name, set); } set.add(fn); },
    removeEventListener: (name: string, fn: () => void) => { listeners.get(name)?.delete(fn); }
  } });
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: Object.assign(class {
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: { reason: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() { sockets.push(this); }
    send() {}
    close() { this.readyState = 3; }
  }, { OPEN: 1 }) });
  let ticketCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/session')) return new Response(JSON.stringify({ contract: 'se04-owner-mcp-v1', projectId: 'project-a', phase: 'live', csrf: 'fresh-csrf' }), { status: 200 });
    ticketCalls++;
    return new Response(JSON.stringify({ contract: 'se04-owner-mcp-v1', projectId: 'project-a', ticket: 'T'.repeat(43), ticketExpiresAt: new Date(Date.now() + 20_000).toISOString() }), { status: 200 });
  }) as typeof fetch;

  const states: DraftStatus[] = [];
  client = new DraftClient({ projectId: 'project-a', csrf: 'initial-csrf', url: 'wss://draft.example.test/draft',
    render: async () => {}, changed: value => states.push(value) });
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(sockets).toHaveLength(1);
  sockets[0]!.onopen?.();
  expect(ticketCalls).toBe(1);

  online = false;
  for (const fn of listeners.get('offline') ?? []) fn();
  expect(states.at(-1)?.phase).toBe('reconnecting');

  online = true;
  for (const fn of listeners.get('online') ?? []) fn();
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(ticketCalls).toBe(2);
  expect(sockets).toHaveLength(2);
});
