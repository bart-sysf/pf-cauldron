import { expect, test } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { entry } from './seeds';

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
