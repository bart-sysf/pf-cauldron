import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { files } from './catalog-files';
import {
  createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices,
} from '../src/engine/character';
import { classLevelRows, evaluateLevelEdit } from '../src/engine/level-edit';
import { baseProgression, evaluateAdvancement } from '../src/engine/progression';

const trickster = 'arcane-trickster';
const named = ['disable-device', 'escape-artist', 'knowledge-arcana'];
const pool = ['acrobatics', 'appraise', 'bluff', 'climb', 'diplomacy', 'disguise', 'perception', 'sense-motive', 'sleight-of-hand',
  'spellcraft', 'stealth', 'swim', 'linguistics', 'use-magic-device'];

/** Buys `budget` ranks: one rank in each named skill through level 4 (unless skipped), then spreads the rest. */
function spend(budget: number, totalLevel: number, owned: Readonly<Record<string, number>>, skip: string[] = []) {
  const bought: Record<string, number> = {};
  const buy = (skill: string) => {
    if (budget <= 0 || (owned[skill] ?? 0) + (bought[skill] ?? 0) >= totalLevel) return false;
    bought[skill] = (bought[skill] ?? 0) + 1;
    budget--;
    return true;
  };
  if (totalLevel <= 4) for (const skill of named) if (!skip.includes(`${skill}:${totalLevel}`)) buy(skill);
  for (let again = true; again && budget > 0;) {
    again = false;
    for (const skill of pool) again = buy(skill) || again;
  }
  return bought;
}

const draftOf = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [], ...changes });

interface Options {
  alignment?: string;
  skip?: string[];
  /** Extra fields for the advancement entry at each character level. */
  entries?: Record<number, Partial<AdvancementEntry>>;
}

/** A Chaotic Neutral human (Int 14, Cha 14) with the given classes, one per character level. */
function build(classes: string[], { alignment = 'Chaotic Neutral', skip = [], entries = {} }: Options = {}): CharacterChoices {
  let choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: classes[0],
    favoredClassIds: [classes[0]], alignment, baseScores: { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 14 },
    picks: { 'human-adjustment': ['racial-int'] }, skillRanks: spend(11, 1, {}, skip), advancement: [],
  };
  classes.slice(1).forEach((classId, index) => {
    const totalLevel = index + 2;
    const current = evaluateCharacter(coreCatalog, choices);
    const draft = draftOf(classId, {
      ...(totalLevel % 4 === 0 ? { abilityIncrease: 'str' as const } : {}),
      ...(classId === classes[0] ? { favoredBenefit: 'hp' } : {}),
      ...entries[totalLevel],
    });
    const budget = evaluateAdvancement(coreCatalog, choices, current, draft).rankBudget ?? 0;
    draft.skillRanks = spend(budget, totalLevel, current.progression.state.ranks, skip);
    choices = { ...choices, advancement: [...choices.advancement, draft] };
  });
  return choices;
}

const repeat = (count: number, id: string) => Array.from({ length: count }, () => id);
const base = (alignment?: string) => build([...repeat(3, 'rogue'), ...repeat(3, 'wizard')], { alignment });
const watched = ['class', 'prestige', 'alignment', 'casting-class'];
const watch = (issues: { field: string; message: string }[]) => issues.filter(({ field }) => watched.includes(field));
const apply = (choices: CharacterChoices, draft: AdvancementEntry) =>
  evaluateAdvancement(coreCatalog, choices, evaluateCharacter(coreCatalog, choices), draft);
/** The base character with `count` Arcane Trickster levels advancing the wizard: a prefix of one long build. */
const longest = (castingClassId: string) => build([...repeat(3, 'rogue'), ...repeat(3, 'wizard'), ...repeat(10, trickster)],
  { entries: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index + 7, { castingClassId }])) });
