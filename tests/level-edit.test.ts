import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateLevelEdit, levelRows } from '../src/engine/level-edit';

const start = (): CharacterChoices => ({
  ...createCharacter(), raceId: 'dwarf', classId: 'fighter', favoredClassIds: ['fighter'], creationStep: null,
  generation: { method: 'manual' }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
  skillRanks: { climb: 1, ride: 1 },
  picks: { 'level-one': ['toughness'], 'fighter-bonus': ['improved-initiative'], 'favored-benefit': ['favored-hp'] },
});
const entry = (changes: Partial<AdvancementEntry> = {}): AdvancementEntry => ({
  classId: 'fighter', hitDieResult: 5, favoredBenefit: 'hp', skillRanks: { climb: 1, ride: 1 }, picks: {}, replacements: [], ...changes,
});
const levels = (): CharacterChoices => ({
  ...start(),
  advancement: [
    entry({ picks: { 'fighter-bonus:fighter:2': ['dodge'] } }),
    entry({ picks: { 'level-feat:character:3': ['power-attack'] } }),
  ],
});

describe('editing an earlier level', () => {
  it('starts from a clean character', () => {
    expect(evaluateCharacter(coreCatalog, levels()).mechanicalIssues).toEqual([]);
  });

  it('refuses a level 2 pick that needs a feat taken later', () => {
    const choices = levels();
    const draft = entry({ picks: { 'fighter-bonus:fighter:2': ['cleave'] } });
    const result = evaluateLevelEdit(coreCatalog, choices, 0, draft);
    expect(result.issues).toContainEqual(expect.objectContaining({ field: 'choice:fighter-bonus:fighter:2:0', message: 'Requires Power Attack.' }));
    expect(result.commit).toBeUndefined();
  });

  it('replaces only the edited level', () => {
    const choices = levels();
    const draft = entry({ picks: { 'level-feat:character:3': ['mobility'] } });
    const result = evaluateLevelEdit(coreCatalog, choices, 1, draft);
    expect(result.issues).toEqual([]);
    expect(result.commit?.advancement[1].picks).toEqual({ 'level-feat:character:3': ['mobility'] });
    expect(result.commit?.advancement[0]).toEqual(choices.advancement[0]);
    expect(choices.advancement[1].picks).toEqual({ 'level-feat:character:3': ['power-attack'] });
  });

  it('reports broken later levels with their level', () => {
    const choices = levels();
    choices.advancement = [
      entry({ picks: { 'fighter-bonus:fighter:2': ['cleave'] } }),
      entry({ picks: { 'level-feat:character:3': ['mobility'] } }),
    ];
    const { mechanicalIssues } = evaluateCharacter(coreCatalog, choices);
    expect(mechanicalIssues).toContainEqual({ field: 'choice:fighter-bonus:fighter:2:0', message: 'Level 2: Requires Power Attack.', level: 2 });
    expect(mechanicalIssues).toContainEqual({ field: 'choice:level-feat:character:3:0', message: 'Level 3: Requires Dodge.', level: 3 });
  });
});

describe('levelRows', () => {
  it('counts class levels across the history', () => {
    const choices = start();
    choices.advancement = [entry(), entry({ classId: 'rogue' }), entry()];
    expect(levelRows(coreCatalog, choices)).toEqual([
      { level: 2, classId: 'fighter', name: 'Fighter', classLevel: 2 },
      { level: 3, classId: 'rogue', name: 'Rogue', classLevel: 1 },
      { level: 4, classId: 'fighter', name: 'Fighter', classLevel: 3 },
    ]);
  });
});
