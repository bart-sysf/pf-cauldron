import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
const entry = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry => ({
  classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [], ...changes,
});
const humanBarbarian = (activeStates?: string[]) => base({
  raceId: 'human', classId: 'barbarian', favoredClassIds: ['barbarian'],
  baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
  picks: { 'human-adjustment': ['racial-str'] }, activeStates,
});
const skill = (result: ReturnType<typeof evaluateCharacter>, id: string) => result.skills.find((entry) => entry.id === id)!;
const feature = (result: ReturnType<typeof evaluateCharacter>, id: string) => result.features.find((entry) => entry.id === id)!;

describe('Worked example 1: Human Barbarian 1', () => {
  it('computes the statistics while not raging', () => {
    const result = evaluateCharacter(coreCatalog, humanBarbarian());
    expect(result.stats).toMatchObject({
      hp: 14, ac: 11, touchAc: 11, flatFootedAc: 10, cmb: 5, cmd: 16, melee: 5, ranged: 2, speed: 40,
      fort: 4, will: 0, size: 'medium',
    });
    expect(feature(result, 'barbarian-rage')).toMatchObject({ group: 'Barbarian', uses: '6 rounds/day' });
    expect(result.states).toMatchObject([{ id: 'rage', name: 'Raging', active: false }]);
  });

  it('recomputes while raging', () => {
    const result = evaluateCharacter(coreCatalog, humanBarbarian(['rage']));
    expect(result.abilities.str.score).toBe(18);
    expect(result.currentAbilities).toMatchObject({ str: { score: 22 }, con: { score: 18 } });
    expect(result.stats).toMatchObject({
      hp: 16, ac: 9, touchAc: 9, flatFootedAc: 8, cmb: 7, cmd: 16, melee: 7, fort: 6, will: 2,
    });
    expect(feature(result, 'barbarian-rage').uses).toBe('6 rounds/day');
    expect(skill(result, 'bluff').blocked).toBe('Unavailable while Raging');
    expect(skill(result, 'intimidate').blocked).toBeUndefined();
    const calm = evaluateCharacter(coreCatalog, humanBarbarian());
    expect(skill(result, 'climb').total).toBe(skill(calm, 'climb').total! + 2);
  });

  it('ignores a saved state whose feature is not active', () => {
    const fighter = base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
      baseScores: { str: 14, dex: 13, con: 12, int: 14, wis: 10, cha: 8 }, activeStates: ['rage'],
    });
    const result = evaluateCharacter(coreCatalog, fighter);
    expect(result.states).toEqual([]);
    expect(result.stats.hp).toBe(11);
  });
});

describe('Worked example 2: Gnome Rogue 1', () => {
  const choices = base({
    raceId: 'gnome', classId: 'rogue', favoredClassIds: ['rogue'], skillRanks: { 'disable-device': 1 },
    baseScores: { str: 10, dex: 14, con: 12, int: 14, wis: 10, cha: 10 },
  });
  const result = evaluateCharacter(coreCatalog, choices);

  it('computes small-size statistics', () => {
    expect(result.stats).toMatchObject({
      size: 'small', speed: 20, ac: 13, touchAc: 13, flatFootedAc: 11, cmb: -2, cmd: 10, melee: 0, ranged: 3,
    });
  });

  it('adds trapfinding and lists conditional lines', () => {
    expect(skill(result, 'disable-device').total).toBe(2 + 1 + 3 + 1);
    expect(result.conditionals).toContainEqual({ target: 'skill:perception', value: 1, vs: 'to find traps', sources: ['Trapfinding'] });
    expect(result.conditionals).toContainEqual({ target: 'ac', value: 4, vs: 'monsters of the giant subtype', sources: ['Defensive training'], bonusType: 'dodge' });
    expect(result.conditionals).toContainEqual({ target: 'saves', value: 2, vs: 'illusion spells and effects', sources: ['Illusion resistance'], bonusType: 'racial' });
  });
});

describe('Worked example 3: Dwarf Fighter 2', () => {
  const result = evaluateCharacter(coreCatalog, base({
    raceId: 'dwarf', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
    advancement: [entry('fighter', { picks: { 'fighter-bonus:fighter:2': ['dodge'] } })],
  }));
  it('lists bravery and hardy conditionals and keeps dwarf speed', () => {
    expect(result.conditionals).toContainEqual({ target: 'will', value: 1, vs: 'fear', sources: ['Bravery'] });
    expect(result.conditionals).toContainEqual(expect.objectContaining({
      target: 'saves', value: 2, vs: 'poison, spells and spell-like abilities', sources: ['Hardy'],
    }));
    expect(result.stats.speed).toBe(20);
  });
});

describe('Worked example 4: Human Monk 4', () => {
  const result = evaluateCharacter(coreCatalog, base({
    raceId: 'human', classId: 'monk', favoredClassIds: ['monk'],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 14, cha: 10 }, picks: { 'human-adjustment': ['racial-wis'] },
    advancement: [entry('monk'), entry('monk'), entry('monk')],
  }));
  it('adds Wisdom and monk levels to AC and CMD and uses the monk level for CMB', () => {
    expect(result.abilities.wis.modifier).toBe(3);
    expect(result.stats).toMatchObject({ ac: 10 + 0 + 3 + 1, cmd: 10 + 3 + 3 + 1, cmb: 4, speed: 40, bab: 3 });
    expect(feature(result, 'monk-ki-pool').uses).toBe('5 points');
  });
});

describe('Worked example 5: Halfling', () => {
  const result = evaluateCharacter(coreCatalog, base({
    raceId: 'halfling', classId: 'fighter', favoredClassIds: ['fighter'], skillRanks: { stealth: 1 },
    baseScores: { str: 12, dex: 14, con: 10, int: 10, wis: 10, cha: 10 },
  }));
  it('fixes Stealth and Perception', () => {
    expect(skill(result, 'stealth').total).toBe(3 + 1 + 4);
    expect(skill(result, 'perception').total).toBe(2);
  });
  it('adds the halfling luck save bonus and a fear conditional', () => {
    expect(result.stats).toMatchObject({ fort: 3, size: 'small', speed: 20 });
    expect(result.conditionals).toContainEqual({ target: 'saves', value: 2, vs: 'fear', sources: ['Fearless'] });
  });
});

describe('No new features', () => {
  it('keeps the existing Human Fighter 1 numbers', () => {
    const result = evaluateCharacter(coreCatalog, base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
      baseScores: { str: 14, dex: 13, con: 12, int: 14, wis: 10, cha: 8 }, picks: { 'human-adjustment': ['racial-str'] },
    }));
    expect(result.stats).toMatchObject({ hp: 11, initiative: 1, ac: 11, bab: 1, fort: 3, ref: 1, will: 0 });
  });
});
