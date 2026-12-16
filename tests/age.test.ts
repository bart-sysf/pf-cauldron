import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const character = (extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'dwarf', classId: 'fighter',
  baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 12 }, ...extra,
});
const scores = (choices: CharacterChoices) =>
  Object.values(evaluateCharacter(coreCatalog, choices).abilities).map(({ score }) => score);

it('applies the cumulative ability modifiers of each age category', () => {
  expect(scores(character())).toEqual([14, 14, 16, 12, 14, 10]);
  expect(scores(character({ ageCategory: 'middle' }))).toEqual([13, 13, 15, 13, 15, 11]);
  expect(scores(character({ ageCategory: 'old' }))).toEqual([11, 11, 13, 14, 16, 12]);
  expect(scores(character({ ageCategory: 'venerable' }))).toEqual([8, 8, 10, 15, 17, 13]);
});

it('gives an older character the skill ranks of the higher Intelligence', () => {
  const budget = (extra: Partial<CharacterChoices>) => evaluateCharacter(coreCatalog, character(extra)).startingSkills.budget;
  expect(budget({ ageCategory: 'old' })).toBe(budget({})! + 1);
});

it('never lowers a score below 1', () => {
  const frail = character({ ageCategory: 'venerable', raceId: 'elf', baseScores: { str: 3, dex: 3, con: 3, int: 10, wis: 10, cha: 10 } });
  expect(scores(frail).slice(0, 3)).toEqual([1, 1, 1]);
});

it('keeps only the mental bonuses with Eternal Youth', () => {
  const level = { classId: 'alchemist', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] };
  const youthful = character({
    ageCategory: 'old', classId: 'alchemist',
    advancement: [{ ...level, picks: { 'alchemist-grand-discovery:alchemist:20': ['alchemist-grand-discovery-eternal-youth'] } }],
  });
  expect(scores(youthful).slice(0, 3)).toEqual([14, 14, 16]);
  expect(scores(youthful).slice(3)).toEqual([14, 16, 12]);
});
