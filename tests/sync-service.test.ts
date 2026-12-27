import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createCharacter, type CharacterChoices } from '../src/engine/character';
import { createCharacterStorage } from '../src/storage/character-storage';
import { createMemoryStore, type ObjectStore } from '../src/server/object-store';
import { handleShare, handleSync } from '../src/server/sync-api';
import { busyMessage, createSyncClient } from '../src/sync/sync-client';
import { createSyncService } from '../src/sync/sync-service';
import { newWriteSecret } from '../src/sync/tokens';

const versions = { rulesetVersion: 'pf1e:level-1:2', sourceVersions: { core: '1.0.0' } };
const draft = (name = 'Hero'): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name, raceId: '', classId: '',
  baseScores: { str: 14, dex: null, con: 12, int: 14, wis: 10, cha: 8 }, skillRanks: {}, picks: {},
});
const id = '0123456789abcdef0123456789abcdef';

type ServerState = { offline: boolean; busy?: boolean };
function serverFetch(store: ObjectStore, state: ServerState = { offline: false }): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (state.offline) throw new TypeError('offline');
    if (state.busy) return new Response('{"error":"too-many-requests"}', { status: 429 });
    const url = new URL(String(input), 'http://cauldron.test');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[1] === 'share') return handleShare(parts[2], parts[3], store);
    return handleSync(new Request(url, init), parts[2], store, () => new Date());
  }) as typeof fetch;
}

function device(store: ObjectStore, state: ServerState = { offline: false }, debounceMs = 1500) {
  const indexedDB = new IDBFactory();
  // eslint-disable-next-line prefer-const
  let service: ReturnType<typeof createSyncService>;
  const storage = createCharacterStorage({ ...versions, indexedDB, onCommitted: (changed, revision) => service.committed(changed, revision) });
  service = createSyncService({ storage, client: createSyncClient(serverFetch(store, state)), debounceMs });
  const replaced: string[] = [];
  service.onReplaced((_, name) => replaced.push(name));
  return { storage, service, replaced, state };
}

async function rename(d: ReturnType<typeof device>, name: string) {
  const loaded = await d.storage.load(id);
  if (loaded.status !== 'restored') throw new Error('Expected row');
  const result = await d.storage.save(id, loaded.revision, { ...loaded.record.choices, name });
  if (!result.ok) throw new Error(result.message);
}
async function serverRecord(store: ObjectStore, d: ReturnType<typeof device>) {
  const link = await d.storage.getSync(id);
  const response = await handleSync(new Request(`http://x/api/sync/${id}`, { headers: { Authorization: `Bearer ${link!.writeSecret}` } }), id, store, () => new Date());
  return { status: response.status, body: await response.json() };
}

afterEach(() => { vi.useRealTimers(); });

