import { describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { coreCatalog } from '../src/catalog/core';
import type { AbilityRoll } from '../src/engine/ability-generation';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { createCharacterStorage } from '../src/storage/character-storage';

const draft = (): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
  name: 'Draft', raceId: '', classId: '',
  baseScores: { str: 14, dex: null, con: 12, int: 14, wis: 10, cha: 8 },
  skillRanks: {}, picks: {},
});
const versions = { rulesetVersion: 'pf1e:level-1:2', sourceVersions: { core: '1.0.0' } };
// Independently constructed from the shipped v1 wire format, never the current draft helper.
const legacyRecord = () => ({
  schemaVersion: 1, id: 'original-character',
  rulesetVersion: 'pf1e:level-1:1', sourceVersions: { core: '1.0.0' },
  choices: {
    name: 'Legacy hero', raceId: 'human', classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 14, wis: 10, cha: 8 },
    racialAbility: 'str', favoredBonus: 'hp', skillRanks: { climb: 1, missingSkill: 2 },
    feats: { 'level-one': 'improved-initiative', 'human-bonus': 'missing-feat', 'fighter-bonus:2': '' } as Record<string, string>,
    bonusLanguages: ['dwarven', 'missing-language'],
  },
});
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

async function readRaw(indexedDB: IDBFactory): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open('featforge', 1);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction('characters', 'readonly');
      const request = tx.objectStore('characters').get('current');
      tx.oncomplete = () => resolve(request.result);
    });
  } finally { db.close(); }
}

