import type { AbilityId, Amount } from '../catalog/types';

export interface ScaleContext {
  level: number;
  /** Class level at which an option was picked; only `levelBasis: 'since-pick'` reads it. */
  pickLevel?: number;
  /** Total character level; `levelBasis: 'character'` and `otherLevels` read it and fall back to `level`. */
  totalLevel?: number;
  modifiers: Record<AbilityId, number | null>;
  /** Base attack bonus and highest caster level; `levelBasis: 'bab'` and `'caster-level'` read them. */
  bab?: number;
  casterLevel?: number;
  /** Levels in each class; `classLevel` reads one of them. */
  classLevels?: ReadonlyMap<string, number>;
  /** Names a class for the explanations. */
  className?: (id: string) => string;
}

/** The level the `level` term reads, and the level `otherLevels` counts from. */
function levels(amount: Exclude<Amount, number>, context: ScaleContext, totalLevel: number) {
  if (amount.classLevel) {
    const level = context.classLevels?.get(amount.classLevel) ?? 0;
    return { level, owner: level };
  }
  const level = amount.levelBasis === 'since-pick' ? context.level - (context.pickLevel ?? 0)
    : amount.levelBasis === 'character' ? totalLevel
      : amount.levelBasis === 'bab' ? context.bab ?? 0
        : amount.levelBasis === 'caster-level' ? context.casterLevel ?? 0 : context.level;
  return { level, owner: context.level };
}

/** Evaluate a catalog number. Returns `null` when a required ability score is unresolved. */
export function evaluateScale(amount: Amount, context: ScaleContext): number | null {
  if (typeof amount === 'number') return amount;
  const totalLevel = context.totalLevel ?? context.level;
  const { level, owner } = levels(amount, context, totalLevel);
  let total = amount.base ?? 0;
  if (amount.otherLevels) total += Math.floor(Math.max(0, totalLevel - owner) / amount.otherLevels.divisor);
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

export interface ScalePart { label: string; value: number }

/** The terms of `evaluateScale` with their names, for the explanations. Empty when a required ability score is unresolved. */
export function scaleParts(amount: Amount, context: ScaleContext): ScalePart[] {
  if (typeof amount === 'number') return [{ label: 'Base', value: amount }];
  if (amount.ability && context.modifiers[amount.ability] === null) return [];
  const totalLevel = context.totalLevel ?? context.level;
  const { level, owner } = levels(amount, context, totalLevel);
  const name = amount.classLevel && context.className ? `${context.className(amount.classLevel)} level`
    : amount.levelBasis === 'bab' ? 'BAB' : amount.levelBasis === 'caster-level' ? 'Caster level' : 'Level';
  const parts: ScalePart[] = [];
  const add = (label: string, value: number) => parts.push({ label, value });
  if (amount.base) add('Base', amount.base);
  if (amount.otherLevels) add('Other class levels', Math.floor(Math.max(0, totalLevel - owner) / amount.otherLevels.divisor));
  if (amount.level) {
    const { multiplier = 1, divisor = 1, offset = 0 } = amount.level;
    add(`${name} ${level}`, Math.max(0, Math.floor((level + offset) * multiplier / divisor)));
  }
  if (amount.table) {
    let best: [number, number] | undefined;
    for (const row of amount.table) if (row[0] <= level && (!best || row[0] > best[0])) best = row;
    add(`${name} ${level}`, best?.[1] ?? 0);
  }
  if (amount.ability) {
    const modifier = context.modifiers[amount.ability]!;
    add(amount.ability.toUpperCase(), amount.abilityPositive ? Math.max(0, modifier) : modifier);
  }
  const sum = parts.reduce((total, part) => total + part.value, 0);
  if (amount.min !== undefined && sum < amount.min) add('Minimum', amount.min - sum);
  const limited = Math.max(amount.min ?? sum, sum);
  if (amount.max !== undefined && limited > amount.max) add('Maximum', amount.max - limited);
  return parts;
}
