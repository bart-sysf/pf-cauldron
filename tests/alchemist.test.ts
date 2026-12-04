import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { bombRow, changeAlchemist, feralMutagenAttacks } from '../src/engine/alchemist';
import { changeExtract } from '../src/engine/alchemist-extracts';
import { prepContext, prepare, clearAll, saveAs, load } from '../src/engine/spell-preparation';
import { rest } from '../src/engine/session';
import { scribe, spellbookIds, undoLast } from '../src/engine/inventory';
import { alchemyCheck, eligibleSpells, startAlchemy, startMagic } from '../src/engine/crafting';
import { spellItemBasis } from '../src/engine/spell-items';
import { entry } from './seeds';
import { IDBFactory } from 'fake-indexeddb';
import { createCharacterStorage } from '../src/storage/character-storage';
import { evaluateAdvancement } from '../src/engine/progression';

function alchemist(level: number): CharacterChoices {
  return { ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'alchemist', alignment: 'Neutral', favoredClassIds: ['alchemist'],
    baseScores: { str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 10 },
    picks: { 'spells:alchemist:1:1': ['shield', 'true-strike', 'cure-light-wounds', 'identify', 'jump', 'enlarge-person'] },
    advancement: Array.from({ length: level - 1 }, () => entry('alchemist')) };
}
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const casting = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === 'alchemist')?.casting;

test('Alchemist 1 with Intelligence 18 learns six formulae and mixes two extracts', () => {
  const choices = alchemist(1);
  expect(sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'spells:alchemist:1:1')?.allowed).toBe(6);
  expect(casting(choices)?.slots[1]).toMatchObject({ base: 1, bonus: 1, accessible: true });
  expect(casting(choices)?.granted).toEqual([]);
});

test('Alchemist 4 has four first-level and two second-level slots', () => {
  expect(casting(alchemist(4))?.slots.slice(1)).toMatchObject([{ base: 3, bonus: 1 }, { base: 1, bonus: 1 }]);
});

test('Extra Bombs is repeatable and requires the Bomb class feature', () => {
  expect(coreCatalog.feats.find(({ id }) => id === 'extra-bombs')).toMatchObject({ repeatable: true,
    prerequisites: expect.arrayContaining([{ kind: 'class-feature', id: 'alchemist-bomb' }]) });
});

test('extract progression does not qualify for spellcaster prerequisites', () => {
  const choices = alchemist(5);
  choices.picks['level-one'] = ['craft-wondrous-item'];
  expect(casting(choices)?.casterLevel).toBe(5);
  expect(sheet(choices).progression.ownedFeatIds.has('craft-wondrous-item')).toBe(false);
});

test('bombs preserve spent uses when Intelligence changes and reset on rest', () => {
  const choices = alchemist(5);
  choices.picks['level-one'] = ['extra-bombs'];
  const initial = sheet(choices);
  const session = emptySession();
  expect(bombRow(initial, session)).toMatchObject({ maximum: 11, dice: 3, sides: 6, directBonus: 4, splash: 7, dc: 16 });
  const used = changeAlchemist(initial, session, { kind: 'throw', selection: { mode: 'fire', modifiers: [] } });
  expect(used.ok).toBe(true);
  if (!used.ok) return;
  choices.session = { ...used.session, spentUses: { 'alchemist-bomb': 11 } };
  choices.baseScores.int = 10;
  expect(bombRow(sheet(choices), choices.session)).toMatchObject({ maximum: 7, remaining: 0 });
  expect(choices.session.spentUses['alchemist-bomb']).toBe(11);
  expect(changeAlchemist(sheet(choices), choices.session, { kind: 'throw', selection: { mode: 'fire', modifiers: [] } }).ok).toBe(false);
  expect(rest(coreCatalog, choices, 0).session?.spentUses).toEqual({});
});

