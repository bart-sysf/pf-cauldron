import type { BonusType } from '../catalog/types';

export interface TypedValue {
  value: number;
  bonusType?: BonusType;
}

const stackingTypes = new Set<BonusType>(['untyped', 'dodge']);

/** Pathfinder stacking: the highest bonus of each type applies, untyped and dodge bonuses sum, penalties always sum. */
export function stack(values: readonly TypedValue[]): number {
  let total = 0;
  const highest = new Map<BonusType, number>();
  for (const { value, bonusType = 'untyped' } of values) {
    if (value < 0 || stackingTypes.has(bonusType)) total += value;
    else highest.set(bonusType, Math.max(highest.get(bonusType) ?? 0, value));
  }
  for (const value of highest.values()) total += value;
  return total;
}

const vsPrefixes = ['with ', 'in ', 'to ', 'for ', 'against ', 'while ', 'when ', 'on ', 'during ', 'under ', 'at ', 'after ', 'as '];
export { vsPrefixes };
/** Conditional wording: "vs evil outsiders" but "with Axes weapons". */
export function vsText(vs: string) {
  return vsPrefixes.some((prefix) => vs.startsWith(prefix)) ? vs : `vs ${vs}`;
}
