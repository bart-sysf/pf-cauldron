import { describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createCharacterStorage } from '../src/storage/character-storage';
import type { CharacterChoices } from '../src/engine/character';

const draft = (): CharacterChoices => ({
  name: 'Draft', raceId: '', classId: '',
  baseScores: { str: 14, dex: null, con: 12, int: 14, wis: 10, cha: 8 },
  racialAbility: '', favoredBonus: '', skillRanks: {}, feats: {}, bonusLanguages: [],
});
const versions = { rulesetVersion: 'pf1e-level1-v1', sourceVersions: { core: '1' } };
function setup() {
  const indexedDB = new IDBFactory();
  return { indexedDB, make: () => createCharacterStorage({ ...versions, indexedDB }) };
}
async function seed(indexedDB: IDBFactory, value: unknown) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('featforge', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('characters');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('characters', 'readwrite');
    tx.objectStore('characters').put(value, 'current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe('local character storage', () => {
  it('restores editable incomplete choices and persisted versions', async () => {
    const { make } = setup();
    const store = make();
    expect(await store.load()).toEqual({ status: 'empty' });
    const saved = await store.save(draft());
    expect(saved.ok).toBe(true);
    const loaded = await make().load();
    expect(loaded.status).toBe('restored');
    if (loaded.status !== 'restored' || !saved.ok) throw new Error('Expected record');
    expect(loaded.record).toEqual(saved.record);
    expect(loaded.record).toMatchObject({ schemaVersion: 1, ...versions, choices: draft() });
  });

  it('serializes autosaves and snapshots inputs at call time', async () => {
    const { make } = setup();
    const store = make();
    const choices = draft();
    const first = store.save(choices);
    choices.name = 'Newest';
    const second = store.save(choices);
    choices.name = 'Not submitted';
    const [a, b] = await Promise.all([first, second]);
    expect(a.ok && b.ok && a.record.id === b.record.id).toBe(true);
    const loaded = await make().load();
    expect(loaded.status === 'restored' && loaded.record.choices.name).toBe('Newest');
  });

  it.each([
    { schemaVersion: 99, important: 'future data' },
    { schemaVersion: 1, choices: { name: 'broken' } },
    { schemaVersion: 1, id: 'old', ...versions, sourceVersions: { core: '0' }, choices: draft() },
  ])('preserves unreadable or incompatible records until confirmed replacement', async (record) => {
    const { make, indexedDB } = setup();
    await seed(indexedDB, record);
    const store = make();
    expect((await store.load()).status).toBe('recovery');
    expect((await store.save(draft())).ok).toBe(false);
    expect((await store.replace(draft(), false)).ok).toBe(false);
    expect((await make().load()).status).toBe('recovery');
    expect((await store.replace(draft(), true)).ok).toBe(true);
    expect((await make().load()).status).toBe('restored');
  });

  it('requires confirmation to replace an existing valid character', async () => {
    const { make } = setup();
    const store = make();
    const original = await store.save(draft());
    expect((await store.replace({ ...draft(), name: 'Replacement' }, false)).ok).toBe(false);
    const saved = await store.replace({ ...draft(), name: 'Replacement' }, true);
    expect(original.ok && saved.ok && original.record.id !== saved.record.id).toBe(true);
  });

  it('catches unavailable storage and keeps caller inputs intact', async () => {
    const unavailable = { open() { throw new Error('Storage denied'); } } as unknown as IDBFactory;
    const store = createCharacterStorage({ ...versions, indexedDB: unavailable });
    const choices = draft();
    expect(await store.load()).toMatchObject({ status: 'error' });
    expect(await store.save(choices)).toMatchObject({ ok: false });
    expect(choices).toEqual(draft());
  });

  it('reports a write failure and retries without losing the last successful record', async () => {
    const { make } = setup();
    const store = make();
    const first = await store.save(draft());
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    put.mockImplementationOnce(() => { throw new DOMException('Quota exhausted', 'QuotaExceededError'); });
    const updated = { ...draft(), name: 'Unsaved edit' };
    expect(await store.save(updated)).toMatchObject({ ok: false, message: expect.stringContaining('not saved') });
    const existing = await make().load();
    expect(existing.status === 'restored' && existing.record.choices.name).toBe('Draft');
    const retried = await store.save(updated);
    expect(first.ok && retried.ok && first.record.id === retried.record.id).toBe(true);
    const restored = await make().load();
    expect(restored.status === 'restored' && restored.record.choices.name).toBe('Unsaved edit');
  });

  it('retries a transient load failure before deciding whether writing is safe', async () => {
    const { make, indexedDB } = setup();
    await seed(indexedDB, { schemaVersion: 99, valuable: 'preserve this' });
    const open = vi.spyOn(indexedDB, 'open');
    open.mockImplementationOnce(() => { throw new Error('Temporary storage failure'); });
    const store = make();
    expect((await store.load()).status).toBe('error');
    expect((await store.save(draft())).ok).toBe(false);
    expect((await make().load()).status).toBe('recovery');
  });

  it('allows only one of two tabs that both observed an empty database to create a draft', async () => {
    const { make } = setup();
    const firstTab = make();
    const secondTab = make();
    await Promise.all([firstTab.load(), secondTab.load()]);
    const results = await Promise.all([
      firstTab.save({ ...draft(), name: 'First tab' }),
      secondTab.save({ ...draft(), name: 'Second tab' }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ ok: false, message: expect.stringContaining('Another tab') });
    const saved = await make().load();
    const winner = results.find((result) => result.ok);
    expect(saved.status === 'restored' && saved.record).toEqual(winner?.ok && winner.record);
  });

  it('prevents a stale tab from resurrecting a character replaced in another tab', async () => {
    const { make } = setup();
    const firstTab = make();
    await firstTab.save(draft());
    const staleTab = make();
    await staleTab.load();
    const replacement = await firstTab.replace({ ...draft(), name: 'Replacement' }, true);
    expect(await staleTab.save({ ...draft(), name: 'Stale edit' })).toMatchObject({ ok: false, message: expect.stringContaining('Another tab') });
    const saved = await make().load();
    expect(saved.status === 'restored' && saved.record).toEqual(replacement.ok && replacement.record);
  });

  it('protects an incompatible record inserted after the tab loaded', async () => {
    const { make, indexedDB } = setup();
    const store = make();
    await store.load();
    await seed(indexedDB, { schemaVersion: 99, valuable: 'future data' });
    expect(await store.save(draft())).toMatchObject({ ok: false, message: expect.stringContaining('Another tab') });
    expect((await make().load()).status).toBe('recovery');
  });

  it.each([12.5, 2, 19])('preserves an unfinished finite score %s for evaluator correction', async (str) => {
    const { make } = setup();
    const choices = { ...draft(), baseScores: { ...draft().baseScores, str } };
    expect((await make().save(choices)).ok).toBe(true);
    const restored = await make().load();
    expect(restored.status === 'restored' && restored.record.choices).toEqual(choices);
  });

  it.each([NaN, Infinity, -Infinity])('rejects a nonfinite score %s before writing', async (str) => {
    const { make } = setup();
    const choices = { ...draft(), baseScores: { ...draft().baseScores, str } };
    expect((await make().save(choices)).ok).toBe(false);
    expect(await make().load()).toEqual({ status: 'empty' });
  });

  it('rejects malformed choices before writing', async () => {
    const { make } = setup();
    const store = make();
    const choices = { ...draft(), skillRanks: { climb: -1 } };
    expect((await store.save(choices)).ok).toBe(false);
    expect(await make().load()).toEqual({ status: 'empty' });
  });
});
