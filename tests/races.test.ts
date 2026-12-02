import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';

function character(raceId: string) {
  return {
    ...createCharacter(),
    name: 'Aster Vale',
    generation: { method: 'manual' as const },
    raceId,
    classId: 'fighter',
    baseScores: { str: 10, dex: 10, con: 10, int: 12, wis: 10, cha: 10 },
  };
}

describe('Core races', () => {
  it('offers all seven races with their starting languages and language lists', () => {
    const coreRaces = coreCatalog.races.filter(({ id }) => coreCatalog.sourceIdByKind.races?.[id] === 'core');
    expect(coreCatalog.races.slice(0, 7)).toEqual(coreRaces);
    expect(coreRaces.map(({ id }) => id)).toEqual([
      'human', 'dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling',
    ]);
    expect(coreRaces.map(({ id, languages }) => [id, languages])).toEqual([
      ['human', ['common']],
      ['dwarf', ['common', 'dwarven']],
      ['elf', ['common', 'elven']],
      ['gnome', ['common', 'gnome', 'sylvan']],
      ['half-elf', ['common', 'elven']],
      ['half-orc', ['common', 'orc']],
      ['halfling', ['common', 'halfling']],
    ]);
    expect(coreCatalog.races.find(({ id }) => id === 'elf')?.bonusLanguages)
      .toEqual(['celestial', 'draconic', 'gnoll', 'gnome', 'goblin', 'orc', 'sylvan']);
    expect(coreCatalog.races.find(({ id }) => id === 'gnome')?.bonusLanguages)
      .toEqual(['draconic', 'dwarven', 'elven', 'giant', 'goblin', 'orc']);
    expect(coreCatalog.races.find(({ id }) => id === 'half-orc')?.bonusLanguages)
      .toEqual(['abyssal', 'draconic', 'giant', 'gnoll', 'goblin']);
    expect(coreCatalog.races.find(({ id }) => id === 'halfling')?.bonusLanguages)
      .toEqual(['dwarven', 'elven', 'gnome', 'goblin']);
    expect(coreCatalog.languages.find(({ id }) => id === 'druidic')).toMatchObject({ secret: true });
  });

  it('applies fixed racial adjustments and modeled skill, AC, and save bonuses', () => {
    const elf = evaluateCharacter(coreCatalog, character('elf'));
    expect(elf.abilities).toMatchObject({ dex: { adjustment: 2 }, int: { adjustment: 2 }, con: { adjustment: -2 } });
    expect(elf.skills.find(({ id }) => id === 'perception')?.total).toBe(2);

    const gnome = evaluateCharacter(coreCatalog, character('gnome'));
    expect(gnome.stats.ac).toBe(11);
    expect(gnome.skills.find(({ id }) => id === 'perception')?.total).toBe(2);
    expect(gnome.skills.find(({ id }) => id === 'stealth')?.total).toBe(4);

    const halfling = evaluateCharacter(coreCatalog, character('halfling'));
    expect(halfling.stats).toMatchObject({ ac: 12, fort: 3, ref: 2, will: 1 });
    // Small size grants +4 Stealth (the data used to give +6) and Keen senses grants +2 Perception.
    expect(halfling.skills.find(({ id }) => id === 'stealth')?.total).toBe(5);
    expect(halfling.skills.find(({ id }) => id === 'perception')?.total).toBe(2);
    expect(halfling.skills.find(({ id }) => id === 'acrobatics')?.total).toBe(3);
    expect(halfling.skills.find(({ id }) => id === 'climb')?.total).toBe(1);

    const halfOrc = evaluateCharacter(coreCatalog, character('half-orc'));
    expect(halfOrc.skills.find(({ id }) => id === 'intimidate')?.total).toBe(2);
  });

  it('uses separate selected adjustments and skill choices for Half-Elf and Gnome', () => {
    const halfElf = character('half-elf');
    halfElf.picks = {
      'half-elf-adjustment': ['half-elf-racial-str'],
      'half-elf-adaptability': ['half-elf-skill-focus-acrobatics'],
    };
    const elfResult = evaluateCharacter(coreCatalog, halfElf);
    expect(elfResult.abilities.str.adjustment).toBe(2);
    expect(elfResult.skills.find(({ id }) => id === 'acrobatics')?.total).toBe(3);
    expect(coreCatalog.choiceGrants.find(({ id }) => id === 'half-elf-adjustment')?.owner)
      .toEqual({ kind: 'race', id: 'half-elf' });
    expect(coreCatalog.choiceGrants.find(({ id }) => id === 'half-orc-adjustment')?.owner)
      .toEqual({ kind: 'race', id: 'half-orc' });
    expect(evaluateCharacter(coreCatalog, { ...halfElf, raceId: 'halfling' }).abilities.str.adjustment).toBe(-2);

    const gnome = character('gnome');
    gnome.picks = { 'gnome-obsessive': ['gnome-obsessive-craft-alchemy'] };
    expect(evaluateCharacter(coreCatalog, gnome).skills.find(({ id }) => id === 'craft-alchemy')?.total).toBe(3);
  });

  it('opens only available, non-secret languages for Human and Half-Elf', () => {
    const halfElf = evaluateCharacter(coreCatalog, character('half-elf'));
    expect(halfElf.languages.automatic).toEqual(['common', 'elven']);
    const halfElfLanguageOptions = halfElf.choiceGroups.find(({ id }) => id === 'bonus-languages')!.slots[0].options;
    expect(halfElfLanguageOptions.filter(({ reason }) => !reason).map(({ id }) => id).sort()).toEqual(coreCatalog.languages
      .filter(({ id, secret }) => !secret && !['common', 'elven'].includes(id))
      .map(({ id }) => id).sort());

    const elf = evaluateCharacter(coreCatalog, character('elf'));
    expect(elf.languages.automatic).toEqual(['common', 'elven']);
    const elfLanguageOptions = elf.choiceGroups.find(({ id }) => id === 'bonus-languages')!.slots[0].options;
    expect(elfLanguageOptions.filter(({ reason }) => !reason).map(({ id }) => id))
      .toEqual(['celestial', 'draconic', 'gnoll', 'gnome', 'goblin', 'orc', 'sylvan']);
    expect(coreCatalog.choiceOptions.filter(({ id }) => id.startsWith('half-elf-skill-focus-')).map(({ id }) => id))
      .toEqual(coreCatalog.skills.map(({ id }) => `half-elf-skill-focus-${id}`));
    expect(coreCatalog.choiceOptions.filter(({ id }) => id.startsWith('gnome-obsessive-')))
      .toHaveLength(53);
  });
});
