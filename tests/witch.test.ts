import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacterStorage } from '../src/storage/character-storage';
import { exportDocument } from '../src/engine/export-file';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { evaluateCompanion } from '../src/engine/companion';
import { spellbookIds, startInventory, startingGold, startingGoldPending, undoLast } from '../src/engine/inventory';
import { eligibleSpells, finishMagic, scrollKindFor, startMagic } from '../src/engine/crafting';
import { prepContext, validPreparedInstance } from '../src/engine/spell-preparation';
import { spellItemEntryPrice } from '../src/engine/spell-items';
import { spellLevelFor } from '../src/engine/spell-progression';
import { rest } from '../src/engine/session';
import { changeWitchHexes, learnWitchSpell, remainingHexMinutes, witchHexRows, witchHexState } from '../src/engine/witch';
import { carried, entry, inventory } from './seeds';

function witch(level: number, overrides: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'witch', alignment: 'Neutral', favoredClassIds: ['witch'],
    baseScores: { str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 10 },
    picks: {
      'witch-patron:witch:1': ['witch-patron-death'],
      'witch-familiar:witch:1': ['witch-familiar-cat'],
      'witch-hex:witch:1': ['witch-hex-slumber'],
      'spells:witch:1:1': ['mage-armor', 'frostbite'],
    },
    advancement: Array.from({ length: level - 1 }, () => entry('witch')),
    ...overrides,
  };
}

const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const casting = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === 'witch')?.casting;
const nativeCounts = (choices: CharacterChoices) => {
  const spells = characterCatalog(coreCatalog, { ...choices, disabledSources: [...(choices.disabledSources ?? []), 'arg', 'uc', 'ui', 'uw'] }).spells;
  return Array.from({ length: 10 }, (_, level) => spells.filter(({ levels }) => levels.witch === level).length);
};

it('offers seven native first-level picks, all cantrips and a familiar at Int 18', () => {
  const choices = witch(1);
  const slots = sheet(choices).choiceGroups.flatMap(({ slots }) => slots);
  expect(slots.find(({ id }) => id === 'spells:witch:1:1')?.allowed).toBe(7);
  expect(slots.find(({ id }) => id === 'witch-familiar:witch:1')?.selected[0]).toMatchObject({ effective: true });
  expect(casting(choices)?.granted).toHaveLength(16);
  expect(casting(choices)?.slots.slice(0, 2)).toMatchObject([{ base: 3, atWill: true }, { base: 1, bonus: 1 }]);
});

it.each([
  [8, false, false], [10, true, false], [16, true, false], [18, true, true],
])('gates major and grand hexes at Witch %i', (level, major, grand) => {
  const choices = witch(level - 1);
  const catalog = characterCatalog(coreCatalog, choices);
  const draft = evaluateAdvancement(catalog, choices, sheet(choices), entry('witch'));
  const slot = draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === `witch-hex:witch:${level}`);
  expect(slot).toBeDefined();
  const available = slot?.options.filter(({ reason }) => !reason).map(({ id }) => id);
  expect(available).toContain('witch-hex-evil-eye');
  expect(available?.includes('witch-hex-agony')).toBe(major);
  expect(available?.includes('witch-hex-life-giver')).toBe(grand);
});

it('loads the exact APG and UM native list counts', () => {
  const companions = ['adventurers-armory-2', 'arcane-anthology', 'divine-anthology'];
  expect(nativeCounts(witch(1, { disabledSources: ['um', ...companions] }))).toEqual([16, 24, 34, 32, 30, 28, 26, 22, 22, 15]);
  expect(nativeCounts(witch(1, { disabledSources: companions }))).toEqual([16, 45, 53, 52, 45, 35, 32, 29, 24, 20]);
  expect(nativeCounts(witch(1, { disabledSources: ['apg'] }))).toEqual(Array(10).fill(0));
});

