import { describe, expect, it } from 'vitest';
import { evaluateScale } from '../src/engine/scale';

const modifiers = { str: 0, dex: 0, con: 2, int: 0, wis: 0, cha: null };

describe('evaluateScale', () => {
  it('passes plain numbers through', () => {
    expect(evaluateScale(4, { level: 3, modifiers })).toBe(4);
  });

  it('adds base, a level term and an ability modifier', () => {
    const rage = { base: 2, level: { multiplier: 2 }, ability: 'con' as const };
    expect(evaluateScale(rage, { level: 3, modifiers })).toBe(10);
    expect(evaluateScale(rage, { level: 1, modifiers })).toBe(6);
  });

  it('rounds level divisions down and never counts a negative level term', () => {
    const scale = { level: { offset: -4, divisor: 4 } };
    expect(evaluateScale(scale, { level: 8, modifiers })).toBe(1);
    expect(evaluateScale(scale, { level: 11, modifiers })).toBe(1);
    expect(evaluateScale(scale, { level: 12, modifiers })).toBe(2);
    expect(evaluateScale(scale, { level: 2, modifiers })).toBe(0);
  });

  it('reads the highest table row at or below the level', () => {
    const scale = { table: [[7, 1], [10, 2]] as [number, number][] };
    expect(evaluateScale(scale, { level: 6, modifiers })).toBe(0);
    expect(evaluateScale(scale, { level: 7, modifiers })).toBe(1);
    expect(evaluateScale(scale, { level: 10, modifiers })).toBe(2);
    expect(evaluateScale(scale, { level: 20, modifiers })).toBe(2);
  });

  it('returns null when a needed ability score is unresolved', () => {
    expect(evaluateScale({ base: 3, ability: 'cha' }, { level: 1, modifiers })).toBeNull();
  });

  it('uses only a positive ability modifier when asked and clamps last', () => {
    const negative = { ...modifiers, wis: -1 };
    expect(evaluateScale({ ability: 'wis', abilityPositive: true }, { level: 1, modifiers: negative })).toBe(0);
    expect(evaluateScale({ level: { divisor: 2 }, min: 1 }, { level: 1, modifiers })).toBe(1);
    expect(evaluateScale({ level: {}, max: 5 }, { level: 9, modifiers })).toBe(5);
  });

  it('counts levels since the pick for option effects', () => {
    const scale = { level: { divisor: 4 }, levelBasis: 'since-pick' as const };
    expect(evaluateScale(scale, { level: 12, pickLevel: 4, modifiers })).toBe(2);
    expect(evaluateScale({ level: { divisor: 4 } }, { level: 12, pickLevel: 4, modifiers })).toBe(3);
  });
});

describe('character level scaling', () => {
  it('adds one per divisor levels beyond the owner level', () => {
    expect(evaluateScale({ level: {}, otherLevels: { divisor: 4 } }, { level: 1, totalLevel: 5, modifiers })).toBe(2);
  });

  it('reads the total level with levelBasis character', () => {
    const dc = { base: 10, level: { divisor: 2 }, levelBasis: 'character' as const };
    expect(evaluateScale(dc, { level: 1, totalLevel: 5, modifiers })).toBe(12);
  });

  it('falls back to the owner level without a total level', () => {
    expect(evaluateScale({ level: {}, otherLevels: { divisor: 4 } }, { level: 5, modifiers })).toBe(5);
    expect(evaluateScale({ level: { divisor: 2 }, levelBasis: 'character' }, { level: 5, modifiers })).toBe(2);
  });
});
