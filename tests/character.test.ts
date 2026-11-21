import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';

function humanFighter() {
  return {
    ...createCharacter(),
    name: 'Aster Vale',
    raceId: 'human',
    classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 14, wis: 10, cha: 8 },
    racialAbility: 'str' as const,
    favoredBonus: 'hp' as const,
    skillRanks: { climb: 1, ride: 1, survival: 1, swim: 1, perception: 1 },
    bonusLanguages: ['dwarven', 'orc'],
  };
}

function completeFighter() {
  const choices = humanFighter();
  const result = evaluateCharacter(coreCatalog, choices);
  const [general, racial, fighter] = result.featSlots;
  return {
    ...choices,
    feats: {
      [general.id]: 'toughness',
      [racial.id]: 'iron-will',
      [fighter.id]: 'improved-initiative',
    },
  };
}

describe('level 1 rules', () => {
  it('completes the Human Fighter reference sheet', () => {
    const result = evaluateCharacter(coreCatalog, completeFighter());
    expect(result.abilities.str).toEqual({ base: 14, adjustment: 2, score: 16, modifier: 3 });
    expect(result.stats).toMatchObject({
      hp: 15, bab: 1, initiative: 5, fort: 3, ref: 1, will: 2, ac: 11,
    });
    expect(result.skillBudget).toBe(5);
    expect(result.skills.find(({ id }) => id === 'climb')?.total).toBe(7);
    expect(result.languages.automatic).toEqual(['common']);
    expect(result.languages.validChoices).toEqual(['dwarven', 'orc']);
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
  });

  it('evaluates a Dwarf Rogue with the correct base rules and eligibility', () => {
    const choices = {
      ...createCharacter(),
      name: 'Nori',
      raceId: 'dwarf',
      classId: 'rogue',
      baseScores: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      favoredBonus: 'hp' as const,
    };
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.abilities.con.score).toBe(14);
    expect(result.abilities.wis.score).toBe(12);
    expect(result.abilities.cha.score).toBe(8);
    expect(result.stats).toMatchObject({ hp: 11, bab: 0, ref: 4, will: 1 });
    expect(result.featSlots.map(({ category }) => category)).toEqual(['general']);
    expect(result.languages.automatic).toEqual(['common', 'dwarven']);
    expect(result.languages.eligible).toEqual(['giant', 'gnome', 'goblin', 'orc', 'terran', 'undercommon']);
    expect(result.languages.budget).toBe(0);
    expect(result.skillBudget).toBe(8);
    expect(result.skills.find(({ id }) => id === 'use-magic-device')).toMatchObject({
      classSkill: true, total: null, unavailable: true,
    });
  });

  it('retains a previously selected Dodge and removes its effect when Dexterity falls to 12', () => {
    const choices = completeFighter();
    const [general, racial, fighter] = evaluateCharacter(coreCatalog, choices).featSlots;
    choices.feats = { [general.id]: 'toughness', [racial.id]: 'iron-will', [fighter.id]: 'dodge' };
    expect(evaluateCharacter(coreCatalog, choices).stats.ac).toBe(12);
    choices.baseScores.dex = 12;
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.stats.ac).toBe(11);
    expect(result.featSlots[2]).toMatchObject({ selected: 'dodge', contributed: false });
    expect(result.issues.find(({ field }) => field === `feat:${fighter.id}`)?.message).toMatch(/Dexterity 13/);
  });

  it.each([
    ['human', 'fighter', 3, 2, 0],
    ['dwarf', 'fighter', 10, 2, 0],
    ['human', 'rogue', 18, 15, 5],
    ['dwarf', 'rogue', 14, 10, 2],
  ])('calculates the %s %s rank and language budgets from final Intelligence', (raceId, classId, int, ranks, languages) => {
    const humanRogue = raceId === 'human' && classId === 'rogue';
    const result = evaluateCharacter(coreCatalog, {
      ...createCharacter(),
      raceId,
      classId,
      favoredBonus: humanRogue ? 'skill' : 'hp',
      racialAbility: humanRogue ? 'int' : 'str',
      baseScores: { str: 10, dex: 10, con: 10, int, wis: 10, cha: 10 },
      skillRanks: humanRogue ? Object.fromEntries(coreCatalog.skills.slice(0, 15).map(({ id }) => [id, 1])) : {},
    });
    expect(result.skillBudget).toBe(ranks);
    expect(result.languages.budget).toBe(languages);
    if (humanRogue) expect(result.issues.some(({ field }) => field.startsWith('skill'))).toBe(false);
  });

  it('flags one-rank violations, overspending and stale race/class selections', () => {
    const choices = completeFighter();
    choices.skillRanks = { ...choices.skillRanks, perception: 2 };
    expect(evaluateCharacter(coreCatalog, choices).issues.map(({ field }) => field)).toContain('skill:perception');
    const invalidated = evaluateCharacter(coreCatalog, {
      ...choices,
      raceId: 'dwarf',
      classId: 'rogue',
      baseScores: { str: 14, dex: 13, con: 12, int: 3, wis: 10, cha: 8 },
      skillRanks: { ...choices.skillRanks, perception: 1, acrobatics: 1 },
      bonusLanguages: ['dwarven', 'orc', 'orc'],
    });
    expect(invalidated.issues.map(({ field }) => field)).toEqual(expect.arrayContaining([
      'skills', 'languages', 'language:0', 'language:1', 'language:2',
    ]));
    expect(invalidated.inactiveFeats).toHaveLength(2);
    expect(invalidated.languages.validChoices).toEqual([]);
    expect(invalidated.stats.initiative).toBe(1);
  });

  it('only adds class bonuses to ranked class skills and disallows duplicate feats', () => {
    const choices = completeFighter();
    const result = evaluateCharacter(coreCatalog, choices);
    expect(result.skills.find(({ id }) => id === 'climb')?.total).toBe(7);
    expect(result.skills.find(({ id }) => id === 'perception')?.total).toBe(1);
    expect(result.skills.find(({ id }) => id === 'handle-animal')?.unavailable).toBe(true);
    expect(result.skills.find(({ id }) => id === 'intimidate')?.total).toBe(-1);
    const [general, racial, fighter] = result.featSlots;
    const duplicate = evaluateCharacter(coreCatalog, {
      ...choices,
      feats: { [general.id]: 'improved-initiative', [racial.id]: 'iron-will', [fighter.id]: 'improved-initiative' },
    });
    expect(duplicate.featSlots.filter(({ contributed }) => contributed)).toHaveLength(1);
    expect(duplicate.stats.initiative).toBe(1);
    expect(duplicate.complete).toBe(false);
    expect(result.featSlots[2].options.find(({ id }) => id === 'toughness')?.reason).toMatch(/combat/i);
  });

  it('permits all slots to be filled with low Dexterity by moving Improved Initiative to Fighter', () => {
    const choices = completeFighter();
    choices.baseScores.dex = 3;
    expect(evaluateCharacter(coreCatalog, choices).complete).toBe(true);
  });
});