it('unlocks the Death patron discount at Witch 8 and recovers it after source toggles', () => {
  const choices = witch(8);
  expect(casting(witch(7))?.spellLevels?.['rest-eternal']).toBeUndefined();
  expect(casting(choices)?.spellLevels?.['rest-eternal']).toBe(4);
  expect(casting({ ...choices, disabledSources: ['um'] })?.spellLevels?.['rest-eternal']).toBeUndefined();
  expect(casting({ ...choices, disabledSources: ['apg'] })).toBeUndefined();
  expect(casting(choices)?.spellLevels?.['rest-eternal']).toBe(4);
  expect(choices.picks['witch-patron:witch:1']).toEqual(['witch-patron-death']);
  expect(coreCatalog.spells.find(({ id }) => id === 'rest-eternal')?.levels.witch).toBe(5);
});

const progression = [
  [3, 1], [4, 2], [4, 2, 1], [4, 3, 2], [4, 3, 2, 1], [4, 3, 3, 2], [4, 4, 3, 2, 1],
  [4, 4, 3, 3, 2], [4, 4, 4, 3, 2, 1], [4, 4, 4, 3, 3, 2], [4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 3, 3, 2], [4, 4, 4, 4, 4, 3, 2, 1], [4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 3, 2, 1], [4, 4, 4, 4, 4, 4, 3, 3, 2], [4, 4, 4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 4, 4, 3, 3, 2], [4, 4, 4, 4, 4, 4, 4, 4, 3, 3], [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
];
it.each(progression.map((slots, index) => ({ level: index + 1, slots })))('provides all printed slots at Witch $level', ({ level, slots }) => {
  const result = casting(witch(level));
  expect(result?.casterLevel).toBe(level);
  expect(result?.slots.map(({ base }) => base)).toEqual(slots);
});

it.each(Object.keys(coreCatalog.spellGrants.witch))('unlocks the patron progression for %s', (id) => {
  const choices = witch(18);
  if (id.startsWith('witch-archetype-')) choices.picks['witch-archetype:witch:1'] = [id];
  else choices.picks['witch-patron:witch:1'] = [id];
  if (id === 'witch-patron-water') choices.picks['witch-water:witch:1'] = ['witch-water-bless-water'];
  const result = casting(choices);
  const grants = coreCatalog.spellGrants.witch[id].filter(({ choice }) => !choice || choice === 'witch-water-bless-water');
  expect(grants).toHaveLength(9);
  for (const grant of grants) {
    const spell = result?.granted.find(({ id }) => id === grant.spell);
    expect(spell, grant.spell).toBeDefined();
    expect(spellLevelFor(spell!, 'witch', result)).toBe(Math.min(spell!.levels.witch ?? grant.level, grant.level));
  }
});

it('keeps patron spells even when Intelligence prevents preparation', () => {
  const choices = witch(8, { baseScores: { ...witch(1).baseScores, int: 10 } });
  expect(casting(choices)?.granted.map(({ id }) => id)).toContain('rest-eternal');
  expect(casting(choices)?.slots[4].accessible).toBe(false);
  const slots = sheet(choices).choiceGroups.flatMap(({ slots }) => slots);
  expect(slots.find(({ id }) => id === 'spells:witch:1:1')).toBeUndefined();
});

it('registers the complete set of hex options by source and gives Extra Hex an independent pick', () => {
  const counts = (source: string) => ['basic', 'major', 'grand'].map((tier) => coreCatalog.features
    .filter(({ id, witchHex }) => coreCatalog.sourceIdByKind.features[id] === source && witchHex?.tier === tier).length);
  expect(counts('apg')).toEqual([14, 8, 5]);
  expect(counts('um')).toEqual([10, 8, 3]);
  const choices = witch(1);
  Object.assign(choices.picks, {
    'level-one': ['extra-hex'], 'human-bonus': ['extra-hex'],
    'witch-extra-hex:character:1:1': ['witch-hex-slumber'],
    'witch-extra-hex:character:1:2': ['witch-hex-cauldron'],
  });
  const result = sheet(choices);
  expect(result.progression.ownedFeatIds.has('brew-potion')).toBe(true);
  expect(result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'witch-extra-hex:character:1:1')
    ?.selected[0]).toMatchObject({ effective: false });
  expect(startingGold(coreCatalog, 'witch')).toEqual({ dice: 3, averageCp: 10500 });
});

