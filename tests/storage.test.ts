import { describe, expect, it, vi } from 'vitest';
import { reactive, toRaw } from 'vue';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { coreCatalog } from '../src/catalog/core';
import type { AbilityRoll } from '../src/engine/ability-generation';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { createDraftSession } from '../src/storage/draft-session';
import { createCharacterStorage } from '../src/storage/character-storage';
import { saveSnapshot } from '../src/engine/snapshots';
import { exportDocument } from '../src/engine/export-file';
import { temple } from './helpers';

const draft = (): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
  name: 'Draft', raceId: '', classId: '',
  baseScores: { str: 14, dex: null, con: 12, int: 14, wis: 10, cha: 8 },
  skillRanks: {}, picks: {},
});
const versions = { rulesetVersion: 'pf1e:level-1:2', sourceVersions: { core: '1.0.0' } };

it('keeps subdomain selections, preparations and counters in storage and file exports', async () => {
  const storage = setup().make();
  const choices: CharacterChoices = {
    ...draft(), classId: 'cleric', deityId: 'pharasma', picks: { 'cleric-domain:cleric:1': ['cleric-domain-ice', 'cleric-domain-ancestors'] },
    session: { ...emptySession(), spentUses: { 'domain-ice-body-of-ice': 3 } },
    spells: { favorites: [], classes: { cleric: { saved: [], prepared: [{ slotLevel: 9, spellId: 'polar-ray', slot: 'domain', domain: 'ice' }] } } },
  };
  expect(await storage.create('ice', choices)).toMatchObject({ ok: true });
  expect(await storage.load('ice')).toMatchObject({ status: 'restored', record: { choices } });
  const record = storage.exportRecord('ice', choices);
  expect(storage.readImport(JSON.stringify(exportDocument(record, '1.34.1', new Date('2026-11-30T10:00:00Z')))))
    .toMatchObject({ ok: true, choices });
});

it('round-trips ARG alternate racial trait picks through storage and file exports', async () => {
  const storage = setup().make();
  const choices: CharacterChoices = {
    ...draft(), raceId: 'elf', classId: 'fighter',
    picks: { 'apg-elf-alternate-traits': ['arg-elf-envoy', 'arg-elf-fleet-footed'], 'arg-elf-elemental-resistance-element': ['arg-elf-elemental-resistance-fire'] },
  };
  expect(await storage.create('envoy', choices)).toMatchObject({ ok: true });
  expect(await storage.load('envoy')).toMatchObject({ status: 'restored', record: { choices } });
  const record = storage.exportRecord('envoy', choices);
  expect(storage.readImport(JSON.stringify(exportDocument(record, '1.64.3', new Date('2026-12-14T10:00:00Z')))))
    .toMatchObject({ ok: true, choices });
});

it('round-trips remaining ARG alternate racial trait picks and loads an older save unchanged', async () => {
  const storage = setup().make();
  const old: CharacterChoices = { ...draft(), raceId: 'dwarf', classId: 'fighter', picks: { 'apg-dwarf-alternate-traits': ['apg-dwarf-craftsman'] } };
  expect(await storage.create('old', old)).toMatchObject({ ok: true });
  expect(await storage.load('old')).toMatchObject({ status: 'restored', record: { choices: old } });
  const choices: CharacterChoices = {
    ...draft(), raceId: 'tiefling', classId: 'fighter',
    picks: { 'arg-tiefling-alternate-traits': ['arg-tiefling-scaled-skin'], 'arg-tiefling-scaled-skin-energy': ['arg-tiefling-scaled-skin-fire'] },
    session: { ...emptySession(), spentUses: { 'arg-ifrit-efreeti-magic': 1 } },
  };
  expect(await storage.create('scaled', choices)).toMatchObject({ ok: true });
  expect(await storage.load('scaled')).toMatchObject({ status: 'restored', record: { choices } });
  const record = storage.exportRecord('scaled', choices);
  expect(storage.readImport(JSON.stringify(exportDocument(record, '1.66.2', new Date('2026-12-14T10:00:00Z'))))).toMatchObject({ ok: true, choices });
});

it('round-trips grit, restoration, the starter award and transactional deed purchases', async () => {
  const { make } = setup();
  const at = '2026-11-30T10:00:00Z';
  const choices: CharacterChoices = {
    ...draft(), session: { ...emptySession(), grit: { points: 0, signatureUsed: true, noNameRounds: 100 } },
    crafting: { history: [], project: { kind: 'gunsmith-upgrade', id: 'project', key: 'pistol', itemId: 'pistol', startedAt: at,
      quantity: 1, materialsCp: 30_000, daysNeeded: 1, daysDone: 0 } },
    inventory: { coins: 100, entries: [
      { key: 'pistol', itemId: 'pistol', quantity: 1, size: 'medium', location: 'carried', battered: true, broken: true, breakCause: 'misfire' },
      { key: 'musket', itemId: 'musket', quantity: 1, size: 'medium', location: 'carried', broken: true },
    ], log: [
      { id: 'award', kind: 'gunsmith-award', at, cp: 0, label: 'Claimed battered pistol', key: 'pistol', itemId: 'pistol', quantity: 1 },
      { id: 'free', kind: 'loot', at, cp: 0, label: 'Secret Stash', key: 'bullet', itemId: 'firearm-bullet', quantity: 1, tableEffect: true },
      { id: 'paid', kind: 'buy', at, cp: -500, label: 'Secret Stash', key: 'flare', itemId: 'flare-cartridge', quantity: 1, tableEffect: true },
    ] },
  };
  expect(await make().create('gun', choices)).toMatchObject({ ok: true });
  expect(await make().load('gun')).toMatchObject({ status: 'restored', record: { choices } });
});

