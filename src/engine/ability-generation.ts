import { abilityNames, type AbilityId } from '../catalog/types';
import type { CharacterChoices } from './character';
import type { CharacterIssue } from './choices';

export const abilityIds = Object.keys(abilityNames) as AbilityId[];
export const pointBuyCosts: Readonly<Record<number, number>> = {
  7: -4, 8: -2, 9: -1, 10: 0, 11: 1, 12: 2, 13: 3, 14: 5, 15: 7, 16: 10, 17: 13, 18: 17,
};
export const pointBuyBudgets = [10, 15, 20, 25] as const;
export type PointBuyBudget = typeof pointBuyBudgets[number];
export type AbilityMethod = 'point-buy' | 'roll' | 'manual';

export interface AbilityRoll {
  id: string;
  dice: [number, number, number, number];
  total: number;
}

export type AbilityGeneration =
  | { method: 'point-buy'; budget: PointBuyBudget }
  | { method: 'manual' }
  | { method: 'roll'; rolls: AbilityRoll[]; assignments: Record<AbilityId, string | null> };

function abilityMap<T>(valueFor: (id: AbilityId) => T) {
  return Object.fromEntries(abilityIds.map((id) => [id, valueFor(id)])) as Record<AbilityId, T>;
}

export function rolledTotal(dice: AbilityRoll['dice']) {
  return dice.reduce((sum, value) => sum + value, 0) - Math.min(...dice);
}

function drawDie() {
  return Math.floor(Math.random() * 6) + 1;
}

export function evaluateAbilityGeneration({ generation, baseScores }: CharacterChoices) {
  const issues: CharacterIssue[] = [];
  const usedRolls = new Set<string>();
  const validAbilities = new Set<AbilityId>();
  const minimum = generation.method === 'point-buy' ? 7 : 3;
  for (const ability of abilityIds) {
    const base = baseScores[ability];
    if (generation.method === 'roll') {
      const roll = generation.rolls.find(({ id }) => id === generation.assignments[ability]);
      if (roll && roll.total === base && !usedRolls.has(roll.id)) {
        usedRolls.add(roll.id);
        validAbilities.add(ability);
      } else {
        issues.push({ field: `ability:${ability}`, message: 'Assign an unused rolled result to this ability.' });
      }
    } else if (base !== null && Number.isInteger(base) && base >= minimum && base <= 18) {
      validAbilities.add(ability);
    } else {
      issues.push({ field: `ability:${ability}`, message: `Enter a whole number from ${minimum} to 18.` });
    }
  }

  let spent: number | null = null;
  let remaining: number | null = null;
  if (generation.method === 'point-buy') {
    spent = abilityIds.reduce((sum, id) => {
      const score = baseScores[id];
      return sum + (score === null ? 0 : pointBuyCosts[score] ?? 0);
    }, 0);
    remaining = generation.budget - spent;
    if (remaining !== 0) {
      issues.push({ field: 'ability-method', message: remaining > 0
        ? `Spend ${remaining} more ability points.`
        : `Refund ${-remaining} ability points to stay within your budget.` });
    }
  }
  return { method: generation.method, spent, remaining, assigned: validAbilities.size, validAbilities, issues };
}

export function setPointBuyScore(choices: CharacterChoices, ability: AbilityId, score: number): CharacterChoices | undefined {
  if (choices.generation.method !== 'point-buy' || !Object.hasOwn(pointBuyCosts, score)) return;
  const previous = choices.baseScores[ability];
  const next = { ...choices, baseScores: { ...choices.baseScores, [ability]: score } };
  const { remaining } = evaluateAbilityGeneration(next);
  // Refunds remain possible after lowering a preset below the existing allocation.
  if (remaining !== null && remaining < 0 && (previous === null || score >= previous)) return;
  return next;
}

export function setPointBuyBudget(choices: CharacterChoices, budget: PointBuyBudget): CharacterChoices | undefined {
  if (choices.generation.method !== 'point-buy' || !pointBuyBudgets.includes(budget)) return;
  return { ...choices, generation: { method: 'point-buy', budget } };
}

export function resetPointBuy(choices: CharacterChoices, confirmed = false): CharacterChoices | undefined {
  if (choices.generation.method !== 'point-buy' || !confirmed) return;
  return { ...choices, baseScores: abilityMap(() => 10) };
}

export function requiresAbilityMethodConfirmation(choices: CharacterChoices, method: AbilityMethod) {
  return choices.generation.method !== method && method !== 'manual'
    && (Object.values(choices.baseScores).some((score) => score !== null)
      || (choices.generation.method === 'roll' && choices.generation.rolls.length > 0));
}

export function switchAbilityMethod(choices: CharacterChoices, method: AbilityMethod, confirmed = false, draw = drawDie): CharacterChoices | undefined {
  if (choices.generation.method === method) return choices;
  if (requiresAbilityMethodConfirmation(choices, method) && !confirmed) return;
  if (method === 'manual') return { ...choices, generation: { method }, baseScores: { ...choices.baseScores } };
  if (method === 'point-buy') return { ...choices, generation: { method, budget: 15 }, baseScores: abilityMap(() => 10) };
  return generateRolls({ ...choices, generation: { method, rolls: [], assignments: abilityMap(() => null) } }, true, draw);
}

export function generateRolls(choices: CharacterChoices, confirmed = false, draw = drawDie): CharacterChoices | undefined {
  if (choices.generation.method !== 'roll' || (!confirmed && choices.generation.rolls.length > 0)) return;
  const rolls: AbilityRoll[] = Array.from({ length: 6 }, (_, index) => {
    const dice = Array.from({ length: 4 }, () => draw()) as AbilityRoll['dice'];
    if (dice.some((value) => !Number.isInteger(value) || value < 1 || value > 6)) {
      throw new Error('A die draw must be a whole number from 1 to 6.');
    }
    return { id: `roll-${index + 1}`, dice, total: rolledTotal(dice) };
  });
  return { ...choices, generation: { method: 'roll', rolls, assignments: abilityMap(() => null) }, baseScores: abilityMap(() => null) };
}

export function assignRoll(choices: CharacterChoices, ability: AbilityId, rollId: string | null): CharacterChoices | undefined {
  const { generation } = choices;
  if (generation.method !== 'roll') return;
  if (rollId !== null && !generation.rolls.some(({ id }) => id === rollId)) return;
  const assignments = { ...generation.assignments };
  const owner = rollId === null ? undefined : abilityIds.find((id) => assignments[id] === rollId);
  if (owner && owner !== ability) assignments[owner] = assignments[ability];
  assignments[ability] = rollId;
  const baseScores = abilityMap((id) => generation.rolls.find((roll) => roll.id === assignments[id])?.total ?? null);
  return { ...choices, generation: { ...generation, assignments }, baseScores };
}
