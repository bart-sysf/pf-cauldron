import type { AbilityId, Amount } from '../catalog/types';

export interface ScaleContext {
  level: number;
  /** Class level at which an option was picked; only `levelBasis: 'since-pick'` reads it. */
  pickLevel?: number;
  /** Total character level; `levelBasis: 'character'` and `otherLevels` read it and fall back to `level`. */
  totalLevel?: number;
  modifiers: Record<AbilityId, number | null>;
}

/** Evaluate a catalog number. Returns `null` when a required ability score is unresolved. */
export function evaluateScale(amount: Amount, context: ScaleContext): number | null {
  if (typeof amount === 'number') return amount;
  const totalLevel = context.totalLevel ?? context.level;
  const level = amount.levelBasis === 'since-pick' ? context.level - (context.pickLevel ?? 0)
    : amount.levelBasis === 'character' ? totalLevel : context.level;
  let total = amount.base ?? 0;
  if (amount.otherLevels) total += Math.floor(Math.max(0, totalLevel - context.level) / amount.otherLevels.divisor);
  if (amount.level) {
    const { multiplier = 1, divisor = 1, offset = 0 } = amount.level;
    total += Math.max(0, Math.floor((level + offset) * multiplier / divisor));
  }
  if (amount.table) {
    let best: [number, number] | undefined;
    for (const row of amount.table) if (row[0] <= level && (!best || row[0] > best[0])) best = row;
    total += best?.[1] ?? 0;
  }
  if (amount.ability) {
    const modifier = context.modifiers[amount.ability];
    if (modifier === null) return null;
    total += amount.abilityPositive ? Math.max(0, modifier) : modifier;
  }
  if (amount.min !== undefined) total = Math.max(amount.min, total);
  if (amount.max !== undefined) total = Math.min(amount.max, total);
  return total;
}
