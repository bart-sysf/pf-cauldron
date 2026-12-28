import { describe, expect, it } from 'vitest';
import { createMemoryStore, type ObjectStore } from '../src/server/object-store';
import { handleShare, handleSync, tooMany } from '../src/server/sync-api';
import { newWriteSecret, objectKey, readTokenFor } from '../src/sync/tokens';

const id = '0123456789abcdef0123456789abcdef';
const now = () => new Date('2026-11-27T19:04:00.000Z');
const record = (extra: Record<string, unknown> = {}) => ({ schemaVersion: 4, id, rulesetVersion: 'pf1e:test:1', sourceVersions: { core: '1.0.0' }, choices: {}, ...extra });

function call(store: ObjectStore | null, method: string, secret: string | null, body?: unknown, rawId = id) {
  const headers: Record<string, string> = {};
  if (secret !== null) headers.Authorization = `Bearer ${secret}`;
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return handleSync(new Request(`http://x/api/sync/${rawId}`, init), rawId, store, now);
}

describe('sync api', () => {
  it('creates, reads, updates and deletes', async () => {
    const store = createMemoryStore();
    const secret = newWriteSecret();
    const created = await call(store, 'PUT', secret, { baseRevision: 0, record: record() });
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ revision: 1, updatedAt: now().toISOString() });
    expect(created.headers.get('Cache-Control')).toBe('no-store');
    expect(created.headers.get('X-Robots-Tag')).toBe('noindex');

    const read = await call(store, 'GET', secret);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ revision: 1, updatedAt: now().toISOString(), record: record() });

    const updated = await call(store, 'PUT', secret, { baseRevision: 1, record: record({ choices: { x: 1 } }) });
    expect(updated.status).toBe(200);
    expect((await updated.json()).revision).toBe(2);

    const token = await readTokenFor(secret);
    const shared = await handleShare(id, token, store);
    expect(shared.status).toBe(200);
    expect((await shared.json()).record).toEqual(record({ choices: { x: 1 } }));

    expect((await call(store, 'DELETE', secret)).status).toBe(204);
    expect((await call(store, 'GET', secret)).status).toBe(404);
    expect((await handleShare(id, token, store)).status).toBe(404);
    expect((await call(store, 'DELETE', secret)).status).toBe(204);
  });

  it('answers 409 with the stored object on a stale base revision', async () => {
    const store = createMemoryStore();
    const secret = newWriteSecret();
    await call(store, 'PUT', secret, { baseRevision: 0, record: record() });
    await call(store, 'PUT', secret, { baseRevision: 1, record: record({ choices: { x: 2 } }) });
    const stale = await call(store, 'PUT', secret, { baseRevision: 1, record: record({ choices: { x: 3 } }) });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: 'conflict', revision: 2, updatedAt: now().toISOString(), record: record({ choices: { x: 2 } }) });
    const again = await call(store, 'PUT', secret, { baseRevision: 0, record: record() });
    expect(again.status).toBe(409);
  });

  it('answers 404 for a missing object with a positive base revision', async () => {
    const response = await call(createMemoryStore(), 'PUT', newWriteSecret(), { baseRevision: 3, record: record() });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not-found' });
  });

  it('answers 404 for a wrong secret', async () => {
    const store = createMemoryStore();
    await call(store, 'PUT', newWriteSecret(), { baseRevision: 0, record: record() });
    expect((await call(store, 'GET', newWriteSecret())).status).toBe(404);
  });

  it('turns a create race into 409', async () => {
    const memory = createMemoryStore();
    const secret = newWriteSecret();
    const key = objectKey(id, await readTokenFor(secret));
    let raced = false;
    const racing: ObjectStore = {
      ...memory,
      async get(k) {
        const found = await memory.get(k);
        if (!found && k === key && !raced) {
          raced = true;
          await memory.put(k, JSON.stringify({ format: 'cauldron-sync', formatVersion: 1, characterId: id, revision: 1, updatedAt: 'x', record: record({ other: true }) }), { ifNoneMatch: '*' });
          return null;
        }
        return found;
      },
    };
    const response = await call(racing, 'PUT', secret, { baseRevision: 0, record: record() });
    expect(response.status).toBe(409);
    expect((await response.json()).record).toEqual(record({ other: true }));
  });

  it('turns an update race into 409', async () => {
    const memory = createMemoryStore();
    const secret = newWriteSecret();
    await call(memory, 'PUT', secret, { baseRevision: 0, record: record() });
    const key = objectKey(id, await readTokenFor(secret));
    let raced = false;
    const racing: ObjectStore = {
      get: memory.get,
      delete: memory.delete,
      async put(k, body, condition) {
        if (!raced) {
          raced = true;
          const current = await memory.get(k);
          await memory.put(key, JSON.stringify({ ...JSON.parse(current!.body), revision: 2 }), { ifMatch: current!.etag });
        }
        return memory.put(k, body, condition);
      },
    };
    const response = await call(racing, 'PUT', secret, { baseRevision: 1, record: record({ choices: { x: 1 } }) });
    expect(response.status).toBe(409);
    expect((await response.json()).revision).toBe(2);
  });

  it('validates the request', async () => {
    const store = createMemoryStore();
    const secret = newWriteSecret();
    expect((await call(store, 'GET', secret, undefined, 'bad/id')).status).toBe(400);
    expect((await call(store, 'GET', null)).status).toBe(400);
    expect((await call(store, 'GET', 'short')).status).toBe(400);
    expect((await call(store, 'PUT', secret, 'not json')).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: -1, record: record() })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 1.5, record: record() })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: 'x' })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ id: 'other' }) })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ rulesetVersion: 1 }) })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ sourceVersions: { core: 2 } }) })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ choices: [] }) })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ schemaVersion: 'x' }) })).status).toBe(400);
    expect((await call(store, 'PUT', secret, { baseRevision: 0, record: record({ blob: 'x' }) })).status).toBe(400);
    const bad = await call(store, 'GET', 'short');
    expect(await bad.json()).toEqual({ error: 'bad-request' });
    expect((await handleShare(id, 'short', store)).status).toBe(400);
    expect((await handleShare('bad/id', 'a'.repeat(43), store)).status).toBe(400);
  });

  it('caps the body at 262,144 bytes', async () => {
    const store = createMemoryStore();
    const secret = newWriteSecret();
    const envelope = (size: number) => {
      const base = JSON.stringify({ baseRevision: 0, record: record({ choices: { pad: '' } }) });
      return base.replace('"pad":""', `"pad":"${'a'.repeat(size - base.length)}"`);
    };
    const exactly = envelope(262_144);
    expect(new TextEncoder().encode(exactly).length).toBe(262_144);
    expect((await call(store, 'PUT', secret, exactly)).status).toBe(201);
    const over = envelope(262_145);
    expect(new TextEncoder().encode(over).length).toBe(262_145);
    const response = await call(createMemoryStore(), 'PUT', secret, over);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-large' });
  });

  it('stops reading a streamed body without Content-Length once it passes the cap', async () => {
    let pulled = 0;
    const chunk = new Uint8Array(65_536).fill(97);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.length;
        if (pulled > 10_000_000) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request(`http://x/api/sync/${id}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${newWriteSecret()}` }, body, duplex: 'half',
    } as RequestInit);
    const response = await handleSync(request, id, createMemoryStore(), now);
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(1_000_000);
  });

  it('marks every response nosniff', async () => {
    const secret = newWriteSecret();
    expect((await call(createMemoryStore(), 'GET', secret)).headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect((await handleShare(id, 'a'.repeat(43), createMemoryStore())).headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('rejects other methods with 405 and an unconfigured store with 503', async () => {
    const secret = newWriteSecret();
    expect((await call(createMemoryStore(), 'POST', secret)).status).toBe(405);
    const off = await call(null, 'GET', secret);
    expect(off.status).toBe(503);
    expect(await off.json()).toEqual({ error: 'not-configured' });
    expect((await handleShare(id, 'a'.repeat(43), null)).status).toBe(503);
  });

  it('maps storage errors to 502', async () => {
    const broken: ObjectStore = { get: async () => { throw new Error('boom'); }, put: async () => { throw new Error('boom'); }, delete: async () => { throw new Error('boom'); } };
    const response = await call(broken, 'GET', newWriteSecret());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'storage' });
  });

  it('answers 429 with Retry-After only when there is a wait', async () => {
    expect(tooMany(0)).toBeNull();
    const response = tooMany(5)!;
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await response.json()).toEqual({ error: 'too-many-requests' });
  });

  it('counts only new characters, and stores nothing when refused', async () => {
    const store = createMemoryStore();
    const secret = newWriteSecret();
    let taken = 0;
    const put = (baseRevision: number, wait: number) => handleSync(new Request(`http://x/api/sync/${id}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ baseRevision, record: record() }),
    }), id, store, now, () => { taken++; return wait; });
    const refused = await put(0, 360);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('360');
    expect((await call(store, 'GET', secret)).status).toBe(404);
    expect((await put(0, 0)).status).toBe(201);
    expect(taken).toBe(2);
    expect((await put(1, 360)).status).toBe(200);
    expect(taken).toBe(2);
  });
});
