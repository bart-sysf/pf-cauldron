import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { inspirationView, spendInspiration } from '../src/engine/investigator';

const empiricistSlot = 'investigator-archetype:investigator:1';
const empiricist = { [empiricistSlot]: ['investigator-archetype-empiricist'] };
const ranks = { 'knowledge-arcana': 1, perception: 1 };
const advance = (picks: Record<string, string[]> = {}, extra: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId: 'investigator', hitDieResult: 5, skillRanks: ranks, picks, replacements: [], ...extra });

/** Human investigator with Int 18 (no racial bonus on Int); `picks[level]` go into that level's entry. */
function investigator(level: number, picks: Record<number, Record<string, string[]>> = {},
  extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'investigator', alignment: 'Neutral', favoredClassIds: ['investigator'], disabledSources: [],
    baseScores: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
    skillRanks: ranks,
    ...extra,
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'], ...picks[1], ...extra.picks },
    advancement: extra.advancement ?? Array.from({ length: level - 1 }, (_, index) => advance(picks[index + 2])),
  };
}
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const view = (choices: CharacterChoices, session = emptySession()) =>
  inspirationView(catalogOf(choices), sheet(choices), session);
/** The slots of the character's last level-up, evaluated as a draft on top of the earlier levels. */
function levelUp(choices: CharacterChoices) {
  const prior = { ...choices, advancement: choices.advancement.slice(0, -1) };
  const catalog = catalogOf(choices);
  return evaluateAdvancement(catalog, prior, evaluateCharacter(catalog, prior), choices.advancement.at(-1)!)
    .groups.flatMap(({ slots }) => slots);
}
const slot = (choices: CharacterChoices, id: string) => levelUp(choices).find((entry) => entry.id === id);
const option = (choices: CharacterChoices, slotId: string, optionId: string) =>
  slot(choices, slotId)?.options.find(({ id }) => id === optionId);
const talents = { 3: { 'investigator-talent:investigator:3': ['investigator-talent-expanded-inspiration'] },
  5: { 'investigator-talent:investigator:5': ['investigator-talent-underworld-inspiration'] } };

it('loads the Advanced Class Guide Investigator with twenty levels', () => {
  const entry = coreCatalog.classes.find(({ id }) => id === 'investigator');
  expect(entry).toMatchObject({ name: 'Investigator', hitDie: 8, skillRanks: 6 });
  expect(entry?.progression?.levels).toHaveLength(20);
  expect(entry?.progression?.casting).toMatchObject({ ability: 'int', mode: 'spellbook', spellList: 'alchemist' });
  expect(coreCatalog.sourceByKind.classes.investigator).toBe('Pathfinder RPG Advanced Class Guide');
  expect(catalogOf(investigator(1, {}, { disabledSources: ['acg'] })).classes.some(({ id }) => id === 'investigator')).toBe(false);
});

it('follows the medium attack and good Reflex and Will progression', () => {
  const result = sheet(investigator(5));
  expect(result.stats.bab).toBe(3);
  expect(result.baseSaves).toEqual({ fort: 1, ref: 4, will: 4 });
});

it('mixes five first-level and three second-level extracts at level 5 with Int 18', () => {
  const casting = sheet(investigator(5)).progression.classHistory.find(({ id }) => id === 'investigator')?.casting;
  expect(casting?.slots.slice(1, 3).map(({ base, bonus }) => (base ?? 0) + bonus)).toEqual([5, 3]);
});

it('derives investigator formula levels from the alchemist list', () => {
  const spell = coreCatalog.spells.find(({ id }) => id === 'cure-light-wounds');
  expect(spell?.levels).toMatchObject({ alchemist: 1, investigator: 1 });
  expect(catalogOf(investigator(1, {}, { disabledSources: ['acg'] })).spells
    .find(({ id }) => id === 'cure-light-wounds')?.levels.investigator).toBeUndefined();
});

it('computes the inspiration pool, free skills and spends', () => {
  const choices = investigator(5, talents);
  const initial = view(choices)!;
  expect(initial).toMatchObject({ maximum: 6, left: 6, die: '1d6', tenacious: false, attackSaveCost: 2, allSkills: false });
  expect(initial.freeSkills).toEqual(['knowledge-arcana', 'perception']);
  const spent = spendInspiration(emptySession(), initial, 2);
  expect(spent.ok).toBe(true);
  if (!spent.ok) return;
  const four = view(choices, spent.session)!;
  expect(four.left).toBe(4);
  expect(spendInspiration(spent.session, four, 5)).toEqual({ ok: false, message: 'Not enough inspiration.' });
});

it('adds three points per Extra Inspiration', () => {
  const choices = investigator(5, { ...talents, 5: { ...talents[5], 'level-feat:character:5': ['extra-inspiration'] } });
  expect(view(choices)?.maximum).toBe(9);
});

