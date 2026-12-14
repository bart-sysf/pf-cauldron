import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

const slotOf = (result: ReturnType<typeof evaluateCharacter>, id: string) =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((slot) => slot.id === id);
const reasonOf = (result: ReturnType<typeof evaluateCharacter>, slotId: string, optionId: string) =>
  slotOf(result, slotId)?.options.find(({ id }) => id === optionId)?.reason;
const advance = (skillRanks: Record<string, number>): AdvancementEntry =>
  ({ classId: 'fighter', hitDieResult: 1, skillRanks, picks: {}, replacements: [] });

function dwarf(): CharacterChoices {
  return {
    ...createCharacter(),
    generation: { method: 'manual' as const },
    raceId: 'dwarf',
    classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 12, wis: 10, cha: 8 },
    skillRanks: { linguistics: 1 },
    picks: { 'bonus-languages': ['giant'], 'linguistics-languages': ['infernal'] },
  };
}

it('Linguistics ranks grant language picks', () => {
  const result = evaluateCharacter(coreCatalog, dwarf());
  expect(slotOf(result, 'linguistics-languages')?.allowed).toBe(1);
  expect(slotOf(result, 'bonus-languages')?.allowed).toBe(1);
  expect(reasonOf(result, 'bonus-languages', 'infernal')).toBe('Dwarf does not grant this as a bonus language.');
  expect(result.languages.validChoices).toEqual(['giant', 'infernal']);
  expect(result.languages.budget).toBe(1);
  expect(result.languages).toMatchObject({ bonusChoices: ['giant'], linguisticsChoices: ['infernal'], linguisticsRanks: 1 });
});

it('blocks secret, automatic and already chosen languages in the Linguistics slot', () => {
  const result = evaluateCharacter(coreCatalog, dwarf());
  expect(reasonOf(result, 'linguistics-languages', 'giant')).toBe('Already chosen as a bonus language.');
  expect(reasonOf(result, 'linguistics-languages', 'druidic')).toBe('Druidic is a secret language.');
  expect(reasonOf(result, 'linguistics-languages', 'dwarven')).toBe('Granted automatically by Dwarf.');
  expect(reasonOf(result, 'bonus-languages', 'infernal')).toBe('Dwarf does not grant this as a bonus language.');
  const empty = evaluateCharacter(coreCatalog, { ...dwarf(), picks: { 'bonus-languages': ['giant'] } });
  expect(reasonOf(empty, 'linguistics-languages', 'sylvan')).toBeUndefined();
  const other = evaluateCharacter(coreCatalog, { ...dwarf(), picks: { 'bonus-languages': ['orc'], 'linguistics-languages': ['gnome'] } });
  expect(reasonOf(other, 'bonus-languages', 'gnome')).toBe('Already chosen as a Linguistics language.');
});

it('counts every saved Linguistics rank and clears picks over the allowance', () => {
  const choices = dwarf();
  choices.advancement = [advance({ linguistics: 1 })];
  expect(slotOf(evaluateCharacter(coreCatalog, choices), 'linguistics-languages')?.allowed).toBe(2);
  choices.skillRanks = { linguistics: 0 };
  const one = evaluateCharacter(coreCatalog, choices);
  expect(slotOf(one, 'linguistics-languages')?.allowed).toBe(1);
  expect(one.languages.validChoices).toEqual(['giant', 'infernal']);
  choices.advancement = [advance({ linguistics: 0 })];
  const none = evaluateCharacter(coreCatalog, choices);
  const slot = slotOf(none, 'linguistics-languages');
  expect(slot?.reason).toBe('Clear 1 to bring this choice within its allowance.');
  expect(none.languages.validChoices).toEqual(['giant']);
  expect(none.languages.linguisticsRanks).toBe(0);
});

it('hides the Linguistics slot without ranks or picks', () => {
  const choices = { ...dwarf(), skillRanks: {}, picks: { 'bonus-languages': ['giant'] } };
  expect(slotOf(evaluateCharacter(coreCatalog, choices), 'linguistics-languages')).toBeUndefined();
});

it('shows who speaks a language, its summary, then the learn line', () => {
  const option = slotOf(evaluateCharacter(coreCatalog, dwarf()), 'linguistics-languages')!.options.find(({ id }) => id === 'sylvan')!;
  expect(option.detail).toEqual([
    'Spoken by: Centaurs, fey creatures, plant creatures, unicorns.',
    'The lilting tongue of fey and creatures of the wild.',
    'Learn to speak Sylvan.',
  ]);
});