const wizardBond = {
  'wizard-school:wizard:1': ['wizard-school-universalist'],
  'wizard-bond:wizard:1': ['wizard-bond-familiar'],
  'wizard-familiar:wizard:1': ['wizard-familiar-cat'],
  'spells:wizard:1:1': ['feather-fall'],
};
it('shares the first familiar across both class orders and separates touch hexes from spell delivery', () => {
  const firstWitch = witch(1, { advancement: [entry('wizard', wizardBond), entry('wizard')] });
  const firstWizard = witch(1, { classId: 'wizard', picks: wizardBond, advancement: [
    entry('witch', { ...witch(1).picks, 'witch-familiar:witch:1': ['witch-familiar-rat'] }), entry('wizard'),
  ] });
  for (const choices of [firstWitch, firstWizard]) {
    const companion = evaluateCompanion(coreCatalog, choices, sheet(choices));
    expect(companion).toMatchObject({ kind: 'familiar', level: 3, entryId: 'cat' });
    expect(companion?.special).toContain('Deliver touch spells');
    expect(companion?.special).not.toContain('Deliver touch hexes');
  }
});
it('uses the APG and UM scorpion benefit without stacking', () => {
  const choices = witch(1);
  choices.picks['witch-familiar:witch:1'] = ['witch-familiar-greensting-scorpion'];
  expect(sheet(choices).stats.initiative).toBe(4);
  expect(sheet({ ...choices, disabledSources: ['um'] }).stats.initiative).toBe(2);
});

const scroll = { ...carried('scroll', 2), spellId: 'cure-moderate-wounds', casterLevel: 3, spellKind: 'arcane' as const };
const learnIds = (id: string) => ({ id, at: '2026-11-29T00:00:00Z', key: id });
const learn = (choices: CharacterChoices, method: 'scroll' | 'familiar', checkTotal: number, id: string) =>
  learnWitchSpell(characterCatalog(coreCatalog, choices), choices, sheet(choices), {
    spellId: 'cure-moderate-wounds', method, scrollKey: 'e0', checkTotal,
  }, learnIds(id));
const learnedWitch = (choices: CharacterChoices) => spellbookIds(choices, coreCatalog, casting(choices), 'witch');

it('consumes one scroll on failure and undoes the attempt as one transaction', () => {
  const choices = witch(3, { inventory: inventory([scroll], 1000) });
  const outcome = learn(choices, 'scroll', 16, 'fail');
  if (!outcome.ok) throw new Error(outcome.message);
  expect(outcome.inventory).toMatchObject({ coins: 1000, entries: [{ quantity: 1 }], log: [{ kind: 'learn-witch', cp: 0, witchLearning: { learned: false } }] });
  expect(learnedWitch({ ...choices, inventory: outcome.inventory }).has(scroll.spellId)).toBe(false);
  const undone = undoLast(outcome.inventory, coreCatalog);
  expect(undone).toMatchObject({ ok: true, inventory: { entries: [{ quantity: 2 }], log: [{ undone: true }] } });
  expect(learn({ ...choices, inventory: inventory([{ ...scroll, location: 'stored' }]) }, 'scroll', 17, 'stale').ok).toBe(false);
  expect(learn({ ...choices, inventory: inventory([{ ...scroll, cursed: true }]) }, 'scroll', 17, 'cursed').ok).toBe(false);
});