it('rolls 2d8 on every skill at 20 with Amazing Inspiration, and 1d8 as an Empiricist', () => {
  const picks = { 7: { 'investigator-talent:investigator:7': ['investigator-talent-amazing-inspiration'] } };
  expect(view(investigator(20, picks))).toMatchObject({ die: '2d8', allSkills: true, freeSkills: [] });
  expect(view(investigator(20, { ...picks, 1: empiricist }))).toMatchObject({ die: '1d8', allSkills: true });
});

it('uses Intelligence for Empiricist Perception through Ceaseless Observation', () => {
  const perception = sheet(investigator(2, { 1: empiricist })).skills.find(({ id }) => id === 'perception');
  expect(perception).toMatchObject({ ability: 'int', abilitySource: 'Ceaseless Observation' });
  expect(sheet(investigator(2)).skills.find(({ id }) => id === 'perception')?.ability).toBe('wis');
});

it('rewrites the Empiricist investigator rows', () => {
  const rows = catalogOf(investigator(1, { 1: empiricist })).classes.find(({ id }) => id === 'investigator')!.progression!.levels;
  expect(rows[1]).toMatchObject({ features: ['Ceaseless observation'], featureIds: ['investigator-ceaseless-observation'] });
  expect(rows[4]).toMatchObject({ features: ['Investigator talent'], featureIds: ['investigator-talent'] });
  expect(rows[19]).toMatchObject({
    features: ['Studied strike +9d6', 'Master intellect'],
    featureIds: ['investigator-studied-strike', 'investigator-master-intellect'],
  });
});

it.each([[4, '1d6'], [5, '1d6'], [6, '2d6'], [20, '9d6']])('rolls studied strike at level %i as %s', (level, dice) => {
  const strike = sheet(investigator(level)).features.find(({ id }) => id === 'investigator-studied-strike');
  expect(strike?.values.find(({ label }) => label === 'Extra damage')?.text).toContain(dice);
});

it('resists poison at 5 as a base investigator and not as an Empiricist', () => {
  const poison = (choices: CharacterChoices) => sheet(choices).conditionals.find(({ vs }) => vs === 'poison');
  expect(poison(investigator(5))?.value).toBe(4);
  expect(poison(investigator(5, { 1: empiricist }))).toBeUndefined();
});

it('enforces talent prerequisites', () => {
  const amazing = 'investigator-talent-amazing-inspiration';
  const atFive = option(investigator(5), 'investigator-talent:investigator:5', amazing);
  expect(atFive?.reason).toBeTruthy();
  const atSeven = option(investigator(7), 'investigator-talent:investigator:7', amazing);
  expect(atSeven).toBeDefined();
  expect(atSeven?.reason).toBeFalsy();
});

it('turns on an alchemist discovery at investigator level', () => {
  const result = sheet(investigator(3, { 3: { 'investigator-talent:investigator:3': ['investigator-discovery-infusion'] } }));
  expect(result.progression.ownedFeatureIds.has('alchemist-discovery-infusion')).toBe(true);
  expect(result.features.some(({ id }) => id === 'alchemist-discovery-infusion')).toBe(true);
});

it('asks for the Minor Magic cantrip and the Unconventional Inspiration skill', () => {
  const minor = investigator(3, { 3: { 'investigator-talent:investigator:3': ['investigator-rogue-talent-minor-magic'] } });
  expect(option(minor, 'investigator-minor-magic:investigator:3', 'investigator-minor-magic-detect-magic')).toBeDefined();
  const picks = { 3: { 'investigator-talent:investigator:3': ['investigator-talent-unconventional-inspiration'],
    'investigator-unconventional-inspiration:investigator:3': ['investigator-unconventional-inspiration-stealth'] } };
  const choices = investigator(3, picks);
  expect(slot(choices, 'investigator-unconventional-inspiration:investigator:3')?.allowed).toBe(1);
  expect(view(choices)?.freeSkills).toContain('stealth');
});

it('adds one talent pick with Extra Investigator Talent', () => {
  const choices = investigator(5, { 5: { 'level-feat:character:5': ['extra-investigator-talent'] } });
  expect(slot(choices, 'investigator-talent:investigator:5')?.allowed).toBe(2);
});

it('gives elves one inspiration point per three favored class picks', () => {
  const elf = (level: number) => investigator(level, {}, {
    raceId: 'elf', baseScores: { str: 10, dex: 14, con: 12, int: 16, wis: 12, cha: 10 }, picks:{ 'favored-benefit': ['acg-favored-elf-investigator'], 'human-adjustment': [] },
    advancement: Array.from({ length: level - 1 }, () => advance({}, { favoredBenefit: 'acg-favored-elf-investigator' })),
  });
  expect(view(elf(2))?.maximum).toBe(5);
  expect(view(elf(3))?.maximum).toBe(6);
});
