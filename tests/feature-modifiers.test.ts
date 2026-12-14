import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { applyChoice, createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { featChoices } from '../src/engine/choices';
import { evaluateAdvancement } from '../src/engine/progression';
import { extendedCatalog, inventoryOf, owned } from './helpers';

function cleric(picks: Record<string, string[]>, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'cleric',
    favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14 },
    picks: {
      'human-adjustment': ['racial-wis'], 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-good'],
      'cleric-channel:cleric:1': ['cleric-channel-positive'], ...picks,
    }, ...extra,
  };
}
const channel = (choices: CharacterChoices, catalog = coreCatalog) =>
  evaluateCharacter(catalog, choices).features.find(({ id }) => id === 'cleric-channel-energy')!;

it('applies separate Weapon Focus picks and checks the exact weapon prerequisite at Fighter 8', () => {
  const choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'], 'human-bonus': ['iron-will'] },
  };
  const evaluate = () => evaluateCharacter(coreCatalog, choices);
  for (const [optionId, slotId] of [['weapon-focus-dagger', 'fighter-bonus'], ['weapon-focus-rapier', 'level-one']]) {
    const current = evaluate();
    const option = featChoices(current.choiceGroups.flatMap(({ slots }) => slots)).find(({ id }) => id === optionId);
    expect(option?.target?.id).toBe(slotId);
    choices.picks = applyChoice(choices, current, { optionId, slotId })!;
    expect(choices.picks[slotId]).toEqual([optionId]);
  }
  expect(evaluate().choiceGroups.flatMap(({ slots }) => slots.flatMap(({ selected }) => selected)))
    .toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'weapon-focus-dagger', effective: true }),
      expect.objectContaining({ id: 'weapon-focus-rapier', effective: true }),
    ]));

  const throughSeven: CharacterChoices = {
    ...choices, picks: { ...choices.picks, 'fighter-bonus': ['improved-initiative'] },
    advancement: Array.from({ length: 6 }, () => ({
      classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [],
    })),
  };
  const atEight = evaluateAdvancement(coreCatalog, throughSeven, evaluateCharacter(coreCatalog, throughSeven), {
    classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [],
  });
  const bonusSlot = atEight.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'fighter-bonus:fighter:8')!;
  expect(bonusSlot.options.find(({ id }) => id === 'greater-weapon-focus-rapier'))
    .toMatchObject({ id: 'greater-weapon-focus-rapier', reason: undefined });
  expect(bonusSlot.options.find(({ id }) => id === 'greater-weapon-focus-dagger')?.reason).toMatch(/Weapon Focus \(Dagger\)/);
});

describe('feat feature modifiers', () => {
  it('shows the unmodified channel energy line', () => {
    const view = channel(cleric({ 'level-one': ['toughness'] }));
    expect(view).toMatchObject({ uses: '5/day', dc: 12, adjustments: [] });
  });

  it('adds Extra Channel uses and Improved Channel DC', () => {
    const choices = cleric({ 'level-one': ['improved-channel'], 'human-bonus': ['extra-channel'] });
    const view = channel(choices);
    expect(view).toMatchObject({
      uses: '7/day', dc: 14, adjustments: ['Extra Channel +2/day', 'Improved Channel +2 DC'],
    });
    expect(view.values).toContainEqual({ label: 'Damage or healing', text: '1d6' });
  });

  it('adds Extra Rage rounds to barbarian rage', () => {
    const base = { ...createCharacter(), generation: { method: 'manual' as const }, creationStep: null, raceId: 'human',
      classId: 'barbarian', favoredClassIds: ['barbarian'], baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'] } };
    const rage = (picks: string[]) => evaluateCharacter(coreCatalog, { ...base, picks: { ...base.picks, 'level-one': picks } })
      .features.find(({ id }) => id === 'barbarian-rage')!;
    expect(rage(['toughness']).uses).toBe('6 rounds/day');
    expect(rage(['extra-rage'])).toMatchObject({ uses: '12 rounds/day', adjustments: ['Extra Rage +6 rounds/day'] });
  });

  it('appends a modifier note to the feature values and adds a modifier amount to the dice count', () => {
    const view = channel(cleric({ 'level-one': ['test-channel-note'] }), extendedCatalog);
    expect(view.values).toContainEqual({ label: 'Test Channel Note', text: 'Also heals constructs.' });
    expect(view.values).toContainEqual({ label: 'Damage or healing', text: '2d6' });
    expect(view.adjustments).toEqual(['Test Channel Note +1d6']);
  });

  it('applies an item feature modifier only while worn', () => {
    const items = (location: 'equipped' | 'carried' | 'stored') => cleric({ 'level-one': ['toughness'] },
      { inventory: inventoryOf([owned('phylactery-of-the-twin-sun', location)]) });
    expect(channel(items('equipped'), extendedCatalog)).toMatchObject({
      uses: '6/day', adjustments: ['Phylactery of the Twin Sun +1/day'],
    });
    expect(channel(items('carried'), extendedCatalog).uses).toBe('5/day');
    expect(channel(items('stored'), extendedCatalog).uses).toBe('5/day');
  });
});
