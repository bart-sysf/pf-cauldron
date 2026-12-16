import { describe, expect, it } from 'vitest';
import { coreCatalog as catalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type TableSession } from '../src/engine/character';
import { dcModifier, prepContext, preparationSlots } from '../src/engine/spell-preparation';
import { castingModifier } from '../src/engine/spell-progression';
import { inventoryOf, owned } from './helpers';

/** A level 1 caster with 18 in the casting ability: base 16 and the human +2. */
function slotsOf(classId: string, ability: 'cha' | 'wis' | 'int', changes: Partial<CharacterChoices> = {}) {
  const choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, [ability]: 16 },
    picks: { 'human-adjustment': [`racial-${ability}`] }, ...changes,
  };
  const { progression } = evaluateCharacter(catalog, choices);
  const ctx = prepContext(catalog, choices, progression, classId)!;
  const first = preparationSlots(ctx).find(({ level }) => level === 1)!;
  // The Combat view works out its DC from the current ability.
  expect(first.dc).toBe(11 + castingModifier(progression.currentAbilities, ctx.casting));
  expect(first.dc).toBe(11 + dcModifier(ctx)!);
  return { dc: first.dc, regular: first.regular };
}
const worn = (itemId: string) => ({ inventory: inventoryOf([owned(itemId)]) });
const session = (changes: Partial<TableSession>) => ({ session: { ...emptySession(), ...changes } });
const splendor = (value: number) => session({ custom: [
  { id: 'a', label: "Eagle's splendor", target: { kind: 'ability', ability: 'cha' }, value, bonusType: 'enhancement' },
] });

describe('ability boosts on the Spells page', () => {
  it('uses the built score without boosts', () => {
    expect(slotsOf('sorcerer', 'cha')).toEqual({ dc: 15, regular: 4 });
  });

  it('counts a worn headband in the save DC', () => {
    expect(slotsOf('sorcerer', 'cha', worn('headband-of-alluring-charisma-2'))).toEqual({ dc: 16, regular: 5 });
    expect(slotsOf('cleric', 'wis', worn('headband-of-inspired-wisdom-2')).dc).toBe(16);
    expect(slotsOf('wizard', 'int', worn('headband-of-vast-intelligence-2')).dc).toBe(16);
  });

  it('raises the DC but not the bonus spells for a temporary boost', () => {
    // Charisma 22 would give a second level 1 bonus spell, but only a lasting increase does.
    expect(slotsOf('sorcerer', 'cha', splendor(4))).toEqual({ dc: 17, regular: 4 });
  });

  it('lowers the DC for ability damage and keeps the slots', () => {
    expect(slotsOf('sorcerer', 'cha', session({ abilityDamage: { cha: 2 } }))).toEqual({ dc: 14, regular: 4 });
  });
});