test('Strength mutagen changes derived scores and armor, expires atomically and preserves damage', () => {
  const choices = alchemist(3);
  const brewed = changeAlchemist(sheet(choices), emptySession(), { kind: 'brew', scores: ['str'], confirmed: true });
  expect(brewed.ok).toBe(true);
  if (!brewed.ok) return;
  const drunk = changeAlchemist(sheet(choices), brewed.session, { kind: 'drink' });
  expect(drunk.ok).toBe(true);
  if (!drunk.ok) return;
  choices.session = { ...drunk.session, damage: 4 };
  const active = sheet(choices);
  expect(active.currentAbilities.str.score).toBe(14);
  expect(active.currentAbilities.int.score).toBe(16);
  expect(active.stats.ac).toBe(sheet(alchemist(3)).stats.ac! + 2);
  expect(choices.session.alchemist?.active?.roundsLeft).toBe(300);
  const expired = changeAlchemist(active, choices.session, { kind: 'advance', minutes: 30 });
  expect(expired.ok).toBe(true);
  if (!expired.ok) return;
  expect(expired.session.alchemist?.active).toBeUndefined();
  expect(expired.session.damage).toBe(4);
  expect(sheet({ ...choices, session: expired.session }).currentAbilities.int.score).toBe(18);
  expect(sheet({ ...choices, disabledSources: ['apg'] }).currentAbilities.str.score).toBe(10);
});

test('an infused extract holds its slot for Rowan and recipient use grants no self buff', () => {
  const choices = alchemist(2);
  choices.advancement[0].picks['alchemist-discovery:alchemist:2'] = ['alchemist-discovery-infusion'];
  const result = sheet(choices);
  const catalog = characterCatalog(coreCatalog, choices);
  const ctx = prepContext(catalog, choices, result.progression, 'alchemist')!;
  const mixed = prepare([], 'true-strike', { level: 1, slot: 'regular' }, { infused: true }, ctx);
  expect(mixed.ok).toBe(true);
  if (!mixed.ok) return;
  choices.spells = { favorites: [], classes: { alchemist: { prepared: mixed.prepared, saved: [] } } };
  const ids = () => ({ id: 'extract', key: 'extract', at: '2026-11-30T00:00:00Z' });
  const handed = changeExtract(catalog, choices, sheet(choices), 0, { kind: 'handoff', recipient: ' Rowan ' }, ids);
  expect(handed.ok).toBe(true);
  if (!handed.ok) return;
  const state = handed.choices.spells!.classes.alchemist;
  expect(state.prepared[0]).toMatchObject({ cast: true, infusion: { recipient: 'Rowan', state: 'outstanding' } });
  expect(clearAll(state.prepared, ctx)).toHaveLength(1);
  const saved = saveAs(state, 'Infusion plan', 'plan');
  expect(saved.ok).toBe(true);
  if (!saved.ok) return;
  expect(saved.state.saved[0].prepared[0].infusion).toBeUndefined();
  const loaded = load(saved.state, 'plan', ctx);
  expect(loaded.ok && loaded.state.prepared).toHaveLength(1);
  const consumed = changeExtract(catalog, handed.choices, sheet(handed.choices), 0, { kind: 'consumed' }, ids);
  expect(consumed.ok).toBe(true);
  if (!consumed.ok) return;
  expect(consumed.choices.session?.effects ?? []).toEqual([]);
  const rested = rest(catalog, consumed.choices, 0);
  expect(rested.spells?.classes.alchemist.prepared[0]).toMatchObject({ infused: true });
  expect(rested.spells?.classes.alchemist.prepared[0].cast).toBeUndefined();
});

test('formula copies are class-owned, charged once and reversible', () => {
  const choices = alchemist(4);
  choices.inventory = { coins: 10000, entries: [], log: [] };
  const options = { accessConfirmed: true, studySucceeded: true, abilityScore: 18 };
  const ids = { id: 'copy', key: 'copy', at: '2026-11-30T00:00:00Z' };
  const failed = scribe(choices.inventory, coreCatalog, 'barkskin', 'spellbook', { ...options, studySucceeded: false }, ids, 'alchemist');
  expect(failed.ok).toBe(false);
  const copied = scribe(choices.inventory, coreCatalog, 'barkskin', 'spellbook', options, ids, 'alchemist');
  expect(copied.ok).toBe(true);
  if (!copied.ok) return;
  expect(copied.inventory.coins).toBe(6000);
  expect(copied.inventory.log[0]).toMatchObject({ spellbookClass: 'alchemist', source: 'spellbook' });
  expect(spellbookIds({ inventory: copied.inventory }, coreCatalog, undefined, 'alchemist').has('barkskin')).toBe(true);
  expect(spellbookIds({ inventory: copied.inventory }, coreCatalog, undefined, 'wizard').has('barkskin')).toBe(false);
  expect(undoLast(copied.inventory, coreCatalog)).toMatchObject({ ok: true, inventory: { coins: 10000 } });
});

