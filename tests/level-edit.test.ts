import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { classLevelRows, evaluateLevelEdit, levelRows } from '../src/engine/level-edit';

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

describe('classLevelRows (R6)', () => {
  const taken = (classId: string, ...next: string[]): CharacterChoices => ({
    ...createCharacter(), classId, advancement: next.map((id) => entry({ classId: id })),
  });
  const repeat = (count: number, id: string) => Array.from({ length: count }, () => id);
  const row = (choices: CharacterChoices) => classLevelRows(coreCatalog, choices).map(({ name, level, levels, bab, fort, ref, will, casterLevel }) =>
    [`${name} ${level}`, levels, bab, fort, ref, will, casterLevel]);

  it('lists Druid 4 / Ranger 4 with each class on its own', () => {
    expect(row(taken('druid', ...repeat(3, 'druid'), ...repeat(4, 'ranger')))).toEqual([
      ['Druid 4', '1–4', 3, 4, 1, 4, 4], ['Ranger 4', '5–8', 4, 4, 4, 1, 1],
    ]);
  });

  it('lists Wizard 3 / Sorcerer 2', () => {
    expect(row(taken('wizard', 'wizard', 'wizard', 'sorcerer', 'sorcerer'))).toEqual([
      ['Wizard 3', '1–3', 1, 1, 1, 3, 3], ['Sorcerer 2', '4–5', 1, 0, 0, 3, 2],
    ]);
  });

  it('splits non-consecutive levels and keeps the order the classes were taken', () => {
    const rows = classLevelRows(coreCatalog, taken('fighter', 'rogue', 'fighter'));
    expect(rows.map(({ name, level, levels, casterLevel }) => [name, level, levels, casterLevel])).toEqual([
      ['Fighter', 2, '1, 3', null], ['Rogue', 1, '2', null],
    ]);
  });
});