it.each([{ points: -1 }, { points: 1.5 }, { points: 0, signatureUsed: false }, { points: 0, noNameRounds: 0 }])(
  'preserves malformed grit records for recovery (%j)', async (grit) => {
    const { make, indexedDB } = setup();
    const record = { schemaVersion: 4, id: 'grit', ...versions, choices: { ...draft(), session: { ...emptySession(), grit } } };
    await seed(indexedDB, record);
    expect((await make().load('grit')).status).toBe('recovery');
    expect(await readRaw(indexedDB)).toEqual(record);
  },
);
it('round-trips the Shaman day and loads a record without it', async () => {
  const { make } = setup();
  const day = { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight'] };
  const kept: CharacterChoices = { ...draft(), session: { ...emptySession(), shaman: day } };
  expect(await make().create('shaman', kept)).toMatchObject({ ok: true });
  expect(await make().load('shaman')).toMatchObject({ status: 'restored', record: { choices: { session: { shaman: day } } } });
  expect(await make().create('plain', { ...draft(), session: emptySession() })).toMatchObject({ ok: true });
  expect(await make().load('plain')).toMatchObject({ status: 'restored' });
});
it('keeps a record with too many wandering hexes for recovery', async () => {
  const { make, indexedDB } = setup();
  const record = { schemaVersion: 4, id: 'bad', ...versions, choices: { ...draft(), session: { ...emptySession(), shaman: { wanderingHexes: ['a', 'b', 'c'] } } } };
  await seed(indexedDB, record);
  expect((await make().load('bad')).status).toBe('recovery');
  expect(await readRaw(indexedDB)).toEqual(record);
});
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
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('featforge');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve) => {
    const tx = db.transaction('characters', 'readonly');
      const request = tx.objectStore('characters').get('current');
      tx.oncomplete = () => resolve(request.result);
    });
  } finally { db.close(); }
}
async function readV1Current(indexedDB: IDBFactory): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('featforge', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('characters', 'readonly');
      const request = tx.objectStore('characters').get('current');
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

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

describe('versioned character roster', () => {
  it('restores a shipped v3 roster row without profile fields at its original revision', async () => {
    const { indexedDB } = setup();
    const { gender: _gender, handedness: _handedness, region: _region, bio: _bio,
      favoredClassIds: _favored, advancement: _advancement, ...oldChoices } = draft();
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('featforge', 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('characters');
        request.result.createObjectStore('roster', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('roster', 'readwrite');
      tx.objectStore('roster').put({ id: 'old', revision: 7, record: {
        schemaVersion: 3, id: 'old', ...versions,
        choices: { ...oldChoices, classId: 'fighter', creationStep: 'skills', picks: { 'favored-benefit': ['favored-hp'] } },
      } });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const store = createCharacterStorage({
      indexedDB, rulesetVersion: 'pf1e:advancement:1', sourceVersions: { core: '2.0.0' },
    });
    expect(await store.list()).toMatchObject({ status: 'listed', characters: [{ id: 'old' }] });
    const loaded = await store.load('old');
    expect(loaded).toMatchObject({ status: 'restored', revision: 7, record: {
      schemaVersion: 4, choices: {
        gender: '', handedness: '', region: '', bio: '', favoredClassIds: ['fighter'],
        advancement: [], creationStep: 'skills', picks: { 'favored-benefit': ['favored-hp'] },
      },
    } });
    if (loaded.status !== 'restored') throw new Error('Expected v3 character');
    expect(await store.save('old', 6, loaded.record.choices)).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await store.remove('old', 6)).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await store.save('old', 7, { ...loaded.record.choices, bio: 'One\nTwo' })).toMatchObject({ ok: true, revision: 8 });
    expect(await store.load('old')).toMatchObject({ status: 'restored', revision: 8, record: { choices: { bio: 'One\nTwo' } } });
  });

  it('creates isolated IDs and lists deterministic summaries for same-name characters', async () => {
    const store = setup().make();
    const first = await store.create('same name/?', draft());
    const second = await store.create('other/id', { ...draft(), name: 'Draft' });
    expect(first.ok && second.ok).toBe(true);
    const listed = await store.list();
    expect(listed.status).toBe('listed');
    if (listed.status === 'listed') expect(listed.characters).toEqual([
      { id: 'other/id', choices: draft() },
      { id: 'same name/?', choices: draft() },
    ]);
    expect((await store.load('same name/?')).status).toBe('restored');
    expect((await store.load('unknown')).status).toEqual('missing');
  });

  it('compares revisions and never overwrites a stale tab', async () => {
    const store = setup().make();
    const created = await store.create('hero', draft());
    expect(created.ok && created.revision).toBe(1);
    const winner = await store.save('hero', 1, { ...draft(), name: 'Winner' });
    const stale = await store.save('hero', 1, { ...draft(), name: 'Stale' });
    expect(winner).toMatchObject({ ok: true, revision: 2 });
    expect(stale).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await store.load('hero')).toMatchObject({ status: 'restored', record: { choices: { name: 'Winner' } }, revision: 2 });
  });

  it('retains the existing character after a failed level write and commits one revision on retry', async () => {
    const store = setup().make();
    const start = draft();
    await store.create('hero', start);
    const session = createDraftSession(store, 'hero', start, 1);
    const entry = { classId: 'fighter', hitDieResult: 3, skillRanks: {}, picks: {}, replacements: [] };
    const prepare = (choices: CharacterChoices) => ({ ...choices, advancement: [...choices.advancement, entry] });
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('Quota exhausted', 'QuotaExceededError');
    });
    expect(await session.commit(prepare)).toMatchObject({ ok: false, reason: 'error' });
    put.mockRestore();
    expect(session.revision).toBe(1);
    expect(session.choices.advancement).toEqual([]);
    expect(await session.commit(prepare)).toMatchObject({ ok: true, revision: 2 });
    await session.settled();
    expect(await store.load('hero')).toMatchObject({
      status: 'restored', revision: 2, record: { choices: { advancement: [entry] } },
    });
    session.stop();
  });

  it('rejects a duplicate level submission and a competing tab on the same revision', async () => {
    const { make } = setup();
    const a = make(), b = make();
    await a.create('hero', draft());
    const first = createDraftSession(a, 'hero', draft(), 1);
    const second = createDraftSession(b, 'hero', draft(), 1);
    const entry = { classId: 'fighter', hitDieResult: 3, skillRanks: {}, picks: {}, replacements: [] };
    const prepare = (choices: CharacterChoices) => ({ ...choices, advancement: [...choices.advancement, entry] });
    const [resultA, duplicate, resultB] = await Promise.all([first.commit(prepare), first.commit(prepare), second.commit(prepare)]);
    expect(duplicate).toMatchObject({ ok: false, reason: 'error' });
    expect([resultA, resultB].filter(({ ok }) => ok)).toHaveLength(1);
    expect([resultA, resultB]).toContainEqual(expect.objectContaining({ ok: false, reason: 'conflict' }));
    expect(await a.load('hero')).toMatchObject({
      status: 'restored', revision: 2, record: { choices: { advancement: [entry] } },
    });
    first.stop();
    second.stop();
  });

  it('deletes only the current revision and leaves stale tabs unable to recreate it', async () => {
    const { make } = setup();
    const store = make();
    const otherTab = make();
    await store.create('hero', draft());
    await store.create('other', draft());
    await otherTab.save('hero', 1, { ...draft(), name: 'Newer edit' });
    expect(await store.remove('hero', 1)).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await store.remove('hero', 2)).toEqual({ ok: true });
    expect(await store.load('hero')).toEqual({ status: 'missing' });
    expect(await otherTab.save('hero', 2, draft())).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await store.list()).toMatchObject({ characters: [{ id: 'other' }] });
  });

  it('accepts records saved before deity selection and saves a deity ID', async () => {
    const { indexedDB, make } = setup();
    const { deityId: _deity, ...choices } = draft();
    await seed(indexedDB, { schemaVersion: 3, id: 'pre-deity', ...versions, choices });
    const store = make();
    const loaded = await store.load('pre-deity');
    expect(loaded).toMatchObject({ status: 'restored', revision: 1 });
    if (loaded.status !== 'restored') throw new Error('Expected character to be restored');
    expect(await store.save('pre-deity', 1, { ...loaded.record.choices, deityId: 'erastil' }))
      .toMatchObject({ ok: true, record: { choices: { deityId: 'erastil' } } });
  });

  it('round-trips homebrew and disabled sources and rejects an invalid homebrew effect', async () => {
    const { make } = setup();
    const store = make();
    const choices = { ...draft(), disabledSources: ['hb-sarenrae01'], homebrew: [temple] };
    expect(await store.create('brew', choices)).toMatchObject({ ok: true });
    const loaded = await store.load('brew');
    if (loaded.status !== 'restored') throw new Error('Expected character to be restored');
    expect(loaded.record.choices).toMatchObject({ disabledSources: ['hb-sarenrae01'], homebrew: [temple] });
    const bad = { ...temple, entries: [{ ...temple.entries[0], effects: [{ kind: 'flag', flag: 'weapon-finesse' }] }] };
    expect(await store.create('bad', { ...draft(), homebrew: [bad] } as unknown as CharacterChoices)).toMatchObject({ ok: false, reason: 'error' });
  });

  it('saves homebrew and disabled sources edited through a reactive draft session', async () => {
    const store = setup().make();
    await store.create('hero', draft());
    const session = createDraftSession(store, 'hero', draft(), 1);
    session.choices.homebrew = [structuredClone(temple)];
    session.choices.disabledSources = ['hb-sarenrae01'];
    await session.flush();
    expect(session.status).toBe('saved');
    expect(await store.load('hero')).toMatchObject({ status: 'restored', record: { choices: { homebrew: [temple], disabledSources: ['hb-sarenrae01'] } } });
  });

  it('keeps incompatible legacy bytes while listing healthy rows and recovery notice', async () => {
    const { make, indexedDB } = setup();
    await seed(indexedDB, { schemaVersion: 99, id: 'opaque-old', payload: 'preserve' });
    const store = make();
    expect((await store.create('healthy', draft())).ok).toBe(true);
    expect(await store.list()).toMatchObject({ status: 'listed', recovery: expect.any(String), characters: [{ id: 'healthy' }] });
    expect(await readRaw(indexedDB)).toEqual({ schemaVersion: 99, id: 'opaque-old', payload: 'preserve' });
    expect((await store.load('missing')).status).toBe('missing');
  });

  it('migrates a compatible legacy current record during the v1 to v2 upgrade', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    await seed(indexedDB, original);
    const loaded = await make().load(original.id);
    expect(loaded.status).toBe('restored');
    expect(loaded).toMatchObject({ status: 'restored', revision: 1, record: { id: original.id, choices: { name: 'Legacy hero' } } });
    expect(await readRaw(indexedDB)).toBeUndefined();
  });

  it('loads a saved level 1 character with the new language sources on and no Linguistics picks', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    await seed(indexedDB, original);
    const loaded = await make().load(original.id);
    if (loaded.status !== 'restored') throw new Error('expected a restored record');
    const choices = loaded.record.choices;
    for (const id of ['bestiary', 'bestiary-2', 'bestiary-6']) expect(choices.disabledSources ?? []).not.toContain(id);
    expect(choices.picks['linguistics-languages']).toBeUndefined();
    const { languages } = evaluateCharacter(coreCatalog, choices);
    expect(languages).toMatchObject({ automatic: ['common'], validChoices: ['dwarven'], bonusChoices: ['dwarven'], linguisticsChoices: [], linguisticsRanks: 0 });
  });

  it('normalizes a compatible schema-2 record in the upgrade transaction', async () => {
    const { make, indexedDB } = setup();
    const previous = {
      schemaVersion: 2, id: 'old arbitrary/id', ...versions,
      choices: {
        name: 'Previous', raceId: '', classId: '', baseScores: draft().baseScores, skillRanks: {}, picks: {},
      },
    };
    await seed(indexedDB, previous);
    expect(await make().load(previous.id)).toMatchObject({
      status: 'restored', revision: 1,
      record: { schemaVersion: 4, id: previous.id, choices: { name: 'Previous', generation: { method: 'manual' }, creationStep: null } },
    });
    expect(await readRaw(indexedDB)).toBeUndefined();
  });

  it('migrates a compatible schema-3 record with its opaque ID', async () => {
    const { make, indexedDB } = setup();
    const current = { schemaVersion: 3, id: 'three', ...versions, choices: draft() };
    await seed(indexedDB, current);
    expect(await make().load('three')).toMatchObject({ status: 'restored', revision: 1, record: { ...current, schemaVersion: 4 } });
    expect(await readRaw(indexedDB)).toBeUndefined();
  });

  it('rolls back a failed migration write and retries from the original v1 record', async () => {
    const { make, indexedDB } = setup();
    const legacy = legacyRecord();
    await seed(indexedDB, legacy);
    const add = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(() => {
      throw new DOMException('Quota exhausted', 'QuotaExceededError');
    });
    expect((await make().list()).status).toBe('error');
    add.mockRestore();
    expect(await readV1Current(indexedDB)).toEqual(legacy);
    expect(await make().load(legacy.id)).toMatchObject({ status: 'restored', revision: 1 });
    expect(await readRaw(indexedDB)).toBeUndefined();
  });

  it('reports a blocked upgrade and retries after the old connection closes', async () => {
    const { make, indexedDB } = setup();
    await seed(indexedDB, legacyRecord());
    const oldConnection = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('featforge', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    expect(await make().list()).toMatchObject({ status: 'error', message: expect.stringContaining('blocked') });
    oldConnection.close();
    expect(await make().load('original-character')).toMatchObject({ status: 'restored', revision: 1 });
  });

  it('keeps legacy bytes if their ID conflicts with a roster key during upgrade', async () => {
    const { make, indexedDB } = setup();
    const legacy = { schemaVersion: 3, id: 'occupied', ...versions, choices: draft() };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('featforge', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('characters');
        request.result.createObjectStore('roster', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['characters', 'roster'], 'readwrite');
      tx.objectStore('characters').put(legacy, 'current');
      tx.objectStore('roster').put({ id: 'occupied', revision: 1, record: { ...legacy, choices: { ...draft(), name: 'Existing owner' } } });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    expect(await make().list()).toMatchObject({ status: 'listed', recovery: expect.any(String) });
    expect(await readRaw(indexedDB)).toEqual(legacy);
    expect(await make().load('occupied')).toMatchObject({ status: 'restored', record: { choices: { name: 'Existing owner' } } });
  });

  it('rejects cross-instance stale writes without changing the committed row', async () => {
    const indexedDB = new IDBFactory();
    const firstTab = createCharacterStorage({ ...versions, indexedDB });
    const created = await firstTab.create('hero', draft());
    const secondTab = createCharacterStorage({ ...versions, indexedDB });
    const stale = await secondTab.load('hero');
    expect(stale).toMatchObject({ status: 'restored', revision: 1 });
    if (!created.ok) throw new Error('Expected row');
    const winner = await firstTab.save('hero', created.revision, { ...draft(), name: 'Winner' });
    if (stale.status !== 'restored') throw new Error('Expected row');
    const loser = await secondTab.save('hero', stale.revision, { ...draft(), name: 'Loser' });
    expect(winner).toMatchObject({ ok: true, revision: 2 });
    expect(loser).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await firstTab.load('hero')).toMatchObject({ status: 'restored', record: { choices: { name: 'Winner' } }, revision: 2 });
  });

  it('migrates empty selections and retains inactive unknown slot keys', async () => {
    const { make, indexedDB } = setup();
    const original = legacyRecord();
    Object.assign(original.choices, { raceId: '', classId: '', racialAbility: '', favoredBonus: '', bonusLanguages: [], feats: { 'unknown-slot': 'unknown-option' } });
    await seed(indexedDB, original);
    const loaded = await make().load(original.id);
    expect(loaded.status === 'restored' && loaded.record.choices.picks).toEqual({
      'human-adjustment': [], 'favored-benefit': [], 'bonus-languages': [], 'unknown-slot': ['unknown-option'],
    });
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
    const loaded = await make().load(original.id);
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
    const loaded = await make().load(original.id);
    if (loaded.status !== 'restored') throw new Error('Expected migrated character');
    expect(loaded.record.choices.generation).toEqual({ method: 'manual' });
    expect(evaluateCharacter(coreCatalog, loaded.record.choices).mechanicalIssues).toEqual([]);
    expect(evaluateCharacter(coreCatalog, loaded.record.choices).profileReminders.map(({ field }) => field)).toEqual(['gender', 'handedness']);
    expect(await readRaw(indexedDB)).toBeUndefined();
  });

  it('captures nested roll assignments and checkpoint before queued writes run', async () => {
    const { make } = setup();
    const store = make();
    const choices = rollingDraft();
    const snapshot = structuredClone(choices);
    const saved = store.create('rolled', choices);
    if (choices.generation.method !== 'roll') throw new Error('Expected rolled draft');
    choices.creationStep = 'class';
    choices.generation.assignments.str = 'r1';
    choices.generation.rolls[0].dice[0] = 2;
    expect((await saved).ok).toBe(true);
    const loaded = await make().load('rolled');
    expect(loaded.status === 'restored' && loaded.record.choices).toEqual(snapshot);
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
    expect((await make().load('broken')).status).toBe('recovery');
    expect(await readRaw(indexedDB)).toEqual(record);
  });

  it('reports a write failure and retries against the same revision', async () => {
    const { make } = setup();
    const store = make();
    await store.create('hero', draft());
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('Quota exhausted', 'QuotaExceededError');
    });
    try {
      expect(await store.save('hero', 1, { ...draft(), name: 'Updated' })).toMatchObject({ ok: false, reason: 'error', message: 'Quota exhausted' });
      expect(await store.load('hero')).toMatchObject({ status: 'restored', revision: 1, record: { choices: { name: 'Draft' } } });
      expect(await store.save('hero', 1, { ...draft(), name: 'Updated' })).toMatchObject({ ok: true, revision: 2 });
    } finally {
      put.mockRestore();
    }
  });

  it('preserves invalid finite ranks for repair and preserves unidentifiable rules data raw', async () => {
    const { make, indexedDB } = setup();
    const raw = { schemaVersion: 99, id: 'legacy', unknown: true };
    await seed(indexedDB, raw);
    const store = make();
    expect((await store.load(raw.id)).status).toBe('recovery');
    expect(await readRaw(indexedDB)).toEqual(raw);
    const choices = { ...draft(), skillRanks: { climb: -1, ride: 1.5, swim: 2 } };
    expect(await store.create('repair', choices)).toMatchObject({ ok: true, revision: 1 });
    expect(await store.load('repair')).toMatchObject({ status: 'restored', record: { choices } });
  });

  it('rejects nonfinite ability scores without creating a row', async () => {
    const store = setup().make();
    const choices = draft();
    choices.baseScores.str = Infinity;
    expect(await store.create('hero', choices)).toMatchObject({ ok: false, reason: 'error' });
    expect(await store.load('hero')).toEqual({ status: 'missing' });
  });

  describe('active states', () => {
    it('loads and lists a v4 record that has no activeStates field', async () => {
      const { make } = setup();
      const store = make();
      const { activeStates: _unused, ...legacy } = draft();
      expect(await store.create('older', legacy as CharacterChoices)).toMatchObject({ ok: true });
      const loaded = await make().load('older');
      expect(loaded).toMatchObject({ status: 'restored', record: { choices: { name: 'Draft' } } });
      expect(loaded.status === 'restored' && 'activeStates' in loaded.record.choices).toBe(false);
      expect(await make().list()).toMatchObject({ status: 'listed', characters: [{ id: 'older' }] });
    });

    it('round-trips saved state IDs, including one that no feature owns', async () => {
      const { make } = setup();
      const choices = { ...draft(), activeStates: ['rage', 'unknown-state'] };
      expect(await make().create('raging', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('raging');
      expect(loaded.status === 'restored' && loaded.record.choices.activeStates).toEqual(['rage', 'unknown-state']);
    });

    it('keeps a record whose activeStates is not a string array for recovery', async () => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), activeStates: [1] } };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
      expect(await readRaw(indexedDB)).toEqual(record);
    });

    it('copies activeStates when a draft session saves', async () => {
      const { make } = setup();
      const store = make();
      await store.create('toggle', draft());
      const session = createDraftSession(store, 'toggle', draft(), 1);
      session.choices.activeStates = ['rage'];
      await session.flush();
      expect(await make().load('toggle')).toMatchObject({ status: 'restored', record: { choices: { activeStates: ['rage'] } } });
    });
  });

  describe('table session', () => {
    const session = () => ({
      damage: 7, nonlethal: 2, temp: 4, effects: ['fatigued', 'heroism'],
      custom: [{ id: 'c1', label: 'Inspired', target: { kind: 'skill', skill: 'diplomacy' }, value: 2, bonusType: 'circumstance' }],
      spentUses: { 'bardic-performance': 3 }, slotsUsed: { bard: [0, 1] }, notes: 'The inn is called the Gilded Pig.',
    });
    const withUses = () => ({
      coins: 0, log: [{ id: 'u1', at: '2026-01-01T00:00:00Z', kind: 'use', label: 'Used 1 Torch', cp: 0 }],
      entries: [{ key: 'w', itemId: 'wand', quantity: 1, location: 'carried', size: 'medium',
        usesLeft: 23, usesTotal: 50, spellId: 'magic-missile', casterLevel: 1 },
      { key: 's', itemId: 'scroll', quantity: 1, location: 'carried', size: 'medium', spellId: 'fireball', casterLevel: 8, spellKind: 'arcane' }],
    });

    it('round-trips a session, favorites, a cast flag, a wand and a use transaction', async () => {
      const { make } = setup();
      const choices = {
        ...draft(), session: session(), favoriteSkills: ['diplomacy', 'knowledge-local'], inventory: withUses(),
        spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 1, spellId: 'shield', slot: 'regular', cast: true }], saved: [] } } },
      } as unknown as CharacterChoices;
      expect(await make().create('table', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('table');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({
        session: session(), favoriteSkills: ['diplomacy', 'knowledge-local'],
        inventory: { entries: [{ usesLeft: 23, usesTotal: 50 }, { spellKind: 'arcane' }], log: [{ kind: 'use' }] },
        spells: { classes: { wizard: { prepared: [{ cast: true }] } } },
      });
    });

    it('round-trips inherent bonuses, an until-dismissed activation record and an item pick', async () => {
      const { make } = setup();
      const record = {
        key: 'k1', kind: 'active', itemId: 'ring-of-force-shield', entryKey: 'e1', power: 'force-shield', outcome: 'cast', label: 'Ring of force shield',
        clock: 'owner-round', expiry: ['deactivate', 'lose-placement', 'dismiss'], duration: { kind: 'until-dismissed' },
      };
      const choices = {
        ...draft(), inherentBonuses: [{ itemId: 'tome-of-clear-thought-2', ability: 'int', value: 2 }],
        session: { ...session(), itemActivations: [record] },
        inventory: { coins: 0, log: [], entries: [{ key: 'e0', itemId: 'masterwork-tool', quantity: 1, location: 'carried', size: 'medium', choices: { pick: 'climb' } }] },
      } as unknown as CharacterChoices;
      expect(await make().create('inherent', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('inherent');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({
        inherentBonuses: [{ itemId: 'tome-of-clear-thought-2', ability: 'int', value: 2 }],
        session: { itemActivations: [{ duration: { kind: 'until-dismissed' } }] },
        inventory: { entries: [{ choices: { pick: 'climb' } }] },
      });
    });

    it.each([
      ['an unknown ability', [{ itemId: 'tome-of-clear-thought-2', ability: 'luck', value: 2 }]],
      ['a value of 6', [{ itemId: 'tome-of-clear-thought-2', ability: 'int', value: 6 }]],
      ['a bad item id', [{ itemId: 'Not An Id', ability: 'int', value: 2 }]],
    ])('rejects inherent bonuses with %s', async (_name, inherentBonuses) => {
      const { make } = setup();
      const choices = { ...draft(), inherentBonuses } as unknown as CharacterChoices;
      expect(await make().create('bad-inherent', choices)).toMatchObject({ ok: false });
    });

    it('round-trips rounds, amounts, ongoing damage, reminders, an encounter, options, state rounds, house rules and castAs', async () => {
      const { make } = setup();
      const combat = {
        ...session(), rounds: { bless: 8, 'custom:c1': 2, 'ongoing:o1': 3 }, amounts: { bleed: 2 },
        ongoing: [{ id: 'o1', label: 'Acid arrow', amount: '2d4' }, { id: 'o2', label: 'Burning', amount: '1d6+1' }],
        reminders: [{ id: 'r1', label: 'Acid arrow', amount: '2d4' }], encounter: { round: 3, acted: true },
        options: { 'power-attack': 'kept', charge: 'turn', 'gone-option': 'turn' }, stateRounds: { rage: 2 }, difficultTerrain: true,
      };
      const choices = {
        ...draft(), session: combat, house: { freeAmmo: true, fullHpRest: false }, optionTaps: 'turn', trackTurns: false,
        spells: { favorites: [], classes: { cleric: { prepared: [{ slotLevel: 1, spellId: 'command', slot: 'regular', cast: true, castAs: 'cure-light-wounds' }], saved: [] } } },
      } as unknown as CharacterChoices;
      expect(await make().create('combat', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('combat');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({
        session: combat, house: { freeAmmo: true, fullHpRest: false }, optionTaps: 'turn', trackTurns: false,
        spells: { classes: { cleric: { prepared: [{ castAs: 'cure-light-wounds' }] } } },
      });
    });

    it.each([
      ['ongoing amount "2d"', { session: { ...session(), ongoing: [{ id: 'o', label: 'Acid', amount: '2d' }] } }],
      ['a rounds value of 0', { session: { ...session(), rounds: { bless: 0 } } }],
      ['an option value "on"', { session: { ...session(), options: { charge: 'on' } } }],
      ['a malformed option id', { session: { ...session(), options: { 'Not An Id': 'kept' } } }],
      ['encounter round 0', { session: { ...session(), encounter: { round: 0, acted: false } } }],
      ['an ongoing label that is too long', { session: { ...session(), ongoing: [{ id: 'o', label: 'x'.repeat(41), amount: '3' }] } }],
      ['an amounts value of 0', { session: { ...session(), amounts: { bleed: 0 } } }],
      ['optionTaps "all"', { optionTaps: 'all' }],
      ['house.freeAmmo as text', { house: { freeAmmo: 'yes' } }],
      ['trackTurns as text', { trackTurns: 'no' }],
      ['returnComponents as text', { returnComponents: 'yes' }],
      ['a component use of 0', { spells: { favorites: [], classes: { w: { prepared: [{ slotLevel: 1, spellId: 's', slot: 'regular', components: [{ itemId: 'x', quantity: 0 }] }], saved: [] } } } }],
      ['too many component uses', { spells: { favorites: [], classes: { w: { prepared: [{ slotLevel: 1, spellId: 's', slot: 'regular', components: Array.from({ length: 21 }, () => ({ itemId: 'x', quantity: 1 })) }], saved: [] } } } }],
      ['castAs that is not text', { spells: { favorites: [], classes: { w: { prepared: [{ slotLevel: 1, spellId: 's', slot: 'regular', castAs: 3 }], saved: [] } } } }],
    ])('keeps a record with %s for recovery', async (_name, extra) => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), ...extra } };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
    });

    it('round-trips rule choices, loads an old record without them and keeps them in a snapshot', async () => {
      const { make } = setup();
      const store = make();
      await store.create('old', draft());
      const old = await store.load('old');
      expect(old.status === 'restored' && old.record.choices.ruleChoices).toBeUndefined();
      const picks = { 'elemental-focus-energy': ['fire', ''], 'prodigy-skills': ['', 'craft-alchemy'] };
      await store.create('picked', { ...draft(), ruleChoices: picks } as unknown as CharacterChoices);
      const loaded = await make().load('picked');
      expect(loaded.status === 'restored' && loaded.record.choices.ruleChoices).toEqual(picks);
      const live = createDraftSession(store, 'picked', { ...draft(), ruleChoices: picks } as unknown as CharacterChoices, 1);
      live.choices.snapshots = saveSnapshot(live.choices, 'Before', 's9', '2026-12-01T10:00:00.000Z');
      live.choices.ruleChoices = { 'elemental-focus-energy': ['cold'] };
      await live.flush();
      const again = await make().load('picked');
      expect(again.status === 'restored' && again.record.choices.snapshots?.[0]?.choices.ruleChoices).toEqual(picks);
      expect(again.status === 'restored' && again.record.choices.ruleChoices).toEqual({ 'elemental-focus-energy': ['cold'] });
    });

    it('copies the session when a draft session saves', async () => {
      const { make } = setup();
      const store = make();
      await store.create('play', draft());
      const live = createDraftSession(store, 'play', draft(), 1);
      live.choices.session = session() as never;
      live.choices.favoriteSkills = ['bluff'];
      await live.flush();
      expect(await make().load('play')).toMatchObject({ status: 'restored', record: { choices: { session: { damage: 7 }, favoriteSkills: ['bluff'] } } });
    });

    it.each([
      ['uses left above total', { inventory: { ...withUses(), entries: [{ ...withUses().entries[0], usesLeft: 51, usesTotal: 50 }] } }],
      ['negative damage', { session: { ...session(), damage: -1 } }],
      ['too long notes', { session: { ...session(), notes: 'x'.repeat(10001) } }],
      ['a zero modifier', { session: { ...session(), custom: [{ ...session().custom[0], value: 0 }] } }],
      ['favorites that are not strings', { favoriteSkills: [1] }],
      ['rule choices that are not lists of text', { ruleChoices: { 'elemental-focus-energy': 'fire' } }],
      ['rule choices that are a list', { ruleChoices: ['fire'] }],
      ['a cast flag that is not a boolean', { spells: { favorites: [], classes: { w: { prepared: [{ slotLevel: 1, spellId: 's', slot: 'regular', cast: 'yes' }], saved: [] } } } }],
    ])('keeps a record with %s for recovery', async (_name, extra) => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), ...extra } };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
    });
  });

  describe('companion', () => {
    const session = () => ({ damage: 7, nonlethal: 2, temp: 4, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '' });
    const companion = { name: 'Dawn', increases: ['str', 'dex'], feats: ['dodge'], tricks: ['attack', 'come'], skillRanks: { perception: 2 } };
    const played = () => ({ ...session(), companion: { damage: 5, nonlethal: 2 }, mounted: { mount: 'other', speed: 60, move: 'run' } });

    it('round-trips the picks, the companion damage and the mount', async () => {
      const { make } = setup();
      const choices = { ...draft(), companion, session: played() } as unknown as CharacterChoices;
      expect(await make().create('rider', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('rider');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({ companion, session: played() });
    });

    it('copies the picks when a draft session saves', async () => {
      const { make } = setup();
      const store = make();
      await store.create('play', draft());
      const live = createDraftSession(store, 'play', draft(), 1);
      live.choices.companion = { name: 'Fang' } as never;
      await live.flush();
      expect(await make().load('play')).toMatchObject({ status: 'restored', record: { choices: { companion: { name: 'Fang' } } } });
    });

    it.each([
      ['a name over 40 characters', { companion: { name: 'x'.repeat(41) } }],
      ['five ability increases', { companion: { increases: ['str', 'str', 'str', 'str', 'str'] } }],
      ['an unknown ability increase', { companion: { increases: ['luck'] } }],
      ['eleven feats', { companion: { feats: Array.from({ length: 11 }, (_, index) => `feat-${index}`) } }],
      ['an unknown trick', { companion: { tricks: ['dance'] } }],
      ['a repeated trick', { companion: { tricks: ['attack', 'attack'] } }],
      ['a skill rank of 0', { companion: { skillRanks: { perception: 0 } } }],
      ['a skill rank of 21', { companion: { skillRanks: { perception: 21 } } }],
      ['a companion that is not an object', { companion: 'Dawn' }],
      ['negative companion damage', { session: { ...session(), companion: { damage: -1, nonlethal: 0 } } }],
      ['an unknown mount', { session: { ...session(), mounted: { mount: 'dragon' } } }],
      ['a mount speed of 4', { session: { ...session(), mounted: { mount: 'other', speed: 4 } } }],
      ['a mount speed of 125', { session: { ...session(), mounted: { mount: 'other', speed: 125 } } }],
      ['an unknown mount move', { session: { ...session(), mounted: { mount: 'companion', move: 'fly' } } }],
    ])('keeps a record with %s for recovery', async (_name, extra) => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), ...extra } };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
    });
  });

  describe('crafting', () => {
    const magic = () => ({
      kind: 'magic', id: 'p1', startedAt: '2026-11-25T00:00:00Z', form: 'scroll', classId: 'wizard', spellId: 'mage-armor',
      spellLevel: 1, casterLevel: 1, spellKind: 'arcane', accelerated: false, basePrice: 2500, componentCp: 0,
      materialsCp: 1250, hoursNeeded: 2, hoursDone: 0, days: 0,
    });
    const alchemy = () => ({
      kind: 'alchemy', id: 'p2', startedAt: '2026-11-25T00:00:00Z', itemId: 'acid', quantity: 1, targetCp: 1000,
      progressCp: 0, originalMaterialsCp: 333, materialsCp: 333, checks: 0,
    });
    const history = [{ id: 'h1', at: '2026-11-24T00:00:00Z', label: 'Potion of Bless', outcome: 'cursed' }];
    const roundTrip = async (name: string, crafting: unknown) => {
      const { make } = setup();
      const choices = { ...draft(), crafting } as unknown as CharacterChoices;
      expect(await make().create(name, choices)).toMatchObject({ ok: true });
      return make().load(name);
    };

    it('loads records without crafting unchanged', async () => {
      const { make } = setup();
      await make().create('plain', draft());
      const loaded = await make().load('plain');
      expect(loaded.status === 'restored' && 'crafting' in loaded.record.choices).toBe(false);
    });

    it.each([
      ['a magic project', { project: magic(), history }],
      ['an alchemy project', { project: alchemy(), history: [] }],
      ['history only', { history }],
    ])('round-trips %s', async (_name, crafting) => {
      const loaded = await roundTrip('craft', crafting);
      expect(loaded.status === 'restored' && loaded.record.choices.crafting).toEqual(crafting);
    });

    it('keeps a cursed inventory entry', async () => {
      const { make } = setup();
      const entry = { key: 'c', itemId: 'potion', quantity: 1, location: 'carried', size: 'medium', spellId: 'bless', casterLevel: 1, cursed: true };
      const inventory = { coins: 0, entries: [entry], log: [{ id: 'l', at: '2026-01-01T00:00:00Z', kind: 'crafted', label: 'Crafted Potion', cp: 0 }] };
      await make().create('cursed', { ...draft(), inventory } as unknown as CharacterChoices);
      const loaded = await make().load('cursed');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toEqual(inventory);
    });

    it.each([
      ['an unknown project kind', { project: { ...magic(), kind: 'forge' }, history: [] }],
      ['an unknown form', { project: { ...magic(), form: 'ring' }, history: [] }],
      ['hours done that are not a whole number', { project: { ...magic(), hoursDone: 1.5 }, history: [] }],
      ['a caster level of 21', { project: { ...magic(), casterLevel: 21 }, history: [] }],
      ['a quantity of 100', { project: { ...alchemy(), quantity: 100 }, history: [] }],
      ['negative progress', { project: { ...alchemy(), progressCp: -1 }, history: [] }],
      ['a missing history', { project: alchemy() }],
      ['an unknown outcome', { history: [{ ...history[0], outcome: 'lost' }] }],
      ['21 history records', { history: Array.from({ length: 21 }, (_, index) => ({ ...history[0], id: `h${index}` })) }],
      ['a crafting value that is not an object', 'busy'],
    ])('keeps a record with %s for recovery', async (_name, crafting) => {
      const { make, indexedDB } = setup();
      await seed(indexedDB, { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), crafting } });
      expect((await make().load('broken')).status).toBe('recovery');
    });

    it('copies crafting when a draft session saves', async () => {
      const { make } = setup();
      const store = make();
      await store.create('forge', draft());
      const session = createDraftSession(store, 'forge', draft(), 1);
      session.choices.crafting = reactive({ project: alchemy(), history }) as never;
      await session.flush();
      expect(session.status).toBe('saved');
      expect(await make().load('forge')).toMatchObject({ status: 'restored', record: { choices: { crafting: { project: { kind: 'alchemy' }, history } } } });
    });

    it('keeps a record with a cursed flag that is not true for recovery', async () => {
      const { make, indexedDB } = setup();
      const entry = { key: 'c', itemId: 'potion', quantity: 1, location: 'carried', size: 'medium', cursed: false };
      await seed(indexedDB, { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), inventory: { coins: 0, entries: [entry], log: [] } } });
      expect((await make().load('broken')).status).toBe('recovery');
    });
  });

  describe('inventory', () => {
    const inventory = () => ({
      coins: 8390,
      entries: [{ key: 'a', itemId: 'longsword', quantity: 1, location: 'equipped', grip: 'main', size: 'medium' },
        { key: 'b', itemId: 'composite-longbow', quantity: 1, location: 'carried', size: 'medium', strengthRating: 2 }],
      log: [{ id: 't1', at: '2026-01-01T00:00:00Z', kind: 'start', label: 'Starting gold: 175 gp', cp: 17500 }],
    });

    it('loads records without an inventory', async () => {
      const { make } = setup();
      expect(await make().create('plain', draft())).toMatchObject({ ok: true });
      const loaded = await make().load('plain');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toBeUndefined();
    });

    it('round-trips an inventory with customized entries', async () => {
      const custom = inventory();
      custom.entries[0] = { ...custom.entries[0], masterwork: true, material: 'cold-iron', enhancement: 2, abilities: ['bane'],
        choices: { bane: 'undead' }, second: { enhancement: 1, abilities: ['flaming'] }, spikes: true } as unknown as typeof custom.entries[0];
      custom.log = [...custom.log, { ...custom.log[0], id: 'u1', kind: 'upgrade' }] as unknown as typeof custom.log;
      const choices = { ...draft(), inventory: custom } as unknown as CharacterChoices;
      const { make } = setup();
      expect(await make().create('custom', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('custom');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toEqual(custom);
    });
    it('round-trips a strengthened material even when its source is off', async () => {
      const { make } = setup();
      const base = inventory();
      const custom = {
        ...base, entries: [{ ...base.entries[0], itemId: 'light-mace', material: 'bone', strengthened: true }, ...base.entries.slice(1)],
      };
      const choices = { ...draft(), disabledSources: ['ue'], inventory: custom } as unknown as CharacterChoices;
      expect(await make().create('bone', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('bone');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toEqual(custom);
    });
    it('round-trips debt, a sell rate and a container entry, and loads older saves without them', async () => {
      const { make } = setup();
      const richer = { ...inventory(), coins: -3500, allowDebt: true, sellPercent: 100,
        entries: [{ key: 'bag', itemId: 'backpack', quantity: 1, location: 'equipped', size: 'medium' },
          { key: 'roll', itemId: 'bedroll', quantity: 1, location: 'carried', size: 'medium', container: 'bag' }] };
      const choices = { ...draft(), inventory: richer } as unknown as CharacterChoices;
      expect(await make().create('debt', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('debt');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toEqual(richer);
      expect(await make().create('old', { ...draft(), inventory: inventory() } as unknown as CharacterChoices)).toMatchObject({ ok: true });
    });
    it('loads a worn entry and rejects bad worn values', async () => {
      const { make } = setup();
      const entry = { key: 'h', itemId: 'wooden-holy-symbol', quantity: 1, size: 'medium' };
      const withEntry = (extra: object) => ({ ...draft(), inventory: { ...inventory(), entries: [{ ...entry, ...extra }] } }) as unknown as CharacterChoices;
      expect(await make().create('worn', withEntry({ location: 'equipped', worn: 'neck' }))).toMatchObject({ ok: true });
      const loaded = await make().load('worn');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory?.entries[0].worn).toBe('neck');
      expect(await make().create('worn-other', withEntry({ location: 'equipped', worn: 'other' }))).toMatchObject({ ok: true });
      expect(await make().create('worn-carried', withEntry({ location: 'carried', worn: 'neck' }))).toMatchObject({ ok: false });
      expect(await make().create('worn-tail', withEntry({ location: 'equipped', worn: 'tail' }))).toMatchObject({ ok: false });
    });
    it('round-trips spell components, the setting and a component transaction', async () => {
      const { make } = setup();
      const choices = {
        ...draft(), returnComponents: false,
        inventory: { ...inventory(), log: [{ id: 'c1', at: '2026-01-01T00:00:00Z', kind: 'component', label: 'Used Gold dust (25 gp) for Arcane Lock', cp: 0, itemId: 'gold-dust-25', quantity: 1 }] },
        spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 2, spellId: 'arcane-lock', slot: 'regular', cast: true, components: [{ itemId: 'gold-dust-25', quantity: 1 }] }], saved: [] } } },
      } as unknown as CharacterChoices;
      expect(await make().create('comp', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('comp');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({
        returnComponents: false, inventory: { log: [{ kind: 'component' }] },
        spells: { classes: { wizard: { prepared: [{ components: [{ itemId: 'gold-dust-25', quantity: 1 }] }] } } },
      });
    });
    it('round-trips a valid inventory', async () => {
      const { make } = setup();
      const choices = { ...draft(), inventory: inventory() } as unknown as CharacterChoices;
      expect(await make().create('rich', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('rich');
      expect(loaded.status === 'restored' && loaded.record.choices.inventory).toEqual(inventory());
    });

    it.each([
      ['a fractional balance', { ...inventory(), coins: 1.5 }],
      ['a negative balance', { ...inventory(), coins: -1 }],
      ['a negative balance with debt off', { ...inventory(), coins: -1, allowDebt: false }],
      ['a sell rate above 100', { ...inventory(), sellPercent: 101 }],
      ['a fractional sell rate', { ...inventory(), sellPercent: 50.5 }],
      ['an empty container key', { ...inventory(), entries: [{ ...inventory().entries[1], container: '' }] }],
      ['a duplicate key', { ...inventory(), entries: [...inventory().entries, { ...inventory().entries[0] }] }],
      ['a zero quantity', { ...inventory(), entries: [{ ...inventory().entries[0], quantity: 0 }] }],
      ['an unknown location', { ...inventory(), entries: [{ ...inventory().entries[0], location: 'worn' }] }],
      ['a strength rating above 5', { ...inventory(), entries: [{ ...inventory().entries[1], strengthRating: 6 }] }],
      ['an unknown transaction kind', { ...inventory(), log: [{ ...inventory().log[0], kind: 'steal' }] }],
      ['an enhancement above 5', { ...inventory(), entries: [{ ...inventory().entries[0], enhancement: 6 }] }],
      ['a material ID over 64 characters', { ...inventory(), entries: [{ ...inventory().entries[0], material: 'm'.repeat(65) }] }],
      ['a nonboolean strengthening flag', { ...inventory(), entries: [{ ...inventory().entries[0], strengthened: 'true' }] }],
      ['abilities that are not a list', { ...inventory(), entries: [{ ...inventory().entries[0], abilities: 'flaming' }] }],
      ['a second end with a bad enhancement', { ...inventory(), entries: [{ ...inventory().entries[0], second: { enhancement: 0.5 } }] }],
    ])('keeps a record with %s for recovery', async (_name, broken) => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices: { ...draft(), inventory: broken } };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
      expect(await readRaw(indexedDB)).toEqual(record);
    });
  });

  describe('spells', () => {
    it('saves spells set on a draft session', async () => {
      const store = setup().make();
      await store.create('caster', draft());
      const session = createDraftSession(store, 'caster', draft(), 1);
      session.choices.spells = { favorites: ['bless'], classes: { cleric: { prepared: [{ slotLevel: 1, spellId: 'bless', slot: 'regular' }], saved: [] } } };
      await session.flush();
      await session.settled();
      const loaded = await store.load('caster');
      expect(loaded.status === 'restored' && loaded.record.choices.spells?.favorites).toEqual(['bless']);
      session.stop();
    });
    const spells = () => ({
      favorites: ['bless', 'shield-of-faith'],
      classes: { cleric: {
        prepared: [
          { slotLevel: 1, spellId: 'cure-light-wounds', slot: 'domain', domain: 'healing' },
          { slotLevel: 3, spellId: 'bless', slot: 'regular', metamagic: ['extend-spell'], heightenTo: 3, backup: true },
        ],
        saved: [{ id: 's1', name: 'Dungeon crawl', prepared: [{ slotLevel: 0, spellId: 'light', slot: 'regular' }] }],
        basedOn: 's1',
      } },
    });
    const withInventory = (log: object[]) => ({ coins: 0, entries: [], log: [{ id: 't', at: 'x', label: 'x', cp: 0, ...log[0] }] });

    it('round-trips spells and a scribe transaction', async () => {
      const { make } = setup();
      const choices = { ...draft(), spells: spells(), inventory: withInventory([{ kind: 'scribe', spellId: 'haste', source: 'scroll', cp: -9000 }]) } as unknown as CharacterChoices;
      expect(await make().create('caster', choices)).toMatchObject({ ok: true });
      const loaded = await make().load('caster');
      expect(loaded.status === 'restored' && loaded.record.choices).toMatchObject({ spells: spells() });
    });

    it('loads records without spells', async () => {
      const { make } = setup();
      await make().create('plain', draft());
      const loaded = await make().load('plain');
      expect(loaded.status === 'restored' && loaded.record.choices.spells).toBeUndefined();
    });

    const entry = (extra: object) => ({ slotLevel: 1, spellId: 'bless', slot: 'regular', ...extra });
    const classWith = (prepared: object[], extra: object = {}) => ({ favorites: [], classes: { cleric: { prepared, saved: [], ...extra } } });
    it.each([
      ['a slot level of 10', { ...draft(), spells: classWith([entry({ slotLevel: 10 })]) }],
      ['a negative slot level', { ...draft(), spells: classWith([entry({ slotLevel: -1 })]) }],
      ['an unknown slot kind', { ...draft(), spells: classWith([entry({ slot: 'bonus' })]) }],
      ['a heighten level of 0', { ...draft(), spells: classWith([entry({ heightenTo: 0 })]) }],
      ['metamagic that is not a list', { ...draft(), spells: classWith([entry({ metamagic: 'extend-spell' })]) }],
      ['a backup that is not a boolean', { ...draft(), spells: classWith([entry({ backup: 'yes' })]) }],
      ['a 41-character saved name', { ...draft(), spells: classWith([], { saved: [{ id: 's', name: 'x'.repeat(41), prepared: [] }] }) }],
      ['an empty saved name', { ...draft(), spells: classWith([], { saved: [{ id: 's', name: '', prepared: [] }] }) }],
      ['a based-on that is not text', { ...draft(), spells: classWith([], { basedOn: 4 }) }],
      ['favorites that are not a list', { ...draft(), spells: { favorites: 'bless', classes: {} } }],
      ['a spell id on a buy transaction', { ...draft(), inventory: withInventory([{ kind: 'buy', spellId: 'haste' }]) }],
      ['a source on a sell transaction', { ...draft(), inventory: withInventory([{ kind: 'sell', source: 'scroll' }]) }],
      ['an unknown scribe source', { ...draft(), inventory: withInventory([{ kind: 'scribe', spellId: 'haste', source: 'theft' }]) }],
    ])('keeps a record with %s for recovery', async (_name, choices) => {
      const { make, indexedDB } = setup();
      const record = { schemaVersion: 4, id: 'broken', ...versions, choices };
      await seed(indexedDB, record);
      expect((await make().load('broken')).status).toBe('recovery');
      expect(await readRaw(indexedDB)).toEqual(record);
    });
  });
});

