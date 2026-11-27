import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

type Result = ReturnType<typeof evaluateCharacter>;
type PicksByLevel = Record<number, Record<string, string[]>>;

const scores = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };

export function build(classId: string, level: number, picks: PicksByLevel = {}, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  const entry = (at: number): AdvancementEntry => ({
    classId, hitDieResult: 1, skillRanks: {}, picks: picks[at] ?? {}, replacements: [],
  });
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: scores, picks: picks[1] ?? {},
    advancement: Array.from({ length: level - 1 }, (_, index) => entry(index + 2)), ...changes,
  };
}
export const sheet = (classId: string, level: number, picks?: PicksByLevel, changes?: Partial<CharacterChoices>): Result =>
  evaluateCharacter(coreCatalog, build(classId, level, picks, changes));

describe('sorcerer arcane bond (R9)', () => {
  const arcane = {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'],
    'sorcerer-arcane-class-skill:sorcerer:1': ['sorcerer-arcane-class-skill-arcana'],
  };

  it('counts the bond choice for arcane bloodline sorcerers only', () => {
    const pick = { 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'] };
    const arcaneBlood = sheet('sorcerer', 1, { 1: { ...arcane, ...pick } });
    const draconic = sheet('sorcerer', 1, { 1: { 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-draconic'], ...pick } });
    expect(arcaneBlood.progression.ownedFeatureIds.has('sorcerer-bond-familiar')).toBe(true);
    expect(draconic.progression.ownedFeatureIds.has('sorcerer-bond-familiar')).toBe(false);
  });

  it('gives the master the copied familiar benefit', () => {
    const result = sheet('sorcerer', 1, { 1: {
      ...arcane, 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'], 'sorcerer-familiar:sorcerer:1': ['sorcerer-familiar-toad'],
    } });
    const plain = sheet('sorcerer', 1, { 1: {
      ...arcane, 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-object'], 'sorcerer-bonded-object:sorcerer:1': ['sorcerer-bonded-object-ring'],
    } });
    expect(result.progression.ownedFeatureIds.has('sorcerer-familiar-toad')).toBe(true);
    expect(result.stats.hp - plain.stats.hp).toBe(3);
  });
});