test('known formulae qualify for potions but never generic scrolls or wands', () => {
  const choices = alchemist(1);
  const result = sheet(choices);
  expect(eligibleSpells(coreCatalog, choices, result, 'potion', 'alchemist').map(({ spell }) => spell.id)).toContain('cure-light-wounds');
  expect(eligibleSpells(coreCatalog, choices, result, 'scroll', 'alchemist')).toEqual([]);
  expect(eligibleSpells(coreCatalog, choices, result, 'wand', 'alchemist')).toEqual([]);
  const formula = coreCatalog.spells.find(({ id }) => id === 'bomber-s-eye')!;
  expect(spellItemBasis(coreCatalog, formula, 'scroll')).toBeUndefined();
});

const printedSlots = [[1], [2], [3], [3, 1], [4, 2], [4, 3], [4, 3, 1], [4, 4, 2], [5, 4, 3], [5, 4, 3, 1],
  [5, 4, 4, 2], [5, 5, 4, 3], [5, 5, 4, 3, 1], [5, 5, 4, 4, 2], [5, 5, 5, 4, 3], [5, 5, 5, 4, 3, 1],
  [5, 5, 5, 4, 4, 2], [5, 5, 5, 5, 4, 3], [5, 5, 5, 5, 5, 4], [5, 5, 5, 5, 5, 5]];
test.each(printedSlots.map((slots, index) => ({ level: index + 1, slots })))('uses the printed extract slots at Alchemist $level', ({ level, slots }) => {
  expect(casting(alchemist(level))?.slots.map(({ base }) => base)).toEqual([null, ...slots]);
});

test('loads the entire APG formula list and every discovery under its owning source', () => {
  const spells = characterCatalog(coreCatalog, {
    disabledSources: ['arcane-anthology', 'divine-anthology', 'arg', 'uc', 'um', 'ui', 'uw'],
  }).spells;
  expect(Array.from({ length: 6 }, (_, index) => spells.filter(({ levels }) => levels.alchemist === index + 1).length))
    .toEqual([20, 29, 23, 18, 15, 15]);
  const legacy = characterCatalog(coreCatalog, { disabledSources: ['arcane-anthology'] });
  expect(legacy.features.filter(({ id }) => id.startsWith('alchemist-discovery-'))).toHaveLength(29);
  expect(coreCatalog.features.filter(({ id }) => id.startsWith('alchemist-grand-discovery-'))).toHaveLength(6);
  expect(characterCatalog(coreCatalog, { ...alchemist(1), disabledSources: ['apg'] }).spells.some(({ levels }) => levels.alchemist !== undefined)).toBe(false);
});

test.each([
  ['acid-bomb', 'acid', 6], ['concussive-bomb', 'sonic', 4], ['force-bomb', 'force', 4], ['frost-bomb', 'cold', 6],
  ['shock-bomb', 'electricity', 6], ['explosive-bomb', 'fire', 6], ['smoke-bomb', 'fire', 6], ['stink-bomb', 'fire', 6],
  ['inferno-bomb', 'fire', 6], ['poison-bomb', 'fire', 6],
])('derives %s damage and rejects a mode without its effective discovery', (mode, element, sides) => {
  const result = sheet(alchemist(20));
  expect(bombRow(result, emptySession(), { mode: mode as string, modifiers: [] }).invalid).toBeDefined();
  const enabled = { ...result, progression: { ...result.progression,
    ownedFeatureIds: new Set([...result.progression.ownedFeatureIds, `alchemist-discovery-${mode}`]) } };
  expect(bombRow(enabled, emptySession(), { mode: mode as string, modifiers: [] })).toMatchObject({ invalid: undefined, element, sides });
});