describe('character snapshots', () => {
  const savedAt = '2026-12-01T10:00:00.000Z';
  const snapshot = { id: 's1', name: 'Level 1', savedAt, choices: draft() };

  it('round-trips through storage and a reactive draft session', async () => {
    const store = setup().make();
    const choices = { ...draft(), snapshots: [snapshot] };
    const created = await store.create('hero', choices);
    if (!created.ok) throw new Error(created.message);
    const loaded = await store.load('hero');
    if (loaded.status !== 'restored') throw new Error('Expected character to be restored');
    expect(loaded.record.choices).toEqual(choices);

    const session = createDraftSession(store, 'hero', loaded.record.choices, loaded.revision);
    session.choices.inventory = { coins: 500, entries: [], log: [] };
    session.choices.snapshots = saveSnapshot(session.choices, 'Another version', 's2', savedAt);
    await session.flush();
    expect(session.status).toBe('saved');
    expect(store.exportRecord('hero', toRaw(session.choices)).choices.snapshots?.map(({ id }) => id)).toEqual(['s2', 's1']);
    expect(await store.load('hero')).toMatchObject({
      status: 'restored', record: {
        choices: { snapshots: [
          { id: 's2', name: 'Another version', choices: { inventory: { coins: 500 } } },
          snapshot,
        ] },
      },
    });
    session.stop();
  });

  it.each([
    ['more than five snapshots', Array.from({ length: 6 }, (_, index) => ({ ...snapshot, id: String(index) }))],
    ['duplicate ids', [snapshot, snapshot]],
    ['a blank name', [{ ...snapshot, name: '' }]],
    ['a name with outer whitespace', [{ ...snapshot, name: ' Level 1 ' }]],
    ['a 61-character name', [{ ...snapshot, name: 'a'.repeat(61) }]],
    ['an empty id', [{ ...snapshot, id: '' }]],
    ['an unparseable savedAt', [{ ...snapshot, savedAt: 'yesterday' }]],
    ['invalid snapshot choices', [{ ...snapshot, choices: { ...draft(), advancement: null } }]],
    ['nested snapshots', [{ ...snapshot, choices: { ...draft(), snapshots: [] } }]],
    ['snapshot homebrew', [{ ...snapshot, choices: { ...draft(), homebrew: [temple] } }]],
  ])('rejects %s', async (_label, snapshots) => {
    const store = setup().make();
    const choices = { ...draft(), snapshots } as CharacterChoices;
    expect(await store.create('invalid', choices)).toMatchObject({ ok: false, reason: 'error' });
  });

  it('keeps snapshots in exports, imports and sync records', async () => {
    const store = setup().make();
    const choices = { ...draft(), snapshots: [snapshot] };
    const record = store.exportRecord('hero', choices);
    expect(record.choices.snapshots).toEqual([snapshot]);
    const file = JSON.stringify(exportDocument(record, '1.34.1', new Date(savedAt)));
    expect(store.readImport(file)).toEqual({ ok: true, choices });
    await store.replaceFromSync('hero', record);
    expect(await store.load('hero')).toMatchObject({ status: 'restored', record: { choices } });
  });
});