it('requires a new rank after failed teaching and undoes learned knowledge without altering preparation', () => {
  const choices = witch(3, { skillRanks: { spellcraft: 1 }, advancement: [entry('witch', {}, { spellcraft: 1 }), entry('witch')] });
  const failed = learn(choices, 'familiar', 16, 'teach-fail');
  if (!failed.ok) throw new Error(failed.message);
  const retry = { ...choices, inventory: failed.inventory };
  expect(learn(retry, 'familiar', 17, 'teach-early')).toMatchObject({ ok: false, message: expect.stringContaining('3 Spellcraft ranks') });
  const advanced = { ...retry, advancement: [...retry.advancement, entry('witch', {}, { spellcraft: 1 })] };
  const success = learn(advanced, 'familiar', 17, 'teach-ok');
  if (!success.ok) throw new Error(success.message);
  const known = { ...advanced, inventory: success.inventory };
  const ctx = (character: CharacterChoices) => prepContext(coreCatalog, character, sheet(character).progression, 'witch')!;
  const prepared = [{ spellId: scroll.spellId, slot: 'regular' as const, slotLevel: 2 }];
  expect(validPreparedInstance(prepared, 0, ctx(known))).toBe(true);
  expect(spellbookIds(known, coreCatalog, undefined, 'wizard').has(scroll.spellId)).toBe(false);
  const undone = undoLast(success.inventory, coreCatalog);
  if (!undone.ok) throw new Error(undone.message);
  expect(validPreparedInstance(prepared, 0, ctx({ ...known, inventory: undone.inventory }))).toBe(false);
  expect(prepared).toHaveLength(1);
});

it('offers patron-only crafting and the effective arcane list level only after unlock', () => {
  const choices = witch(8);
  const spells = eligibleSpells(coreCatalog, choices, sheet(choices), 'scroll', 'witch');
  expect(spells.find(({ spell }) => spell.id === 'rest-eternal')?.level).toBe(4);
  expect(spells.find(({ spell }) => spell.id === 'deathwatch')?.level).toBe(1);
  expect(scrollKindFor('witch')).toBe('arcane');
});

it('records class-level DCs and normalized targets and prunes only on explicit clock advancement', () => {
  const choices = witch(5);
  choices.advancement.push(...Array.from({ length: 3 }, () => entry('wizard')));
  const result = sheet(choices);
  const slumber = 'witch-hex-slumber';
  expect(witchHexRows(coreCatalog, result).find(({ id }) => id === slumber)?.dc).toBe(16);
  const change = (session: ReturnType<typeof emptySession>, action: Parameters<typeof changeWitchHexes>[3]) => {
    const outcome = changeWitchHexes(coreCatalog, result, session, action);
    if (!outcome.ok) throw new Error(outcome.message);
    return outcome.session;
  };
  const before = change(emptySession(), { kind: 'use', id: slumber, label: ' Guard  1 ', outcome: 'save-succeeded' });
  expect(witchHexState(before).cooldowns[0]).toMatchObject({ label: 'Guard  1', untilMinute: 1440 });
  const after = change(before, { kind: 'advance', minutes: 1439 });
  expect(remainingHexMinutes(after, slumber, 'guard 1')).toBe(1);
  expect(changeWitchHexes(coreCatalog, result, after, { kind: 'use', id: slumber, label: 'guard 1' }).ok).toBe(false);
  expect(change(after, { kind: 'use', id: slumber, label: 'Guard 2' }).witchHexes?.cooldowns).toHaveLength(2);
  expect(rest(coreCatalog, { ...choices, session: after }, 0).session?.witchHexes).toEqual(after.witchHexes);
  expect(change(after, { kind: 'advance', minutes: 1 }).witchHexes?.cooldowns).toEqual([]);
});

it('tracks benefit, save and daily-use policies separately and suspends disabled hexes', () => {
  const choices = witch(10);
  choices.picks['witch-hex:witch:1'] = ['witch-hex-fortune'];
  choices.advancement[0].picks['witch-hex:witch:2'] = ['witch-hex-flight'];
  choices.advancement[8].picks['witch-hex:witch:10'] = ['witch-hex-hoarfrost'];
  const result = sheet(choices);
  const record = (session: ReturnType<typeof emptySession>, action: Parameters<typeof changeWitchHexes>[3]) => {
    const outcome = changeWitchHexes(coreCatalog, result, session, action);
    if (!outcome.ok) throw new Error(outcome.message);
    return outcome.session;
  };
  const fortune = { kind: 'use' as const, id: 'witch-hex-fortune', label: 'A' };
  const hoarfrost = { kind: 'use' as const, id: 'witch-hex-hoarfrost', label: 'A' };
  expect(record(emptySession(), fortune).witchHexes).toBeUndefined();
  const given = record(emptySession(), { ...fortune, outcome: 'benefit' });
  expect(record(given, { ...hoarfrost, outcome: 'save-failed' }).witchHexes?.cooldowns).toHaveLength(1);
  const saved = record(given, { ...hoarfrost, outcome: 'save-succeeded' });
  expect(saved.witchHexes?.cooldowns).toHaveLength(2);
  const used = record(saved, { kind: 'use', id: 'witch-hex-flight', useId: 'witch-hex-flight-levitate' });
  const rested = rest(coreCatalog, { ...choices, session: used }, 0).session!;
  expect(rested.spentUses).toEqual({});
  expect(rested.witchHexes).toEqual(saved.witchHexes);
  const disabled = { ...choices, disabledSources: ['um'] };
  expect(changeWitchHexes(characterCatalog(coreCatalog, disabled), sheet(disabled), saved, hoarfrost).ok).toBe(false);
});

