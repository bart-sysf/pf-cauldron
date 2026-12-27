import type { CharacterRecord, SyncLink, createCharacterStorage } from '../storage/character-storage';
import { newWriteSecret, readTokenFor } from './tokens';
import { busyMessage, type SyncClient, type SyncResponse } from './sync-client';

type Storage = ReturnType<typeof createCharacterStorage>;
export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'conflict' | 'unavailable';
export interface RemoteVersion { revision: number; updatedAt: string; record: CharacterRecord }
export interface SyncConflict { local: CharacterRecord; localSavedAt: string | null; remote: RemoteVersion }
export type PullResult = 'unchanged' | 'replaced' | 'conflict' | 'removed' | 'failed';
/** What opening an edit link would do with the character on this device. */
export type LinkTarget = { kind: 'new' } | { kind: 'unlinked'; name: string } | { kind: 'linked' } | { kind: 'unreadable' };

export const newerVersionMessage = 'The synced copy was saved by a newer version of Cauldron. Reload to update.';
export const removedMessage = 'Sync stopped: the synced copy was removed. This device keeps its copy.';

interface Options {
  storage: Storage;
  client: SyncClient;
  now?: () => Date;
  debounceMs?: number;
  reactiveMap?: <K, V>() => Map<K, V>;
}

export function createSyncService({ storage, client, now = () => new Date(), debounceMs = 1500, reactiveMap = <K, V>() => new Map<K, V>() }: Options) {
  const status = reactiveMap<string, SyncStatus>();
  const conflicts = reactiveMap<string, SyncConflict>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const running = new Set<string>();
  const again = new Set<string>();
  const suppressed = new Set<string>();
  const localSavedAt = new Map<string, string>();
  let replacedHandler: (id: string, name: string) => void = () => {};
  let noticeHandler: (message: string) => void = () => {};

  const stamp = () => now().toISOString();
  const failureStatus = (response: SyncResponse): SyncStatus => (response.kind === 'offline' ? 'offline' : 'unavailable');

  async function stored(id: string) {
    const loaded = await storage.load(id);
    return loaded.status === 'restored' ? loaded : undefined;
  }
  const isDirty = (link: SyncLink, revision: number) => revision !== link.syncedLocalRevision;

  function openConflict(id: string, local: CharacterRecord, remote: RemoteVersion) {
    conflicts.set(id, { local, localSavedAt: localSavedAt.get(id) ?? null, remote });
    status.set(id, 'conflict');
  }
  function readRemote(id: string, body: any): RemoteVersion | undefined {
    const record = storage.readRecord(body?.record);
    if (!record || record.id !== id || !Number.isSafeInteger(body?.revision)) {
      status.set(id, 'unavailable');
      noticeHandler(newerVersionMessage);
      return undefined;
    }
    return { revision: body.revision, updatedAt: String(body.updatedAt ?? ''), record };
  }
  async function dropLink(id: string) {
    await storage.removeSync(id);
    status.delete(id);
    conflicts.delete(id);
    const timer = timers.get(id);
    if (timer) clearTimeout(timer);
    timers.delete(id);
    noticeHandler(removedMessage);
  }
  async function replaceLocal(id: string, remote: RemoteVersion, link: SyncLink): Promise<boolean> {
    suppressed.add(id);
    try {
      const result = await storage.replaceFromSync(id, remote.record);
      if (!result.ok) { status.set(id, 'unavailable'); return false; }
      await storage.putSync({ ...link, serverRevision: remote.revision, syncedLocalRevision: result.revision, lastSyncedAt: stamp() });
      conflicts.delete(id);
      status.set(id, 'synced');
      replacedHandler(id, remote.record.choices.name);
      return true;
    } finally {
      suppressed.delete(id);
    }
  }

  async function push(id: string): Promise<void> {
    if (running.has(id)) { again.add(id); return; }
    running.add(id);
    try {
      do {
        again.delete(id);
        const link = await storage.getSync(id);
        if (!link || conflicts.has(id)) return;
        const local = await stored(id);
        if (!local) return;
        if (!isDirty(link, local.revision)) { status.set(id, 'synced'); continue; }
        status.set(id, 'syncing');
        const response = await client.put(id, link.writeSecret, link.serverRevision, local.record);
        if (response.kind === 'ok') {
          // Stop syncing or a delete may have removed the link meanwhile; don't bring it back.
          if (!(await storage.getSync(id))) return;
          await storage.putSync({ ...link, serverRevision: response.body.revision, syncedLocalRevision: local.revision, lastSyncedAt: stamp() });
          status.set(id, again.has(id) ? 'syncing' : 'synced');
        } else if (response.kind === 'http' && response.status === 409) {
          const remote = readRemote(id, response.body);
          if (remote) openConflict(id, local.record, remote);
          return;
        } else if (response.kind === 'http' && response.status === 404) {
          await dropLink(id);
          return;
        } else {
          status.set(id, failureStatus(response));
          if (response.kind === 'http' && response.status === 413) noticeHandler('This character is too large to sync.');
          return;
        }
      } while (again.has(id));
    } finally {
      running.delete(id);
    }
  }

  async function schedule(id: string) {
    if (!(await storage.getSync(id))) return;
    if (!conflicts.has(id)) status.set(id, 'syncing');
    if (running.has(id)) { again.add(id); return; }
    const previous = timers.get(id);
    if (previous) clearTimeout(previous);
    timers.set(id, setTimeout(() => { timers.delete(id); void push(id); }, debounceMs));
  }

  const service = {
    status,
    conflicts,
    onReplaced(handler: (id: string, name: string) => void) { replacedHandler = handler; },
    onNotice(handler: (message: string) => void) { noticeHandler = handler; },

    async enable(id: string): Promise<{ ok: true; link: SyncLink } | { ok: false; message: string }> {
      const local = await stored(id);
      if (!local) return { ok: false, message: 'Sync failed. Try again.' };
      const writeSecret = newWriteSecret();
      const response = await client.put(id, writeSecret, 0, local.record);
      if (response.kind === 'offline') return { ok: false, message: "You're offline. Connect to turn on sync." };
      if (response.kind === 'http' && response.status === 503) return { ok: false, message: "Sync isn't available on this server." };
      if (response.kind === 'http' && response.status === 429) return { ok: false, message: busyMessage };
      if (response.kind !== 'ok') return { ok: false, message: 'Sync failed. Try again.' };
      const link: SyncLink = {
        id, writeSecret, readToken: await readTokenFor(writeSecret),
        serverRevision: response.body.revision, syncedLocalRevision: local.revision, lastSyncedAt: stamp(),
      };
      await storage.putSync(link);
      status.set(id, 'synced');
      return { ok: true, link };
    },

    committed(id: string, _revision: number): void {
      if (suppressed.has(id)) return;
      localSavedAt.set(id, stamp());
      void schedule(id);
    },

    push,

    async pull(id: string): Promise<PullResult> {
      const first = await storage.getSync(id);
      if (!first || running.has(id) || conflicts.has(id)) return 'unchanged';
      const response = await client.get(id, first.writeSecret);
      // Decide from what is stored now: a save or push may have happened during the request.
      if (running.has(id) || conflicts.has(id)) return 'unchanged';
      const link = await storage.getSync(id);
      const local = await stored(id);
      if (!link || !local) return 'failed';
      if (response.kind === 'http' && response.status === 404) { await dropLink(id); return 'removed'; }
      if (response.kind !== 'ok') { status.set(id, failureStatus(response)); return 'failed'; }
      const remote = readRemote(id, response.body);
      if (!remote) return 'failed';
      const dirty = isDirty(link, local.revision);
      if (remote.revision <= link.serverRevision) {
        if (dirty) await push(id);
        else {
          await storage.putSync({ ...link, lastSyncedAt: stamp() });
          status.set(id, 'synced');
        }
        return 'unchanged';
      }
      if (dirty) { openConflict(id, local.record, remote); return 'conflict'; }
      return (await replaceLocal(id, remote, link)) ? 'replaced' : 'failed';
    },

    async resolve(id: string, keep: 'remote' | 'local'): Promise<void> {
      const conflict = conflicts.get(id);
      const link = await storage.getSync(id);
      if (!conflict || !link) return;
      if (keep === 'remote') { await replaceLocal(id, conflict.remote, link); return; }
      const local = await stored(id);
      if (!local) return;
      status.set(id, 'syncing');
      const response = await client.put(id, link.writeSecret, conflict.remote.revision, local.record);
      if (response.kind === 'ok') {
        await storage.putSync({ ...link, serverRevision: response.body.revision, syncedLocalRevision: local.revision, lastSyncedAt: stamp() });
        conflicts.delete(id);
        status.set(id, 'synced');
      } else if (response.kind === 'http' && response.status === 409) {
        const remote = readRemote(id, response.body);
        if (remote) openConflict(id, local.record, remote);
      } else if (response.kind === 'http' && response.status === 404) {
        await dropLink(id);
      } else {
        status.set(id, 'conflict');
        noticeHandler(response.kind === 'offline' ? "You're offline. Connect and try again." : response.status === 429 ? busyMessage : 'Sync failed. Try again.');
      }
    },

    async inspect(id: string): Promise<LinkTarget> {
      const loaded = await storage.load(id);
      if (loaded.status === 'missing') return { kind: 'new' };
      if (loaded.status !== 'restored') return { kind: 'unreadable' };
      if (await storage.getSync(id)) return { kind: 'linked' };
      return { kind: 'unlinked', name: loaded.record.choices.name };
    },

    /** Adds or connects a character only when `confirmed` says that the person agreed to exactly that. */
    async attach(id: string, secret: string, remote: { revision: number; updatedAt?: string; record: CharacterRecord }, confirmed?: 'new' | 'unlinked'): Promise<'created' | 'linked' | 'conflict' | 'unconfirmed'> {
      const readToken = await readTokenFor(secret);
      const loaded = await storage.load(id);
      const version: RemoteVersion = { revision: remote.revision, updatedAt: remote.updatedAt ?? '', record: remote.record };
      if (loaded.status === 'missing') {
        if (confirmed !== 'new') return 'unconfirmed';
        suppressed.add(id);
        try {
          const result = await storage.replaceFromSync(id, remote.record);
          if (!result.ok) throw new Error(result.message);
          await storage.putSync({ id, writeSecret: secret, readToken, serverRevision: remote.revision, syncedLocalRevision: result.revision, lastSyncedAt: stamp() });
        } finally {
          suppressed.delete(id);
        }
        status.set(id, 'synced');
        return 'created';
      }
      if (loaded.status !== 'restored') throw new Error('The local copy of this character cannot be read.');
      if (await storage.getSync(id)) return (await service.pull(id)) === 'conflict' ? 'conflict' : 'linked';
      if (confirmed !== 'unlinked') return 'unconfirmed';
      const equal = JSON.stringify(loaded.record.choices) === JSON.stringify(remote.record.choices);
      const link: SyncLink = {
        id, writeSecret: secret, readToken,
        // Different content: stay one revision behind so the next pull on this device opens the conflict.
        serverRevision: equal ? remote.revision : remote.revision - 1,
        syncedLocalRevision: equal ? loaded.revision : 0, lastSyncedAt: equal ? stamp() : null,
      };
      await storage.putSync(link);
      if (equal) { status.set(id, 'synced'); return 'linked'; }
      openConflict(id, loaded.record, version);
      return 'conflict';
    },

    /** Deletes the server copy only. The local link goes with the record or with stop(). */
    async deleteRemote(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
      const link = await storage.getSync(id);
      if (!link) return { ok: true };
      const response = await client.remove(id, link.writeSecret);
      if (response.kind === 'ok') return { ok: true };
      return { ok: false, message: response.kind === 'offline' ? "You're offline. Connect and try again." : response.status === 429 ? busyMessage : 'Sync failed. Try again.' };
    },

    async stop(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
      const result = await service.deleteRemote(id);
      if (!result.ok) return result;
      await storage.removeSync(id);
      status.delete(id);
      conflicts.delete(id);
      const timer = timers.get(id);
      if (timer) clearTimeout(timer);
      timers.delete(id);
      return { ok: true };
    },
  };
  return service;
}

export type SyncService = ReturnType<typeof createSyncService>;