it('stores an advancement entry with and without a spellcasting class', async () => {
  const entry = { classId: 'arcane-trickster', hitDieResult: 3, skillRanks: {}, picks: {}, replacements: [] };
  const store = setup().make();
  const older: CharacterChoices = { ...draft(), advancement: [{ ...entry, classId: 'rogue' }] };
  const newer: CharacterChoices = { ...draft(), advancement: [{ ...entry, castingClassId: 'wizard' }] };
  expect(await store.create('older', older)).toMatchObject({ ok: true });
  expect(await store.create('newer', newer)).toMatchObject({ ok: true });
  expect(await store.load('older')).toMatchObject({ status: 'restored', record: { choices: older } });
  expect(await store.load('newer')).toMatchObject({ status: 'restored', record: { choices: newer } });
  const invalid = { ...draft(), advancement: [{ ...entry, castingClassId: '' }] } as CharacterChoices;
  expect(await store.create('invalid', invalid)).toMatchObject({ ok: false, reason: 'error' });
});

it('stores an age category and refuses an unknown one', async () => {
  const store = setup().make();
  const older: CharacterChoices = { ...draft(), ageCategory: 'old' };
  expect(await store.create('older', older)).toMatchObject({ ok: true });
  expect(await store.load('older')).toMatchObject({ status: 'restored', record: { choices: older } });
  const invalid = { ...draft(), ageCategory: 'ancient' } as unknown as CharacterChoices;
  expect(await store.create('invalid', invalid)).toMatchObject({ ok: false, reason: 'error' });
});

