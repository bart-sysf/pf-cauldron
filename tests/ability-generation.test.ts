import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import {
  assignRoll, evaluateAbilityGeneration, generateRolls, pointBuyCosts, resetPointBuy, setPointBuyBudget,
  setPointBuyScore, switchAbilityMethod,
} from '../src/engine/ability-generation';
import { abilities, createCharacter, evaluateCharacter } from '../src/engine/character';

describe('ability generation', () => {
  it.each([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])('charges and refunds purchase score %s at its full cost', (score) => {
    let draft = setPointBuyBudget(createCharacter(), 25)!;
    draft = setPointBuyScore(draft, 'str', score)!;
    expect(evaluateAbilityGeneration(draft).spent).toBe(pointBuyCosts[score]);
    expect(setPointBuyScore(draft, 'str', 10)?.baseScores.str).toBe(10);
    expect(setPointBuyScore(draft, 'str', 6)).toBeUndefined();
    expect(setPointBuyScore(draft, 'str', 19)).toBeUndefined();
    expect(setPointBuyScore(draft, 'str', 10.5)).toBeUndefined();
  });

  it('resets only after confirmation, retaining the selected preset', () => {
    const draft = setPointBuyScore(setPointBuyBudget(createCharacter(), 20)!, 'str', 14)!;
    expect(resetPointBuy(draft)).toBeUndefined();
    expect(resetPointBuy(draft, true)).toMatchObject({ generation: { method: 'point-buy', budget: 20 }, baseScores: { str: 10 } });
    expect(draft.baseScores.str).toBe(14);
  });

  it('keeps invalid manual entries visible and applies race adjustments after base costs', () => {
    const draft = switchAbilityMethod(createCharacter(), 'manual')!;
    for (const value of [null, 2, 19, 12.5]) {
      draft.baseScores.str = value;
      expect(evaluateAbilityGeneration(draft).issues).toContainEqual(expect.objectContaining({ field: 'ability:str'}));
      expect(draft.baseScores.str).toBe(value);
    }
    const pointBuy = {...createCharacter(), raceId: 'dwarf'};
    const result = evaluateCharacter(coreCatalog, pointBuy);
    expect(result.generation.spent).toBe(0);
    expect(result.abilities.con).toMatchObject({ base: 10, adjustment: 2, score: 12 });
    expect(result.abilities.cha).toMatchObject({ base: 10, adjustment: -2, score: 8 });
  });

  it('uses the Core purchase table, refunds and exact base-score budget', () => {
    expect(Object.values(pointBuyCosts)).toEqual([-4, -2, -1, 0, 1, 2, 3, 5, 7, 10, 13, 17]);
    let draft = createCharacter();
    expect(draft.baseScores.str).toBe(10);
    const scores = { str: 14, dex: 14, con: 12, int: 12, wis: 11, cha: 10 };
    for (const ability of abilities) draft = setPointBuyScore(draft, ability, scores[ability])!;
    expect(evaluateAbilityGeneration(draft)).toMatchObject({ spent: 15, remaining: 0, issues: [] });
    expect(setPointBuyScore(draft, 'str', 15)).toBeUndefined();
    draft = setPointBuyScore(draft, 'str', 13)!;
    expect(evaluateAbilityGeneration(draft).remaining).toBe(2);
    draft = setPointBuyBudget(draft, 10)!;
    expect(evaluateAbilityGeneration(draft).remaining).toBe(-3);
    expect(evaluateCharacter(coreCatalog, draft).issues.some(({ field }) => field === 'ability-method')).toBe(true);
    expect(setPointBuyScore(draft, 'dex', 13)).toBeDefined();
  });

  it('requires confirmation before replacements and preserves manual boundaries', () => {
    const original = createCharacter();
    const manual = switchAbilityMethod(original, 'manual')!;
    manual.baseScores.str = 3;
    manual.baseScores.dex = 18;
    expect(evaluateAbilityGeneration(manual).assigned).toBe(6);
    expect(switchAbilityMethod(manual, 'point-buy')).toBeUndefined();
    expect(manual.baseScores.str).toBe(3);
    expect(switchAbilityMethod(manual, 'point-buy', true)?.baseScores.str).toBe(10);
  });

  it('drops lowest independent dice and assigns identical totals by identity with swaps', () => {
    const draws = [1, 6, 6, 2, 1, 1, 1, 1, 6, 6, 6, 6, 1, 6, 6, 2, 2, 2, 2, 2, 3, 3, 3, 3];
    const rolled = switchAbilityMethod(createCharacter(), 'roll', true, () => draws.shift()!)!;
    if (rolled.generation.method !== 'roll') throw new Error('Expected rolls');
    expect(rolled.generation.rolls.map(({ total }) => total)).toEqual([14, 3, 18, 14, 6, 9]);
    const [first, second, , fourth] = rolled.generation.rolls;
    let assigned = assignRoll(rolled, 'str', first.id)!;
    assigned = assignRoll(assigned, 'dex', fourth.id)!;
    assigned = assignRoll(assigned, 'con', second.id)!;
    assigned = assignRoll(assigned, 'str', second.id)!;
    expect(assigned.baseScores).toMatchObject({ str: 3, dex: 14, con: 14 });
    expect(evaluateAbilityGeneration(assigned).assigned).toBe(3);
    expect(generateRolls(assigned)).toBeUndefined();
    const snapshot = structuredClone(assigned);
    expect(evaluateCharacter(coreCatalog, snapshot).abilities.str.base).toBe(3);
    expect(snapshot).toEqual(assigned);
    expect(assignRoll(assigned, 'str', null)?.baseScores.str).toBeNull();
  });
});