let cached: CharacterChoices | undefined;
const withTrickster = (count: number): CharacterChoices => {
  cached ??= longest('wizard');
  return { ...cached, advancement: cached.advancement.slice(0, 5 + count) };
};
const sheet = (choices: CharacterChoices) => evaluateCharacter(coreCatalog, choices);
const history = (choices: CharacterChoices, id: string) => sheet(choices).progression.classHistory.find((entry) => entry.id === id);
const view = (choices: CharacterChoices, name: string) => sheet(choices).features.find((feature) => feature.name === name);

it('Arcane Trickster requires sneak attack +2d6', () => {
  const choices = build([...repeat(2, 'rogue'), ...repeat(4, 'wizard')]);
  const result = apply(choices, draftOf(trickster, { castingClassId: 'wizard' }));
  expect(result.issues.filter(({ field }) => field === 'prestige').map(({ message }) => message)).toEqual(['Requires sneak attack +2d6.']);
});

it('defines the Core Rulebook class with its saves and attack bonus', () => {
  const entry = coreCatalog.classes.find(({ id }) => id === trickster);
  expect(entry).toMatchObject({ name: 'Arcane Trickster', prestige: true, advancesSpellcasting: true, hitDie: 6, skillRanks: 4, proficiencies: [] });
  expect(entry?.progression?.levels).toHaveLength(10);
  const table = Array.from({ length: 10 }, (_, index) => baseProgression(entry!, index + 1));
  expect(table.map(({ bab }) => bab)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
  expect(table.map(({ fort }) => fort)).toEqual([0, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
  expect(table.map(({ ref }) => ref)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  expect(table.map(({ will }) => will)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  expect(loadCatalog(files()).classes[0].id).toBe(trickster);
});

it('does not allow a prestige class as the starting class', () => {
  const choices = { ...build(['rogue']), classId: trickster, favoredClassIds: [trickster] };
  expect(sheet(choices).issues).toContainEqual({ field: 'class', message: "Arcane Trickster can't be a starting class." });
});

it('never gives a prestige level a favored class benefit', () => {
  const choices = withTrickster(1);
  const result = apply(withTrickster(0), draftOf(trickster, { castingClassId: 'wizard' }));
  expect(result.favoredDue).toBe(false);
  expect(result.issues.filter(({ field }) => field === 'favored-benefit')).toEqual([]);
  expect(sheet(choices).issues.filter(({ field }) => field === 'favored-benefit')).toEqual([]);
});

it('advances the wizard and stacks nothing yet at Arcane Trickster 1', () => {
  const choices = withTrickster(1);
  const result = apply(base(), draftOf(trickster, { castingClassId: 'wizard' }));
  expect(watch(result.issues)).toEqual([]);
  expect(result.castingTargets).toEqual([{ id: 'wizard', name: 'Wizard' }]);
  const before = sheet(base()).progression;
  expect(before.classHistory.find(({ id }) => id === 'wizard')?.casting).toMatchObject({ casterLevel: 3, slots: [{ base: 4 }, { base: 2 }, { base: 1 }] });
  expect(before.base).toMatchObject({ bab: 3, fort: 2, ref: 4, will: 4 });
  const wizard = history(choices, 'wizard')!;
  expect(wizard.level).toBe(3);
  expect(wizard.casting).toMatchObject({ casterLevel: 4 });
  expect(wizard.casting?.slots.map(({ base }) => base)).toEqual([4, 3, 2]);
  expect(sheet(choices).progression.base).toMatchObject({ bab: 3, fort: 2, ref: 5, will: 5 });
  expect(view(choices, 'Sneak attack')?.values).toContainEqual({ label: 'Extra damage', text: '2d6' });
});

it('stacks sneak attack dice at Arcane Trickster 2', () => {
  const choices = withTrickster(2);
  expect(history(choices, 'wizard')?.casting?.casterLevel).toBe(5);
  const sneak = view(choices, 'Sneak attack')!;
  expect(sneak.values).toContainEqual({ label: 'Extra damage', text: '3d6' });
  expect(sneak.adjustments).toContain('Trickster sneak attack +1d6');
});

it('stacks Arcane Trickster dice on a ninja sneak attack', () => {
  const choices = build([...repeat(3, 'ninja'), ...repeat(3, 'wizard'), trickster, trickster],
    { entries: { 7: { castingClassId: 'wizard' }, 8: { castingClassId: 'wizard' } } });
  expect(watch(sheet(choices).issues)).toEqual([]);
  expect(history(choices, trickster)?.level).toBe(2);
  const sneak = sheet(choices).features.find(({ id }) => id === 'ninja-sneak-attack')!;
  expect(sneak.values).toContainEqual({ label: 'Extra damage', text: '3d6' });
  expect(sneak.adjustments).toContain('Trickster sneak attack +1d6');
});

it('reports the nonlawful alignment on its own', () => {
  const result = apply(base('Lawful Neutral'), draftOf(trickster, { castingClassId: 'wizard' }));
  expect(watch(result.issues)).toEqual([{ field: 'alignment', message: 'Arcane Tricksters require a nonlawful alignment.' }]);
});

it('lists a missing skill requirement', () => {
  const choices = build([...repeat(3, 'rogue'), ...repeat(3, 'wizard')], { skip: ['escape-artist:4'] });
  const result = apply(choices, draftOf(trickster, { castingClassId: 'wizard' }));
  expect(watch(result.issues)).toEqual([{ field: 'prestige', message: 'Requires 4 ranks in Escape Artist.' }]);
  expect(result.commit).toBeUndefined();
});

it('does not count ranks bought at the same level', () => {
  const choices = build([...repeat(3, 'rogue'), ...repeat(3, 'wizard')], { skip: ['escape-artist:4'] });
  const result = apply(choices, draftOf(trickster, { castingClassId: 'wizard', skillRanks: { 'escape-artist': 1 } }));
  expect(watch(result.issues)).toEqual([{ field: 'prestige', message: 'Requires 4 ranks in Escape Artist.' }]);
});

it('checks the requirements when a level is edited, and never on replay', () => {
  const choices = withTrickster(2);
  expect(watch(evaluateLevelEdit(coreCatalog, choices, 5, choices.advancement[5]).issues)).toEqual([]);
  const early = build([...repeat(2, 'rogue'), ...repeat(4, 'wizard'), trickster], { entries: { 7: { castingClassId: 'wizard' } } });
  expect(watch(evaluateLevelEdit(coreCatalog, early, 5, early.advancement[5]).issues.filter(({ field }) => field !== 'class')))
    .toEqual([{ field: 'prestige', message: 'Requires sneak attack +2d6.' }]);
  // Replay keeps the saved level: the character still advances the wizard.
  expect(sheet(early).issues.filter(({ field }) => field === 'prestige')).toEqual([]);
  expect(history(early, 'wizard')?.casting?.casterLevel).toBe(5);
});

it('asks for the spellcasting class when the level has no id', () => {
  const result = apply(base(), draftOf(trickster));
  expect(watch(result.issues)).toEqual([{ field: 'casting-class', message: 'Choose the spellcasting class this level advances.' }]);
  expect(result.commit).toBeUndefined();
  const invalid = apply(base(), draftOf(trickster, { castingClassId: 'rogue' }));
  expect(watch(invalid.issues)).toEqual([{ field: 'casting-class', message: 'Choose the spellcasting class this level advances.' }]);
});

it('falls back to the single target on replay', () => {
  const choices = build([...repeat(3, 'rogue'), ...repeat(3, 'wizard'), trickster]);
  expect(history(choices, 'wizard')?.casting?.casterLevel).toBe(4);
  expect(sheet(choices).issues.filter(({ field }) => field === 'casting-class')).toEqual([]);
});

it('reports the class rows with effective caster levels', () => {
  const rows = classLevelRows(coreCatalog, withTrickster(1));
  expect(rows.map(({ id, level, casterLevel }) => [id, level, casterLevel])).toEqual([['rogue', 3, null], ['wizard', 3, 4], [trickster, 1, null]]);
  const bare = classLevelRows(coreCatalog, build([...repeat(3, 'rogue'), ...repeat(3, 'wizard'), trickster]));
  expect(bare.find(({ id }) => id === 'wizard')?.casterLevel).toBe(4);
});

it('lets the player choose between two spellcasting classes and grants the sorcerer spells', () => {
  const choices = build([...repeat(3, 'rogue'), ...repeat(3, 'wizard'), 'sorcerer']);
  const result = apply(choices, draftOf(trickster, { castingClassId: 'sorcerer' }));
  expect(watch(result.issues)).toEqual([]);
  expect(result.castingTargets).toEqual([{ id: 'wizard', name: 'Wizard' }, { id: 'sorcerer', name: 'Sorcerer' }]);
  expect(history(choices, 'sorcerer')?.casting?.casterLevel).toBe(1);
  const slots = result.groups.flatMap(({ slots }) => slots).filter(({ id }) => id.startsWith('spells:sorcerer:'));
  expect(slots.map(({ id, allowed }) => [id, allowed])).toEqual([['spells:sorcerer:2:0', 1]]);
  const cantrip = slots[0].options[0].id;
  const picked = apply(choices, draftOf(trickster, { castingClassId: 'sorcerer', picks: { 'spells:sorcerer:2:0': [cantrip] } }));
  const sorcerer = picked.preview.classHistory.find(({ id }) => id === 'sorcerer');
  expect(sorcerer?.casting?.casterLevel).toBe(2);
  expect(sorcerer?.casting?.learned.map(({ id }) => id)).toContain(cantrip);
  expect(picked.preview.classHistory.find(({ id }) => id === 'wizard')?.casting?.casterLevel).toBe(3);
  expect(watch(picked.issues)).toEqual([]);
});

it('shows the Arcane Trickster features and counters', () => {
  const at = (count: number) => withTrickster(count);
  expect(view(at(1), 'Ranged legerdemain')?.summary).toMatch(/30 feet/);
  expect(view(at(2), 'Impromptu sneak attack')).toBeUndefined();
  expect(view(at(3), 'Impromptu sneak attack')).toMatchObject({ uses: '1/day', usesMax: 1 });
  expect(view(at(7), 'Impromptu sneak attack')).toMatchObject({ uses: '2/day', usesMax: 2 });
  expect(view(at(4), 'Tricky spells')).toBeUndefined();
  expect(view(at(5), 'Tricky spells')).toMatchObject({ uses: '3/day', usesMax: 3 });
  expect(view(at(7), 'Tricky spells')).toMatchObject({ uses: '4/day', usesMax: 4 });
  expect(view(at(9), 'Tricky spells')).toMatchObject({ uses: '5/day', usesMax: 5 });
  expect(view(at(8), 'Invisible thief')).toBeUndefined();
  expect(view(at(9), 'Invisible thief')).toMatchObject({ uses: '9 rounds/day', usesMax: 9, usesPer: 'rounds' });
  expect(view(at(9), 'Surprise spells')).toBeUndefined();
  expect(view(at(10), 'Surprise spells')?.summary).toMatch(/sneak attack damage/);
  expect(view(at(10), 'Sneak attack')?.values).toContainEqual({ label: 'Extra damage', text: '7d6' });
});

it('keeps the character without prestige levels unchanged', () => {
  const result = sheet(base());
  expect(result.progression.base).toMatchObject({ bab: 3, fort: 2, ref: 4, will: 4 });
  const wizard = history(base(), 'wizard')!;
  expect(wizard.casting?.casterLevel).toBe(3);
  expect(wizard.casting?.slots.map(({ base }) => base)).toEqual([4, 2, 1]);
});

it('keeps checking the alignment at later Arcane Trickster levels', () => {
  const choices = { ...withTrickster(1), alignment: 'Lawful Neutral' };
  const result = apply(choices, draftOf(trickster, { castingClassId: 'wizard' }));
  expect(watch(result.issues)).toEqual([{ field: 'alignment', message: 'Arcane Tricksters require a nonlawful alignment.' }]);
});