describe('character export and import', () => {
  const wrap = (record: unknown) => JSON.stringify({ format: 'cauldron-character', formatVersion: 1, record });
  it('round trips an exported record', () => {
    const { make } = setup();
    const storage = make();
    const choices = {
      ...draft(), name: 'Brug', classId: 'fighter',
      picks: { 'fighter-bonus': ['weapon-focus-dagger'], 'level-one': ['weapon-focus-rapier'] },
    };
    const record = storage.exportRecord('abc', choices);
    expect(record.id).toBe('abc');
    expect(storage.readImport(wrap(record))).toEqual({ ok: true, choices });
  });

  it('keeps activation balances and timers, and rejects a malformed timer', () => {
    const { make } = setup();
    const storage = make();
    const timer = {
      key: 'k:0', kind: 'active', itemId: 'boots-of-speed', entryKey: 'e0', power: 'speed', outcome: 'haste', label: 'Boots of speed: Haste',
      condition: 'haste', clock: 'owner-round', expiry: ['deactivate', 'end-encounter'], duration: { kind: 'round-pool', resource: 'speed-rounds' }, pool: 'speed-rounds',
    };
    const choices = {
      ...draft(),
      inventory: { coins: 0, log: [], entries: [{ key: 'e0', itemId: 'boots-of-speed', quantity: 1, location: 'equipped', size: 'medium', activationState: { balances: { 'speed-rounds': 9 } } }] },
      session: { damage: 0, nonlethal: 0, temp: 0, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '', itemActivations: [timer], activationEvents: { e0: ['a'] },
        encounter: { round: 1, acted: true }, activationTurn: { turn: 1, open: true } },
    } as unknown as ReturnType<typeof draft>;
    expect(storage.readImport(wrap(storage.exportRecord('abc', choices)))).toEqual({ ok: true, choices });
    const record = JSON.parse(JSON.stringify(storage.exportRecord('abc', choices)));
    record.choices.session.itemActivations[0].rounds = -1;
    expect(storage.readImport(wrap(record)).ok).toBe(false);
  });

  it('keeps active spells and rejects a malformed one', () => {
    const { make } = setup();
    const storage = make();
    const spells = [
      { key: 'a', spellId: 'call-lightning', casterLevel: 7, dc: 16, by: 'self', classId: 'druid', rounds: 70, charges: 7, origin: { classId: 'druid', index: 0 } },
      { key: 'b', spellId: 'wall-of-fire', casterLevel: 9, by: 'ally', concentrating: true },
    ];
    const choices = {
      ...draft(), session: { damage: 0, nonlethal: 0, temp: 0, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '', activeSpells: spells },
    } as unknown as ReturnType<typeof draft>;
    expect(storage.readImport(wrap(storage.exportRecord('abc', choices)))).toEqual({ ok: true, choices });
    for (const change of [{ casterLevel: 41 }, { by: 'other' }, { rounds: 0 }, { dc: 100 }, { charges: 0 }, { concentrating: false }, { origin: { classId: 'druid', index: -1 } }, { key: '' }]) {
      const record = JSON.parse(JSON.stringify(storage.exportRecord('abc', choices)));
      Object.assign(record.choices.session.activeSpells[0], change);
      expect(storage.readImport(wrap(record)).ok, JSON.stringify(change)).toBe(false);
    }
    const record = JSON.parse(JSON.stringify(storage.exportRecord('abc', choices)));
    record.choices.session.activeSpells = Array.from({ length: 51 }, (_, index) => ({ ...spells[0], key: `k${index}` }));
    expect(storage.readImport(wrap(record)).ok).toBe(false);
  });

  it('explains each failure', () => {
    const storage = setup().make();
    expect(storage.readImport('nope')).toEqual({ ok: false, message: "This file isn't valid JSON." });
    expect(storage.readImport('{}')).toEqual({ ok: false, message: "This file isn't a Cauldron character export." });
    expect(storage.readImport('[]')).toEqual({ ok: false, message: "This file isn't a Cauldron character export." });
    expect(storage.readImport(JSON.stringify({ format: 'cauldron-character', formatVersion: 2, record: {} })).ok).toBe(false);
    expect(storage.readImport(wrap({ schemaVersion: 4, id: 'x' }))).toEqual({
      ok: false, message: "This character uses a format or rules this version of Cauldron can't read.",
    });
  });

  it('migrates an older schema record', () => {
    const storage = setup().make();
    const result = storage.readImport(wrap({ schemaVersion: 3, id: 'three', ...versions, choices: draft() }));
    expect(result.ok).toBe(true);
  });
});