describe('sync service', () => {
  it('preserves a parent-specific subdomain pick and its prepared spell on another device', async () => {
    const store = createMemoryStore();
    const a = device(store);
    const b = device(store);
    const choices: CharacterChoices = {
      ...draft(), classId: 'cleric', deityId: 'iomedae', alignment: 'Lawful Good',
      picks: { 'cleric-domain:cleric:1': ['cleric-domain-archon-good', 'cleric-domain-law'] },
      spells: { favorites: [], classes: { cleric: { prepared: [{ slotLevel: 1, spellId: 'divine-favor', slot: 'domain', domain: 'archon-good' }], saved: [] } } },
    };
    await a.storage.create(id, choices);
    const enabled = await a.service.enable(id);
    if (!enabled.ok) throw new Error('enable');
    const remote = await serverRecord(store, a);
    expect(await b.service.attach(id, enabled.link.writeSecret, remote.body, 'new')).toBe('created');
    expect(await b.storage.load(id)).toMatchObject({ status: 'restored', record: { choices } });
  });

  it('enables sync and stores a link at server revision 1', async () => {
    const store = createMemoryStore();
    const a = device(store);
    await a.storage.create(id, draft());
    const result = await a.service.enable(id);
    expect(result.ok).toBe(true);
    expect(await a.storage.getSync(id)).toMatchObject({ id, serverRevision: 1, syncedLocalRevision: 1 });
    expect(a.service.status.get(id)).toBe('synced');
  });

  it('reports why enabling failed', async () => {
    const a = device(createMemoryStore());
    await a.storage.create(id, draft());
    a.state.offline = true;
    expect(await a.service.enable(id)).toEqual({ ok: false, message: "You're offline. Connect to turn on sync." });
    const unconfigured = createSyncService({ storage: a.storage, client: createSyncClient((async () => new Response('{"error":"not-configured"}', { status: 503 })) as typeof fetch) });
    expect(await unconfigured.enable(id)).toEqual({ ok: false, message: "Sync isn't available on this server." });
    const broken = createSyncService({ storage: a.storage, client: createSyncClient((async () => new Response('{}', { status: 500 })) as typeof fetch) });
    expect(await broken.enable(id)).toEqual({ ok: false, message: 'Sync failed. Try again.' });
    expect(await a.storage.getSync(id)).toBeUndefined();
  });

  it('debounces commits into a single push', async () => {
    const store = createMemoryStore();
    const a = device(store);
    await a.storage.create(id, draft());
    await a.service.enable(id);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await rename(a, 'One');
    await rename(a, 'Two');
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.service.status.get(id)).toBe('syncing');
    expect((await serverRecord(store, a)).body.revision).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(async () => expect((await serverRecord(store, a)).body.revision).toBe(2));
    expect((await serverRecord(store, a)).body.record.choices.name).toBe('Two');
    expect(a.service.status.get(id)).toBe('synced');
    expect(await a.storage.getSync(id)).toMatchObject({ serverRevision: 2, syncedLocalRevision: 3 });
  });

  it('pulls another device change', async () => {
    const store = createMemoryStore();
    const a = device(store);
    const b = device(store);
    await a.storage.create(id, draft('Hero'));
    const enabled = await a.service.enable(id);
    if (!enabled.ok) throw new Error('enable');
    const remote = await handleSync(new Request(`http://x/api/sync/${id}`, { headers: { Authorization: `Bearer ${enabled.link.writeSecret}` } }), id, store, () => new Date());
    expect(await b.service.attach(id, enabled.link.writeSecret, await remote.json(), 'new')).toBe('created');
    expect(await b.storage.getSync(id)).toMatchObject({ serverRevision: 1, syncedLocalRevision: 1 });

    await rename(a, 'Renamed');
    await a.service.push(id);
    expect(await b.service.pull(id)).toBe('replaced');
    expect(b.replaced).toEqual(['Renamed']);
    expect(await b.storage.load(id)).toMatchObject({ record: { choices: { name: 'Renamed' } } });
    expect(await b.storage.getSync(id)).toMatchObject({ serverRevision: 2 });
    expect(await b.service.pull(id)).toBe('unchanged');
  });

  async function twoDevicesDiverged() {
    const store = createMemoryStore();
    const a = device(store, { offline: false }, 3_600_000);
    const b = device(store, { offline: false }, 3_600_000);
    await a.storage.create(id, draft('Hero'));
    const enabled = await a.service.enable(id);
    if (!enabled.ok) throw new Error('enable');
    const remote = await handleSync(new Request(`http://x/api/sync/${id}`, { headers: { Authorization: `Bearer ${enabled.link.writeSecret}` } }), id, store, () => new Date());
    await b.service.attach(id, enabled.link.writeSecret, await remote.json(), 'new');
    b.state.offline = true;
    await rename(b, 'From B');
    b.state.offline = false;
    await rename(a, 'From A');
    await a.service.push(id);
    return { store, a, b };
  }

  it('opens a conflict when both changed, and keeps this device on request', async () => {
    const { store, b } = await twoDevicesDiverged();
    expect(await b.service.pull(id)).toBe('conflict');
    expect(b.service.status.get(id)).toBe('conflict');
    const conflict = b.service.conflicts.get(id)!;
    expect(conflict.remote.record.choices.name).toBe('From A');
    expect(conflict.local.choices.name).toBe('From B');
    await b.service.resolve(id, 'local');
    expect(b.service.conflicts.has(id)).toBe(false);
    expect(b.service.status.get(id)).toBe('synced');
    expect((await serverRecord(store, b)).body).toMatchObject({ revision: 3, record: { choices: { name: 'From B' } } });
  });

  it('uses the synced version on request', async () => {
    const { b } = await twoDevicesDiverged();
    expect(await b.service.pull(id)).toBe('conflict');
    await b.service.resolve(id, 'remote');
    const local = await b.storage.load(id);
    expect(local).toMatchObject({ status: 'restored', record: { choices: { name: 'From A' } } });
    expect(b.service.status.get(id)).toBe('synced');
    expect(b.replaced).toEqual(['From A']);
  });

  it('opens a conflict when a push gets 409 and pauses further pushes', async () => {
    const { store, b } = await twoDevicesDiverged();
    await b.service.push(id);
    expect(b.service.status.get(id)).toBe('conflict');
    await b.service.push(id);
    expect((await serverRecord(store, b)).body.record.choices.name).toBe('From A');
  });

  it('removes the link when the server copy is gone', async () => {
    const store = createMemoryStore();
    const a = device(store);
    const notices: string[] = [];
    a.service.onNotice((message) => notices.push(message));
    await a.storage.create(id, draft());
    await a.service.enable(id);
    const link = (await a.storage.getSync(id))!;
    await handleSync(new Request(`http://x/api/sync/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${link.writeSecret}` } }), id, store, () => new Date());
    expect(await a.service.pull(id)).toBe('removed');
    expect(await a.storage.getSync(id)).toBeUndefined();
    expect(notices).toEqual(['Sync stopped: the synced copy was removed. This device keeps its copy.']);
    expect(await a.storage.load(id)).toMatchObject({ status: 'restored' });
  });

  it('goes offline, then pushes on the next pull once the network is back', async () => {
    const store = createMemoryStore();
    const a = device(store);
    await a.storage.create(id, draft());
    await a.service.enable(id);
    a.state.offline = true;
    await rename(a, 'Offline edit');
    await a.service.push(id);
    expect(a.service.status.get(id)).toBe('offline');
    expect(await a.service.pull(id)).toBe('failed');
    a.state.offline = false;
    expect(await a.service.pull(id)).toBe('unchanged');
    expect(a.service.status.get(id)).toBe('synced');
    expect((await serverRecord(store, a)).body.record.choices.name).toBe('Offline edit');
  });

  it('shows unavailable on a 5xx', async () => {
    const a = device(createMemoryStore());
    await a.storage.create(id, draft());
    await a.service.enable(id);
    const broken = createSyncService({ storage: a.storage, client: createSyncClient((async () => new Response('{}', { status: 500 })) as typeof fetch) });
    expect(await broken.pull(id)).toBe('failed');
    expect(broken.status.get(id)).toBe('unavailable');
  });

  it('refuses an unreadable synced record without changing anything local', async () => {
    const store = createMemoryStore();
    const a = device(store);
    await a.storage.create(id, draft('Local'));
    const enabled = await a.service.enable(id);
    if (!enabled.ok) throw new Error('enable');
    const bad = createSyncService({ storage: a.storage, client: createSyncClient((async () => Response.json({ revision: 5, updatedAt: 'x', record: { schemaVersion: 99, id } })) as typeof fetch) });
    const notices: string[] = [];
    bad.onNotice((message) => notices.push(message));
    expect(await bad.pull(id)).toBe('failed');
    expect(bad.status.get(id)).toBe('unavailable');
    expect(notices).toEqual(['The synced copy was saved by a newer version of Cauldron. Reload to update.']);
    expect(await a.storage.load(id)).toMatchObject({ record: { choices: { name: 'Local' } } });
  });

  describe('attach', () => {
    async function remoteFor(store: ObjectStore, name: string) {
      const source = device(store);
      await source.storage.create(id, draft(name));
      const enabled = await source.service.enable(id);
      if (!enabled.ok) throw new Error('enable');
      const response = await handleSync(new Request(`http://x/api/sync/${id}`, { headers: { Authorization: `Bearer ${enabled.link.writeSecret}` } }), id, store, () => new Date());
      return { secret: enabled.link.writeSecret, remote: await response.json() };
    }

    it('creates a missing character', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      expect(await b.service.attach(id, secret, remote, 'new')).toBe('created');
      expect(await b.storage.load(id)).toMatchObject({ status: 'restored', revision: 1 });
    });

    it('links an unlinked local copy that equals the synced one', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      await b.storage.create(id, draft('Hero'));
      expect(await b.service.attach(id, secret, remote, 'unlinked')).toBe('linked');
      expect(await b.storage.getSync(id)).toMatchObject({ serverRevision: 1, syncedLocalRevision: 1 });
    });

    it('opens a conflict for an unlinked local copy that differs', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      await b.storage.create(id, draft('Different'));
      expect(await b.service.attach(id, secret, remote, 'unlinked')).toBe('conflict');
      expect(b.service.status.get(id)).toBe('conflict');
      await b.service.resolve(id, 'remote');
      expect(await b.storage.load(id)).toMatchObject({ record: { choices: { name: 'Hero' } } });
    });

    it('opens the conflict again on the next device session instead of overwriting', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      await b.storage.create(id, draft('Different'));
      await b.service.attach(id, secret, remote, 'unlinked');
      // A fresh service on the same database stands in for the dashboard after the redirect.
      const next = createSyncService({ storage: b.storage, client: createSyncClient(serverFetch(store)) });
      expect(await next.pull(id)).toBe('conflict');
      expect((await serverRecord(store, b)).body.record.choices.name).toBe('Hero');
    });

    it('pulls when the character is already linked', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      await b.service.attach(id, secret, remote, 'new');
      expect(await b.service.attach(id, secret, remote)).toBe('linked');
    });

    it('tells what a link would change', async () => {
      const b = device(createMemoryStore());
      expect(await b.service.inspect(id)).toEqual({ kind: 'new' });
      await b.storage.create(id, draft('Mine'));
      expect(await b.service.inspect(id)).toEqual({ kind: 'unlinked', name: 'Mine' });
      await b.service.enable(id);
      expect(await b.service.inspect(id)).toEqual({ kind: 'linked' });
      const unreadable = createSyncService({ storage: { ...b.storage, load: async () => ({ status: 'recovery', reason: 'x' }) as never }, client: createSyncClient() });
      expect(await unreadable.inspect(id)).toEqual({ kind: 'unreadable' });
    });

    it('adds or connects nothing without the matching answer', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      for (const answer of [undefined, 'unlinked'] as const) {
        expect(await b.service.attach(id, secret, remote, answer)).toBe('unconfirmed');
      }
      expect((await b.storage.load(id)).status).toBe('missing');
      expect(await b.storage.getSync(id)).toBeUndefined();
      await b.storage.create(id, draft('Mine'));
      for (const answer of [undefined, 'new'] as const) {
        expect(await b.service.attach(id, secret, remote, answer)).toBe('unconfirmed');
      }
      expect(await b.storage.getSync(id)).toBeUndefined();
      expect(await b.storage.load(id)).toMatchObject({ record: { choices: { name: 'Mine' } } });
    });

    it('keeps the link of a character that already syncs', async () => {
      const store = createMemoryStore();
      const { secret, remote } = await remoteFor(store, 'Hero');
      const b = device(store);
      await b.service.attach(id, secret, remote, 'new');
      const before = (await b.storage.getSync(id))!;
      expect(await b.service.attach(id, newWriteSecret(), remote)).toBe('linked');
      expect(await b.storage.getSync(id)).toMatchObject({ writeSecret: before.writeSecret, readToken: before.readToken });
    });
  });

  describe('when the limit is reached', () => {
    it('says so when turning sync on', async () => {
      const a = device(createMemoryStore(), { offline: false, busy: true });
      await a.storage.create(id, draft());
      expect(await a.service.enable(id)).toEqual({ ok: false, message: busyMessage });
      expect(await a.storage.getSync(id)).toBeUndefined();
    });

    it('says so when turning sync off, and keeps the link', async () => {
      const a = device(createMemoryStore());
      await a.storage.create(id, draft());
      await a.service.enable(id);
      a.state.busy = true;
      expect(await a.service.deleteRemote(id)).toEqual({ ok: false, message: busyMessage });
      expect(await a.service.stop(id)).toEqual({ ok: false, message: busyMessage });
      expect(await a.storage.getSync(id)).toBeDefined();
    });

    it('says so when resolving a conflict, which stays open', async () => {
      const { b } = await twoDevicesDiverged();
      await b.service.pull(id);
      const notices: string[] = [];
      b.service.onNotice((message) => notices.push(message));
      b.state.busy = true;
      await b.service.resolve(id, 'local');
      expect(notices).toEqual([busyMessage]);
      expect(b.service.conflicts.has(id)).toBe(true);
    });

    it('keeps the change on the device and stores it later', async () => {
      const store = createMemoryStore();
      const a = device(store, { offline: false }, 3_600_000);
      await a.storage.create(id, draft());
      await a.service.enable(id);
      a.state.busy = true;
      await rename(a, 'Later');
      await a.service.push(id);
      expect(a.service.status.get(id)).toBe('unavailable');
      expect(await a.storage.getSync(id)).toBeDefined();
      expect(await a.storage.load(id)).toMatchObject({ record: { choices: { name: 'Later' } } });
      a.state.busy = false;
      await a.service.push(id);
      expect((await serverRecord(store, a)).body.record.choices.name).toBe('Later');
    });
  });

  it('stops syncing by deleting the server copy and the link', async () => {
    const store = createMemoryStore();
    const a = device(store);
    await a.storage.create(id, draft());
    await a.service.enable(id);
    const link = (await a.storage.getSync(id))!;
    expect(await a.service.stop(id)).toEqual({ ok: true });
    expect(await a.storage.getSync(id)).toBeUndefined();
    const response = await handleSync(new Request(`http://x/api/sync/${id}`, { headers: { Authorization: `Bearer ${link.writeSecret}` } }), id, store, () => new Date());
    expect(response.status).toBe(404);
  });

  it('keeps the link when stopping fails', async () => {
    const a = device(createMemoryStore());
    await a.storage.create(id, draft());
    await a.service.enable(id);
    a.state.offline = true;
    expect(await a.service.stop(id)).toMatchObject({ ok: false });
    expect(await a.storage.getSync(id)).toBeDefined();
  });
});