describe('local character storage', () => {
  it('decodes the actual v1 record without replacing identity or writing until an edit', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    await seed(indexedDB, original);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const store = make();
    const loaded = await store.load();
    expect(loaded.status).toBe('restored');
    expect(put).not.toHaveBeenCalled();
    if (loaded.status !== 'restored') throw new Error('Expected migrated record');
    expect(loaded.record).toEqual({
      schemaVersion: 3, id: original.id, ...versions,
      choices: {
        alignment: '', hair: '', height: '', age: '', eyes: '', weight: '',
        generation: { method: 'manual' }, creationStep: null,
        name: original.choices.name, raceId: 'human', classId: 'fighter',
        baseScores: original.choices.baseScores, skillRanks: original.choices.skillRanks,
        picks: {
          'human-adjustment': ['racial-str'], 'favored-benefit': ['favored-hp'],
          'bonus-languages': ['dwarven', 'missing-language'],
          'level-one': ['improved-initiative'], 'human-bonus': ['missing-feat'], 'fighter-bonus:2': [],
        },
      },
    });
    put.mockImplementationOnce(() => { throw new DOMException('Quota exhausted', 'QuotaExceededError'); });
    expect((await store.save({ ...loaded.record.choices, name: 'Edited' })).ok).toBe(false);
    expect(await readRaw(indexedDB)).toEqual(original);
    const saved = await store.save({ ...loaded.record.choices, name: 'Edited' });
    expect(saved.ok).toBe(true);
    expect(saved.ok && saved.record.id).toBe(original.id);
    expect(await readRaw(indexedDB)).toEqual(saved.ok && saved.record);
    put.mockRestore();
  });

  it('migrates empty selections and retains inactive unknown slot keys', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    Object.assign(original.choices, { raceId: '', classId: '', racialAbility: '', favoredBonus: '', bonusLanguages: [], feats: { 'unknown-slot': 'unknown-option' } });
    await seed(indexedDB, original);
    const loaded = await make().load();
    expect(loaded.status === 'restored' && loaded.record.choices.picks).toEqual({
      'human-adjustment': [], 'favored-benefit': [], 'bonus-languages': [], 'unknown-slot': ['unknown-option'],
    });
  });

  it.each([
    { rulesetVersion: 'pf1e:level-1:0' },
    { sourceVersions: { core: '0.9.0' } },
    { sourceVersions: { core: '1.0.0', extra: '1.0.0' } },
    { choices: { ...legacyRecord().choices, favoredBonus: 'unknown' } },
  ])('preserves unsupported or ambiguous predecessors', async (override) => {
    const { make, indexedDB } = setup();
    const original = { ...legacyRecord(), ...override };
    await seed(indexedDB, original);
    const store = make();
    expect((await store.load()).status).toBe('recovery');
    expect((await store.save(draft())).ok).toBe(false);
    expect(await readRaw(indexedDB)).toEqual(original);
  });

  it('retains colliding legacy feat keys under unique unknown slots without overwriting any picks', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    original.choices.feats = {
      'human-adjustment': 'valuable-feat', 'legacy-feat:human-adjustment': 'other-feat',
      'favored-benefit': 'third-feat', 'bonus-languages': 'fourth-feat',
    };
    Object.defineProperty(original.choices.feats, '__proto__', { value: 'prototype-feat', enumerable: true });
    await seed(indexedDB, original);
    const loaded = await make().load();
    expect(loaded.status).toBe('restored');
    expect(loaded.status === 'restored' && loaded.record.choices.picks).toEqual(JSON.parse(JSON.stringify({
      'human-adjustment': ['racial-str'], 'favored-benefit': ['favored-hp'],
      'bonus-languages': ['dwarven', 'missing-language'],
      'legacy-feat:legacy-feat:human-adjustment': ['valuable-feat'],
      'legacy-feat:human-adjustment': ['other-feat'],
      'legacy-feat:favored-benefit': ['third-feat'], 'legacy-feat:bonus-languages': ['fourth-feat'],
      ...JSON.parse('{"__proto__":["prototype-feat"]}'),
    })));
  });

  it('migrates the exact Core predecessor into a build with an additional bundled source', async () => {
    const indexedDB = new IDBFactory();
    const original = legacyRecord();
    await seed(indexedDB, original);
    const sourceVersions = { ...versions.sourceVersions, 'test-training': '1.0.0' };
    const store = createCharacterStorage({ ...versions, sourceVersions, indexedDB });
    const loaded = await store.load();
    expect(loaded.status).toBe('restored');
    if (loaded.status !== 'restored') throw new Error('Expected migrated record');
    expect(await readRaw(indexedDB)).toEqual(original);
    expect((await store.save(loaded.record.choices)).ok).toBe(true);
    expect(await readRaw(indexedDB)).toMatchObject({ schemaVersion: 3, id: original.id, sourceVersions });
  });

  it('does not migrate v1 data into an unrelated target ruleset or source set', async () => {
    const indexedDB = new IDBFactory();
    await seed(indexedDB, legacyRecord());
    for (const target of [
      { ...versions, rulesetVersion: 'unrelated' },
      { ...versions, sourceVersions: { core: '2.0.0' } },
    ]) {
      expect((await createCharacterStorage({ ...target, indexedDB }).load()).status).toBe('recovery');
    }
  });

  it('blocks a stale original v1 tab after an ordinary edit upgrades the record', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    await seed(indexedDB, original);
    const oldTabSnapshot = await readRaw(indexedDB) as ReturnType<typeof legacyRecord>;
    const store = make();
    const loaded = await store.load();
    expect(loaded.status).toBe('restored');
    if (loaded.status !== 'restored') throw new Error('Expected migrated record');
    const saved = await store.save(loaded.record.choices);
    expect(saved.ok).toBe(true);
    // Freeze the shipped v1 client's compatibility/compare conditions independently
    // of the new decoder. Its old schema gate must refuse the upgraded record.
    const current = await readRaw(indexedDB) as ReturnType<typeof legacyRecord>;
    const oldTabCanWrite = current.schemaVersion === 1 && current.id === oldTabSnapshot.id
      && current.rulesetVersion === oldTabSnapshot.rulesetVersion
      && Object.keys(current.sourceVersions).length === Object.keys(oldTabSnapshot.sourceVersions).length
      && Object.entries(oldTabSnapshot.sourceVersions).every(([id, version]) => current.sourceVersions[id as 'core'] === version);
    expect(oldTabCanWrite).toBe(false);
    expect(await readRaw(indexedDB)).toEqual(saved.ok && saved.record);
  });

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
    expect(loaded.record).toMatchObject({ schemaVersion: 3, ...versions, choices: draft() });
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


function rollingDraft(): CharacterChoices {
  return {
    ...draft(), hair: 'Black', height: '173 cm', alignment: 'Neutral', creationStep: 'languages',
    baseScores: { str: 14, dex: null, con: null, int: null, wis: null, cha: null },
    generation: {
      method: 'roll',
      rolls: Array.from({ length: 6 }, (_, index): AbilityRoll => ({ id: `r${index}`, dice: [1, 6, 6, 2], total: 14 })),
      assignments: { str: 'r0', dex: null, con: null, int: null, wis: null, cha: null },
    },
  };
}

