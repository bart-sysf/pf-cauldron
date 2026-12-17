import { maneuverNames, type ManeuverId } from '../catalog/types';
import type { Conditional, evaluateSheet } from './features';
import { stack } from './modifiers';

type Sheet = ReturnType<typeof evaluateSheet>;

export interface ManeuverView {
  id: ManeuverId;
  name: string;
  cmb: number | null;
  cmd: number | null;
  /** The character does not provoke when performing it. */
  safe: boolean;
  /** Situational lines for this maneuver only. */
  lines: Conditional[];
  /** It differs from the general numbers, is safe, or has lines. */
  special: boolean;
}
/** A base attack bonus the maneuver gets in place of the general one, such as Maneuver Mastery. */
export interface ManeuverBab { id: ManeuverId; label: string; value: number }

export const maneuverIds = Object.keys(maneuverNames) as ManeuverId[];

/** The bonuses that count for one maneuver, apart from the general ones: the character's own items without a condition. */
export function ownItems(trace: Sheet['trace'], stat: 'cmb' | 'cmd', id: ManeuverId) {
  return trace.maneuvers.filter((entry) => entry.stat === stat && entry.vs === undefined && entry.maneuvers.includes(id)).map(({ item }) => item);
}

/** The lines of one maneuver: its bonuses with an extra condition, shown with that condition. */
export function maneuverLines(trace: Sheet['trace'], id: ManeuverId): Conditional[] {
  return trace.conditionals.flatMap(({ target, items, maneuvers, extra }) => {
    if (!maneuvers?.includes(id) || extra === undefined) return [];
    const value = stack(items);
    if (!value) return [];
    const bonusType = items[0]!.bonusType;
    const sameType = bonusType && bonusType !== 'untyped' && items.every((item) => item.bonusType === bonusType);
    return [{ target, vs: extra, value, sources: [...new Set(items.map(({ source }) => source))], ...(sameType ? { bonusType } : {}) }];
  });
}

export function maneuverViews(sheet: Pick<Sheet, 'stats' | 'trace'>, bab: readonly ManeuverBab[]): ManeuverView[] {
  const { stats, trace } = sheet;
  const general = (stat: 'cmb' | 'cmd') => trace.byStat.get(stat) ?? [];
  return maneuverIds.map((id) => {
    const own = (stat: 'cmb' | 'cmd') => stat === 'cmb' ? ownItems(trace, 'cmb', id) : ownItems(trace, 'cmd', id);
    const adjust = (stat: 'cmb' | 'cmd') => stack([...general(stat), ...own(stat)]) - stack(general(stat));
    const cmb = stats.cmb === null ? null : stats.cmb + adjust('cmb') + bab.filter((entry) => entry.id === id).reduce((sum, { value }) => sum + value, 0);
    const cmd = stats.cmd === null ? null : stats.cmd + adjust('cmd');
    const safe = trace.safeManeuvers.has(id);
    const lines = maneuverLines(trace, id);
    return {
      id, name: maneuverNames[id], cmb, cmd, safe, lines,
      special: safe || lines.length > 0 || (cmb !== null && cmb !== stats.cmb) || (cmd !== null && cmd !== stats.cmd),
    };
  });
}