it('round-trips Witch learning, cooldowns and old characters through character files', () => {
  const choices = witch(3, { inventory: inventory([scroll]) });
  const learned = learn(choices, 'scroll', 17, 'test-scroll');
  if (!learned.ok) throw new Error(learned.message);
  const withHex = {
    ...choices, inventory: learned.inventory,
    session: { ...emptySession(), witchHexes: {
      minute: 5, cooldowns: [{ hexId: 'witch-hex-slumber', label: 'Guard 1', untilMinute: 1440 }],
    } },
  };
  const storage = createCharacterStorage({
    indexedDB: new IDBFactory(), rulesetVersion: 'pf1e:witch',
    sourceVersions: Object.fromEntries(coreCatalog.manifests.map(({ id, version }) => [id, version])),
  });
  const file = (choices: CharacterChoices) =>
    exportDocument(storage.exportRecord('witch', choices), '1', new Date('2026-11-29T00:00:00Z'));
  expect(storage.readImport(JSON.stringify(file(withHex)))).toMatchObject({ ok: true, choices: withHex });
  expect(storage.readImport(JSON.stringify(file(choices)))).toMatchObject({ ok: true, choices });
  const malformed = file(withHex);
  delete malformed.record.choices.inventory!.log[0].witchLearning;
  expect(storage.readImport(JSON.stringify(malformed))).toMatchObject({ ok: false });
});

it('applies Spell Hex only to a valid saved choice and records only a qualifying outcome', () => {
  const choices = witch(11);
  Object.assign(choices.advancement[9].picks, {
    'level-feat:character:11': ['spell-hex'], 'witch-spell-hex:character:11': ['witch-spell-hex-frostbite'],
  });
  const result = sheet(choices);
  const texts = allSpellTexts();
  const id = 'witch-spell-hex-frostbite';
  const row = witchHexRows(coreCatalog, result, texts).find((row) => row.id === id);
  expect(row).toMatchObject({ values: ['Caster level 11'], touchAttack: true, uses: [{ maximum: 3 }] });
  const next = changeWitchHexes(coreCatalog, result, emptySession(), { kind: 'use', id, label: 'Guard 1', outcome: 'missed-touch' }, texts);
  expect(next).toMatchObject({ ok: true, session: { spentUses: { [id]: 1 }, witchHexes: { cooldowns: [{ hexId: id }] } } });
  const off = { ...choices, disabledSources: ['um'] };
  expect(witchHexRows(characterCatalog(coreCatalog, off), sheet(off), texts).map(({ id }) => id)).not.toContain(id);
  expect(choices.advancement[9].picks['witch-spell-hex:character:11']).toEqual([id]);
});