describe('schema 3 compatibility', () => {
  it.each([1, 2])('keeps a complete manual character complete after migrating schema %s', async (schemaVersion) => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    Object.assign(original.choices, { skillRanks: { climb: 1, ride: 1, survival: 1, swim: 1, perception: 1 } });
    original.choices.feats = { 'level-one': 'toughness', 'human-bonus': 'iron-will', 'fighter-bonus': 'improved-initiative' };
    original.choices.bonusLanguages = ['dwarven', 'orc'];
    const wire = schemaVersion === 1 ? original : {
      schemaVersion: 2, id: original.id, ...versions,
      choices: {
        name: original.choices.name, raceId: 'human', classId: 'fighter',
        baseScores: original.choices.baseScores, skillRanks: original.choices.skillRanks,
        picks: {
          'human-adjustment': ['racial-str'], 'favored-benefit': ['favored-hp'], 'bonus-languages': ['dwarven', 'orc'],
          'level-one': ['toughness'], 'human-bonus': ['iron-will'], 'fighter-bonus': ['improved-initiative'],
        },
      },
    };
    await seed(indexedDB, wire);
    const loaded = await make().load();
    if (loaded.status !== 'restored') throw new Error('Expected migrated character');
    expect(loaded.record.choices.generation).toEqual({ method: 'manual' });
    expect(evaluateCharacter(coreCatalog, loaded.record.choices).issues).toEqual([]);
    expect(await readRaw(indexedDB)).toEqual(wire);
  });

  it('captures nested roll assignments and checkpoint before queued writes run', async () => {
    const { make } = setup();
    const store = make();
    const choices = rollingDraft();
    const snapshot = structuredClone(choices);
    const saved = store.save(choices);
    if (choices.generation.method !== 'roll') throw new Error('Expected rolled draft');
    choices.creationStep = 'class';
    choices.generation.assignments.str = 'r1';
    choices.generation.rolls[0].dice[0] = 2;
    expect((await saved).ok).toBe(true);
    const loaded = await make().load();
    expect(loaded.status === 'restored' && loaded.record.choices).toEqual(snapshot);
  });

  it.each([null, 13])('restores v2 manual values without touching the observed record (%s)', async (dex) => {
    const { make, indexedDB } = setup();
    const original = {
      schemaVersion: 2, id: 'v2-hero', ...versions,
      choices: {
        name: 'Prior hero', raceId: 'human', classId: 'fighter', baseScores: { ...draft().baseScores, dex },
        picks: { 'unknown-slot': ['unknown-pick'] }, skillRanks: { 'unknown-skill': 1 },
      },
    };
    await seed(indexedDB, original);
    const first = make();
    const stale = make();
    const loaded = await first.load();
    await stale.load();
    if (loaded.status !== 'restored') throw new Error('Expected v2 migration');
    expect(loaded.record.choices).toMatchObject({
      ...original.choices, generation: { method: 'manual' }, creationStep: null, alignment: '', hair: '',
    });
    expect(await readRaw(indexedDB)).toEqual(original);
    expect((await first.save(loaded.record.choices)).ok).toBe(true);
    expect(await readRaw(indexedDB)).toMatchObject({ schemaVersion: 3, id: 'v2-hero' });
    expect(await stale.save(loaded.record.choices)).toMatchObject({ ok: false, message: expect.stringContaining('Another tab') });
  });

  it('round trips partially assigned rolls, identity, and checkpoint without randomness', async () => {
    const { make } = setup();
    const choices = rollingDraft();
    expect((await make().save(choices)).ok).toBe(true);
    const loaded = await make().load();
    expect(loaded.status === 'restored' && loaded.record.choices).toEqual(choices);
  });

  it.each([
    { generation: { method: 'point-buy', budget: 17 } },
    { generation: { method: 'point-buy', budget: 15 } },
    { generation: { method: 'roll', rolls: [], assignments: {} } },
    { creationStep: 'unknown' },
    { alignment: 'True Neutral' },
    { hair: 42 },
  ])('preserves malformed new fields for recovery', async (override) => {
    const { make, indexedDB } = setup();
    const record = { schemaVersion: 3, id: 'broken', ...versions, choices: { ...draft(), ...override } };
    await seed(indexedDB, record);
    expect((await make().load()).status).toBe('recovery');
    expect(await readRaw(indexedDB)).toEqual(record);
  });
});