test('Combine Extracts commits one higher slot and preserves both formula effects', () => {
  const choices = alchemist(8);
  choices.advancement[6].picks['alchemist-discovery:alchemist:8'] = ['alchemist-discovery-combine-extracts'];
  const result = sheet(choices);
  const ctx = prepContext(coreCatalog, choices, result.progression, 'alchemist')!;
  const mixed = prepare([], 'shield', { level: 3, slot: 'regular' }, { combinedFormulaId: 'true-strike' }, ctx);
  expect(mixed).toMatchObject({ ok: true, prepared: [{ spellId: 'shield', combinedFormulaId: 'true-strike', slotLevel: 3 }] });
  if (!mixed.ok) return;
  choices.spells = { favorites: [], classes: { alchemist: { prepared: mixed.prepared, saved: [] } } };
  const used = changeExtract(coreCatalog, choices, sheet(choices), 0, { kind: 'drink' }, () => ({ id: 'x', key: 'x', at: 'now' }));
  expect(used.ok).toBe(true);
  if (!used.ok) return;
  expect(used.choices.spells?.classes.alchemist.prepared).toHaveLength(1);
  expect(used.choices.spells?.classes.alchemist.prepared[0].cast).toBe(true);
  expect(used.choices.session?.effects ?? []).toEqual([]);
  expect(prepare([], 'magic-jar', { level: 5, slot: 'regular' }, {}, prepContext(coreCatalog, alchemist(20), sheet(alchemist(20)).progression, 'alchemist')!).ok).toBe(false);
});

