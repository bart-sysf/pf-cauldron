import type { combatSummary } from '../engine/progression';
import type { TableProps } from './useTable';

/** The Combat view's sheet: carried weapons, option damage, and the numbers with no effects for comparison. */
export type CombatSheet = ReturnType<typeof combatSummary>;
export interface CombatProps extends TableProps { combat: CombatSheet }

/** `higher` is better for the character, so it is blue; `lower` is rust. */
export function tone(now: number | null | undefined, before: number | null | undefined): 'higher' | 'lower' | undefined {
  if (now === null || now === undefined || before === null || before === undefined || now === before) return undefined;
  return now > before ? 'higher' : 'lower';
}