it('counts distinct dreams and resets the contacts on rest', () => {
  const choices = witch(10);
  choices.advancement[8].picks['witch-hex:witch:10'] = ['witch-hex-speak-in-dreams'];
  const result = sheet(choices);
  const id = 'witch-hex-speak-in-dreams';
  const record = (session: ReturnType<typeof emptySession>, label: string, outcome?: 'new' | 'repeat') => {
    const changed = changeWitchHexes(coreCatalog, result, session, { kind: 'use', id, label, outcome });
    if (!changed.ok) throw new Error(changed.message);
    return changed.session;
  };
  const initial = record(emptySession(), 'Traveller');
  const repeated = record(record(initial, 'traveller'), '', 'repeat');
  expect(repeated.spentUses[id]).toBe(1);
  const used = record(repeated, '', 'new');
  expect(used.spentUses[id]).toBe(2);
  expect(rest(coreCatalog, { ...choices, session: used }, 0).session).toMatchObject({ spentUses: {}, witchHexes: { cooldowns: [] } });
  expect(rest(coreCatalog, { ...choices, session: used }, 0).session?.witchHexes?.dreamTargets).toBeUndefined();
});

it('crafts the Death patron scroll at the Witch level without adding a global arcane list entry', () => {
  const choices = witch(8, { inventory: inventory([], 100000), skillRanks: { spellcraft: 1 } });
  choices.picks['level-one'] = ['scribe-scroll'];
  const catalog = characterCatalog(coreCatalog, choices);
  const result = sheet(choices);
  const outcome = startMagic(catalog, choices, result, {
    form: 'scroll', classId: 'witch', spellId: 'rest-eternal', casterLevel: 7, accelerated: false, componentCp: 0,
  }, learnIds('craft'));
  if (!outcome.ok) throw new Error(outcome.message);
  const project = outcome.choices.crafting?.project;
  if (project?.kind !== 'magic') throw new Error('Expected a scroll project.');
  expect(project).toMatchObject({ spellLevel: 4, spellKind: 'arcane', basePrice: 70000, materialsCp: 35000 });
  project.hoursDone = project.hoursNeeded;
  const completed = finishMagic(catalog, outcome.choices, result, { skillId: 'spellcraft', total: 20 }, learnIds('finish'));
  if (!completed.ok) throw new Error(completed.message);
  const crafted = completed.choices.inventory!.entries[0];
  expect(crafted).toMatchObject({ spellId: 'rest-eternal', spellLevel: 4, casterLevel: 7, spellKind: 'arcane' });
  expect(spellItemEntryPrice(catalog, 'scroll', crafted)).toBe(70000);
  const worldwide = catalog.spells.find(({ id }) => id === 'rest-eternal')!;
  expect(spellLevelFor(worldwide, 'witch')).toBe(5);
});

it.each([2, 10, 18])('offers all eligible printed hexes at Witch %i', (level) => {
  const choices = witch(level - 1);
  choices.picks['witch-hex:witch:1'] = ['witch-hex-cauldron'];
  const catalog = characterCatalog(coreCatalog, choices);
  const draft = evaluateAdvancement(catalog, choices, sheet(choices), entry('witch'));
  const options = draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === `witch-hex:witch:${level}`)?.options;
  const tiers = level === 2 ? ['basic'] : level === 10 ? ['basic', 'major'] : ['basic', 'major', 'grand'];
  const published = catalog.features.filter(({ id, witchHex }) => witchHex && id.startsWith('witch-hex-') && tiers.includes(witchHex.tier)).map(({ id }) => id);
  expect(new Set(options?.filter(({ reason, id }) => !reason || id === 'witch-hex-cauldron').map(({ id }) => id))).toEqual(new Set(published));
});

it('preserves starting gold and the Witch’s spell when learning precedes Inventory setup', () => {
  const choices = witch(3);
  const learned = learn(choices, 'familiar', 17, 'before-gold');
  if (!learned.ok) throw new Error(learned.message);
  expect(startingGoldPending(learned.inventory)).toBe(true);
  const starting = startInventory(10500, 'Starting gold', learnIds('start-gold'), learned.inventory);
  if (!starting.ok) throw new Error(starting.message);
  expect(startingGoldPending(starting.inventory)).toBe(false);
  expect(starting.inventory.coins).toBe(10500);
  expect(starting.inventory.log.map(({ kind }) => kind)).toEqual(['learn-witch', 'start']);
  expect(learnedWitch({ ...choices, inventory: starting.inventory }).has(scroll.spellId)).toBe(true);
});
