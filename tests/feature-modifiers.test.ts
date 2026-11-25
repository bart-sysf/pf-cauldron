import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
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

  it('appends a modifier note to the feature values and ignores dice values for amounts', () => {
    const view = channel(cleric({ 'level-one': ['test-channel-note'] }), extendedCatalog);
    expect(view.values).toContainEqual({ label: 'Test Channel Note', text: 'Also heals constructs.' });
    expect(view.values).toContainEqual({ label: 'Damage or healing', text: '1d6' });
    expect(view.adjustments).toEqual([]);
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
