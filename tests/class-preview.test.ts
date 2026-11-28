import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { newClassPreview } from '../src/engine/class-preview';

const start = (): CharacterChoices => ({
  ...createCharacter(), raceId: 'dwarf', classId: 'fighter', favoredClassIds: ['fighter'], creationStep: null,
  generation: { method: 'manual' }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
  skillRanks: { climb: 1, ride: 1 },
  picks: { 'level-one': ['toughness'], 'fighter-bonus': ['improved-initiative'], 'favored-benefit': ['favored-hp'] },
});
const preview = (classId: string, choices = start()) => {
  const result = evaluateCharacter(coreCatalog, choices);
  return newClassPreview(coreCatalog, coreCatalog.classes.find(({ id }) => id === classId)!, {
    proficiencies: result.proficiencies, progression: result.progression, race: { id: choices.raceId },
  });
};
const skill = (id: string) => coreCatalog.skills.find((entry) => entry.id === id)!.name;

describe('new class preview (R5)', () => {
  const choices = { ...start(), advancement: [{ classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: { 'fighter-bonus:fighter:2': ['dodge'] }, replacements: [] }] };

  it('shows what Rogue adds to a Fighter 2', () => {
    const rogue = preview('rogue', choices);
    expect(rogue).toMatchObject({
      name: 'Rogue', hitDie: 8, skillRanks: 8, attack: 'Three-quarters', goodSaves: 'Reflex (DEX)',
      features: ['Sneak attack +1d6', 'trapfinding'], proficiencies: ['Hand crossbow'],
    });
    expect(rogue.classSkills).toHaveLength(15);
    expect(rogue.classSkills).toEqual(expect.arrayContaining([skill('knowledge-local'), 'Perform (all)', skill('acrobatics')]));
    expect(rogue.classSkills).toEqual([...rogue.classSkills].sort((a, b) => a.localeCompare(b)));
  });

  it('leaves out class skills the character already has', () => {
    const fighterSkills = evaluateCharacter(coreCatalog, choices).progression.classSkills;
    expect(fighterSkills.has('climb')).toBe(true);
    expect(preview('barbarian', choices).classSkills).not.toContain(skill('climb'));
  });
});