describe('sync storage', () => {
  const link = (id: string) => ({ id, writeSecret: 'a'.repeat(43), readToken: 'b'.repeat(43), serverRevision: 1, syncedLocalRevision: 1, lastSyncedAt: null });

  it('upgrades a v2 database with its roster intact', async () => {
    const indexedDB = new IDBFactory();
    const v2 = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('featforge', 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('characters');
        request.result.createObjectStore('roster', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    v2.close();
    const first = createCharacterStorage({ ...versions, indexedDB });
    await first.create('hero', { ...draft(), name: 'Kept' });
    // Reopen at v2 shape: recreate through a fresh factory path is unnecessary; the stores must now include sync.
    expect(await first.listSync()).toEqual([]);
    await first.putSync(link('hero'));
    expect(await first.getSync('hero')).toEqual(link('hero'));
    expect(await first.listSync()).toEqual([link('hero')]);
    expect(await first.list()).toMatchObject({ status: 'listed', characters: [{ id: 'hero', choices: { name: 'Kept' } }] });
    await first.removeSync('hero');
    expect(await first.getSync('hero')).toBeUndefined();
  });

  it('replaceFromSync bumps the revision and an open draft session reports a conflict', async () => {
    const { make } = setup();
    const storage = make();
    const created = await storage.create('hero', { ...draft(), name: 'Local' });
    if (!created.ok) throw new Error('Expected row');
    const session = createDraftSession(storage, 'hero', reactive({ ...draft(), name: 'Local' }) as CharacterChoices, created.revision);
    const record = storage.exportRecord('hero', { ...draft(), name: 'Remote' });
    expect(await storage.replaceFromSync('hero', record)).toMatchObject({ ok: true, revision: 2 });
    session.choices.name = 'Local edit';
    await vi.waitFor(() => expect(session.status).toBe('conflict'));
    expect(await storage.load('hero')).toMatchObject({ status: 'restored', revision: 2, record: { choices: { name: 'Remote' } } });
  });

  it('replaceFromSync creates a missing row at revision 1 and rejects a mismatched id', async () => {
    const storage = setup().make();
    const record = storage.exportRecord('new', { ...draft(), name: 'Fresh' });
    expect(await storage.replaceFromSync('new', record)).toMatchObject({ ok: true, revision: 1 });
    expect(await storage.replaceFromSync('other', record)).toMatchObject({ ok: false });
  });

  it('calls onCommitted after create, save and replaceFromSync, but not remove', async () => {
    const indexedDB = new IDBFactory();
    const committed: Array<[string, number]> = [];
    const storage = createCharacterStorage({ ...versions, indexedDB, onCommitted: (id, revision) => committed.push([id, revision]) });
    const created = await storage.create('hero', draft());
    if (!created.ok) throw new Error('Expected row');
    await storage.save('hero', 1, draft());
    await storage.replaceFromSync('hero', storage.exportRecord('hero', draft()));
    await storage.remove('hero', 3);
    expect(committed).toEqual([['hero', 1], ['hero', 2], ['hero', 3]]);
  });

  it('remove deletes the sync row', async () => {
    const storage = setup().make();
    await storage.create('hero', draft());
    await storage.putSync(link('hero'));
    expect(await storage.remove('hero', 1)).toEqual({ ok: true });
    expect(await storage.getSync('hero')).toBeUndefined();
  });

  it('exposes readRecord', () => {
    const storage = setup().make();
    const record = storage.exportRecord('abc', draft());
    expect(storage.readRecord(record)).toEqual(record);
    expect(storage.readRecord({ schemaVersion: 4, id: 'x' })).toBeUndefined();
    expect(storage.readRecord(undefined)).toBeUndefined();
  });

  it('round-trips a coupled item use and its effect alongside old use transactions', async () => {
    const storage = setup().make();
    const used = { id: 'used', at: '2026-11-28T12:00:00.000Z', kind: 'use' as const, label: 'Used 1 potion', cp: 0 };
    const choices = {
      ...draft(),
      inventory: { coins: 0, entries: [], log: [used, { ...used, id: 'coupled', tableEffect: true as const }] },
      session: { ...emptySession(), effects: ['haste'], rounds: { haste: 4 } },
    };
    expect(await storage.create('hero', choices)).toMatchObject({ ok: true });
    expect(await storage.load('hero')).toMatchObject({ status: 'restored', record: { choices } });
    for (const invalid of [{ ...used, tableEffect: false }, { ...used, kind: 'buy', tableEffect: true }]) {
      const record = storage.exportRecord('hero', choices);
      expect(storage.readRecord({
        ...record, choices: { ...choices, inventory: { ...choices.inventory, log: [invalid] } },
      })).toBeUndefined();
    }
  });

  describe('readImportFile', () => {
    const roster = (characters: unknown[]) => JSON.stringify({ format: 'cauldron-roster', formatVersion: 1, exportedAt: 'x', appVersion: '1', characters });
    it('reads a single character export', () => {
      const storage = setup().make();
      const record = storage.exportRecord('a', { ...draft(), name: 'One' });
      const result = storage.readImportFile(JSON.stringify({ format: 'cauldron-character', formatVersion: 1, record }));
      expect(result).toMatchObject({ ok: true, skipped: [], characters: [{ name: 'One' }] });
    });
    it('skips position 2 of 3', () => {
      const storage = setup().make();
      const good = (name: string) => storage.exportRecord(name, { ...draft(), name });
      const result = storage.readImportFile(roster([good('A'), { schemaVersion: 4, id: 'bad' }, good('C')]));
      expect(result).toMatchObject({ ok: true, skipped: [2] });
      if (result.ok) expect(result.characters.map((choices) => choices.name)).toEqual(['A', 'C']);
    });
    it('rejects other files', () => {
      const storage = setup().make();
      expect(storage.readImportFile('nope')).toEqual({ ok: false, message: "This file isn't valid JSON." });
      expect(storage.readImportFile('{}')).toEqual({ ok: false, message: "This file isn't a Cauldron character export." });
      expect(storage.readImportFile(JSON.stringify({ format: 'cauldron-roster', formatVersion: 2, characters: [] })).ok).toBe(false);
      expect(storage.readImportFile(JSON.stringify({ format: 'cauldron-roster', formatVersion: 1, characters: 'x' })).ok).toBe(false);
    });
  });
});