test('new portable state round-trips while malformed doses and recipient plans are rejected', () => {
  const storage = createCharacterStorage({ rulesetVersion: coreCatalog.manifest.version, sourceVersions: { core: coreCatalog.manifest.version }, indexedDB: new IDBFactory() });
  const choices = alchemist(3);
  choices.session = { ...emptySession(), alchemist: { dose: { tier: 'base', scores: ['str'] }, active: { tier: 'base', scores: ['str'], roundsLeft: 300 } } };
  choices.spells = { favorites: [], classes: { alchemist: { prepared: [{ spellId: 'shield', slot: 'regular', slotLevel: 1, infused: true,
    cast: true, infusion: { recipient: 'Rowan', state: 'outstanding' } }], saved: [] } } };
  const record = storage.exportRecord('alchemist', choices);
  expect(storage.readRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
  const invalid = structuredClone(record);
  invalid.choices.session!.alchemist!.active!.roundsLeft = 0;
  expect(storage.readRecord(invalid)).toBeUndefined();
  const plan = structuredClone(record);
  plan.choices.spells!.classes.alchemist.saved = [{ id: 'bad', name: 'Bad', prepared: plan.choices.spells!.classes.alchemist.prepared }];
  expect(storage.readRecord(plan)).toBeUndefined();
});

test('Bomber’s Eye respects an existing stronger insight attack bonus', () => {
  const choices = alchemist(5);
  choices.session = { ...emptySession(), effects: ['bomber-s-eye'], custom: [{ id: 'insight', label: 'Insight', target: { kind: 'stat', stat: 'ranged' }, value: 2, bonusType: 'insight' }] };
  const result = sheet(choices);
  expect(bombRow(result, choices.session).attack).toBe(result.stats.ranged! + 1);
});

test('Feral Mutagen derives primary natural attacks from current Strength and size', () => {
  const choices = alchemist(3);
  choices.advancement[0].picks['alchemist-discovery:alchemist:2'] = ['alchemist-discovery-feral-mutagen'];
  choices.session = { ...emptySession(), alchemist: { active: { tier: 'base', scores: ['str'], roundsLeft: 300 } } };
  expect(feralMutagenAttacks(sheet(choices), choices.session)).toMatchObject([
    { name: 'claw', count: 2, bonus: 4, damage: '1d6+2', secondary: false },
    { name: 'bite', count: 1, bonus: 4, damage: '1d8+2', secondary: false },
  ]);
});

test('Awakened Intellect unlocks a level-six formula at its acquisition step', () => {
  const choices = alchemist(19);
  choices.baseScores.int = 14;
  const catalog = characterCatalog(coreCatalog, choices);
  const current = sheet(choices);
  const before = evaluateAdvancement(catalog, choices, current, entry('alchemist'));
  const formulaSlot = (groups: typeof before.groups) => groups.flatMap(({ slots }) => slots)
    .find(({ id }) => id === 'spells:alchemist:20:book');
  expect(formulaSlot(before.groups)?.options.map(({ id }) => id)).not.toContain('heal');
  const draft = entry('alchemist', {
    'alchemist-grand-discovery:alchemist:20': ['alchemist-grand-discovery-awakened-intellect'],
    'spells:alchemist:20:book': ['heal'],
  });
  const after = evaluateAdvancement(catalog, choices, current, draft);
  expect(after.preview.currentAbilities.int.score).toBe(16);
  expect(formulaSlot(after.groups)?.options.map(({ id }) => id)).toContain('heal');
  expect(formulaSlot(after.groups)?.selected[0]).toMatchObject({ id: 'heal', effective: true });
  expect(sheet({ ...choices, advancement: [...choices.advancement, draft] }).progression.classHistory
    .find(({ id }) => id === 'alchemist')?.casting?.learned.map(({ id }) => id)).toContain('heal');
});

test.each([
  { level: 3, tier: 'base', scores: ['str'] as const, bonuses: [4], armor: 2 },
  { level: 12, tier: 'greater', scores: ['str', 'dex'] as const, bonuses: [6, 4], armor: 4 },
  { level: 16, tier: 'grand', scores: ['str', 'dex', 'con'] as const, bonuses: [8, 6, 4], armor: 6 },
  { level: 20, tier: 'true', scores: ['str', 'dex', 'con'] as const, bonuses: [8, 8, 8], armor: 8 },
])('brews and applies the $tier mutagen tier', ({ level, tier, scores, bonuses, armor }) => {
  const choices = alchemist(level);
  if (level >= 12) choices.advancement[10].picks['alchemist-discovery:alchemist:12'] = ['alchemist-discovery-greater-mutagen'];
  if (level >= 16) choices.advancement[14].picks['alchemist-discovery:alchemist:16'] = ['alchemist-discovery-grand-mutagen'];
  if (level === 20) choices.advancement[18].picks['alchemist-grand-discovery:alchemist:20'] = ['alchemist-grand-discovery-true-mutagen'];
  const plain = sheet(choices);
  const brewed = changeAlchemist(plain, emptySession(), { kind: 'brew', scores: [...scores], confirmed: true });
  expect(brewed).toMatchObject({ ok: true, session: { alchemist: { dose: { tier } } } });
  if (!brewed.ok) return;
  const drunk = changeAlchemist(plain, brewed.session, { kind: 'drink' });
  expect(drunk.ok).toBe(true);
  if (!drunk.ok) return;
  const active = sheet({ ...choices, session: drunk.session });
  scores.forEach((score, at) => expect(active.currentAbilities[score].score).toBe(10 + bonuses[at]));
  expect(active.stats.ac).toBe(plain.stats.ac! + armor + (active.currentAbilities.dex.modifier! - plain.currentAbilities.dex.modifier!));
  expect(active.currentAbilities.int.score).toBe(16);
  expect(drunk.session.alchemist?.active?.roundsLeft).toBe(level * (level >= 14 ? 600 : 100));
});

test.each([{ level: 1, gain: 321 }, { level: 3, gain: 642 }])('uses ordinary costs with alchemy progress at level $level', ({ level, gain }) => {
  const choices = alchemist(level);
  choices.inventory = { coins: 100000, entries: [], log: [] };
  const ids = { id: 'alchemy', key: 'alchemy', at: '2026-11-30T00:00:00Z' };
  const started = startAlchemy(coreCatalog, choices, { itemId: 'acid', quantity: 1 }, ids);
  expect(started.ok).toBe(true);
  if (!started.ok) return;
  const checked = alchemyCheck(coreCatalog, started.choices, { period: 'day', harder: false, total: 15 }, { ...ids, id: 'check' });
  expect(checked).toMatchObject({ ok: true, choices: { crafting: { project: { targetCp: 1000, progressCp: gain } } } });
});

test('Alchemist 1 quotes a known cure potion at class level one', () => {
  const choices = alchemist(1);
  choices.skillRanks = { 'craft-alchemy': 1 };
  choices.inventory = { coins: 100000, entries: [], log: [] };
  const started = startMagic(coreCatalog, choices, sheet(choices), { form: 'potion', classId: 'alchemist', spellId: 'cure-light-wounds',
    casterLevel: 1, accelerated: false, componentCp: 0 }, { id: 'potion', key: 'potion', at: '2026-11-30T00:00:00Z' });
  expect(started).toMatchObject({ ok: true, choices: { crafting: { project: { spellLevel: 1, casterLevel: 1, basePrice: 5000, materialsCp: 2500 } } } });
});

test('Instant Alchemy completes one funded item using its ordinary DC', () => {
  const choices = alchemist(18);
  choices.inventory = { coins: 100000, entries: [], log: [] };
  const ids = { id: 'instant', key: 'instant', at: '2026-11-30T00:00:00Z' };
  const started = startAlchemy(coreCatalog, choices, { itemId: 'acid', quantity: 1 }, ids);
  expect(started.ok).toBe(true);
  if (!started.ok) return;
  const made = alchemyCheck(coreCatalog, started.choices, { instant: true, period: 'day', harder: true, total: 15 }, { ...ids, id: 'finish' });
  expect(made).toMatchObject({ ok: true, choices: { inventory: { entries: [{ itemId: 'acid', quantity: 1 }] } } });
  if (!made.ok) return;
  expect(made.choices.crafting?.project).toBeUndefined();
  const failed = alchemyCheck(coreCatalog, started.choices, { instant: true, period: 'day', harder: false, total: 14 }, ids);
  expect(failed).toMatchObject({ ok: true, choices: { crafting: { project: { progressCp: 0 } } } });
});

test('combined material costs are atomic and cannot be paid twice from one carried dose', () => {
  const choices = alchemist(16);
  choices.advancement[6].picks['alchemist-discovery:alchemist:8'] = ['alchemist-discovery-combine-extracts'];
  choices.advancement[8].picks['spells:alchemist:10:book'] = ['stoneskin'];
  choices.spells = { favorites: [], classes: { alchemist: { prepared: [{ spellId: 'stoneskin', combinedFormulaId: 'stoneskin', slot: 'regular', slotLevel: 6 }], saved: [] } } };
  choices.inventory = { coins: 0, log: [], entries: [{ key: 'dust', itemId: 'diamond-dust-250', quantity: 1, size: 'medium', location: 'carried' }] };
  const before = JSON.stringify(choices);
  let serial = 0;
  const ids = () => ({ id: `material-${++serial}`, key: `material-${serial}`, at: '2026-11-30T00:00:00Z' });
  expect(changeExtract(coreCatalog, choices, sheet(choices), 0, { kind: 'drink' }, ids).ok).toBe(false);
  expect(JSON.stringify(choices)).toBe(before);
  choices.inventory.entries[0].quantity = 2;
  const consumed = changeExtract(coreCatalog, choices, sheet(choices), 0, { kind: 'drink' }, ids);
  expect(consumed.ok).toBe(true);
  if (!consumed.ok) return;
  expect(consumed.choices.inventory?.entries).toEqual([]);
  expect(consumed.choices.spells?.classes.alchemist.prepared[0].components).toEqual([{ itemId: 'diamond-dust-250', quantity: 2 }]);
  expect(changeExtract(coreCatalog, consumed.choices, sheet(consumed.choices), 0, { kind: 'drink' }, ids).ok).toBe(false);
});
