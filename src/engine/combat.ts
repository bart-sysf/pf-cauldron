import type { CombatFlag } from '../catalog/types';
import { combatOptionIds, type CombatOptionId, type TableSession } from './character';
import type { SourcedEffect } from './features';

export const combatOptionNames: Record<CombatOptionId, string> = {
  'power-attack': 'Power Attack', 'combat-expertise': 'Combat Expertise', 'deadly-aim': 'Deadly Aim', 'rapid-shot': 'Rapid Shot',
  'point-blank-shot': 'Point-Blank Shot', flanking: 'Flanking', 'fighting-defensively': 'Fighting defensively',
  'total-defense': 'Total defense', charge: 'Charge', 'higher-ground': 'Higher ground',
};
const featOptions = new Set<CombatOptionId>(['power-attack', 'combat-expertise', 'deadly-aim', 'rapid-shot', 'point-blank-shot']);
export type OptionState = 'turn' | 'kept' | undefined;
export type TapMode = 'cycle' | 'turn' | 'kept';

/** Options a character can use: feat options need the feat of the same id. */
export function availableOptions(feats: ReadonlySet<string>): CombatOptionId[] {
  return combatOptionIds.filter((id) => !featOptions.has(id) || feats.has(id));
}

/** Why an option can't be switched on right now. */
export function optionDisabled(session: TableSession, id: CombatOptionId): string | undefined {
  if (session.options?.['total-defense'] && (id === 'fighting-defensively' || id === 'charge' || id === 'combat-expertise')) {
    return 'Not with total defense';
  }
  if (id === 'charge' && (session.difficultTerrain || session.effects.some((effect) => ['fatigued', 'exhausted', 'entangled'].includes(effect)))) {
    return "Can't charge now";
  }
  return undefined;
}

export interface OptionContext { bab: number; acrobaticsRanks: number; mountedArchery?: boolean }
/** The penalty of Power Attack, Combat Expertise and Deadly Aim: 1, plus 1 per 4 base attack bonus. */
export const optionPenalty = (bab: number) => 1 + Math.floor(Math.max(0, bab) / 4);

/** Sheet effects of every option that is on. */
export function optionEffects(session: TableSession, { bab, acrobaticsRanks, mountedArchery }: OptionContext): SourcedEffect[] {
  const options = session.options ?? {};
  const penalty = optionPenalty(bab);
  const trained = acrobaticsRanks >= 3;
  const result: SourcedEffect[] = [];
  const add = (id: CombatOptionId, stat: 'melee' | 'ranged' | 'attack' | 'cmb' | 'ac', value: number, bonusType?: 'dodge') =>
    result.push({ effect: { kind: 'stat-modifier', stat, value, ...(bonusType ? { bonusType } : {}) }, source: combatOptionNames[id], session: true });
  if (options['power-attack']) { add('power-attack', 'melee', -penalty); add('power-attack', 'cmb', -penalty); }
  if (options['combat-expertise']) { add('combat-expertise', 'melee', -penalty); add('combat-expertise', 'cmb', -penalty); add('combat-expertise', 'ac', penalty, 'dodge'); }
  if (options['deadly-aim']) add('deadly-aim', 'ranged', -penalty);
  if (options['rapid-shot']) add('rapid-shot', 'ranged', -2);
  if (options['point-blank-shot']) add('point-blank-shot', 'ranged', 1);
  if (options.flanking) add('flanking', 'melee', 2);
  if (options['fighting-defensively']) { add('fighting-defensively', 'attack', -4); add('fighting-defensively', 'ac', trained ? 3 : 2, 'dodge'); }
  if (options['total-defense']) add('total-defense', 'ac', trained ? 6 : 4, 'dodge');
  if (options.charge) { add('charge', 'melee', 2); add('charge', 'ac', -2); }
  if (options['higher-ground']) add('higher-ground', 'melee', 1);
  const move = session.mounted?.move;
  if (move) {
    // A mount that double moves or runs spoils ranged attacks; Mounted Archery halves it.
    const penalty = (move === 'run' ? 8 : 4) / (mountedArchery ? 2 : 1);
    result.push({ effect: { kind: 'stat-modifier', stat: 'ranged', value: -penalty }, source: 'Mounted', session: true });
  }
  return result;
}

/** Extra damage from options. Power Attack: 2 per step, ×1.5 two-handed with a non-light weapon, ×½ off hand. */
export function optionDamage(session: TableSession, bab: number, kind: 'melee' | 'ranged' | 'thrown',
  grip: 'main' | 'off' | 'two-handed', light: boolean): number {
  const options = session.options ?? {};
  const base = 2 * optionPenalty(bab);
  if (kind === 'melee') {
    if (!options['power-attack']) return 0;
    return grip === 'off' ? Math.floor(base / 2) : grip === 'two-handed' && !light ? Math.floor(base * 3 / 2) : base;
  }
  return (options['deadly-aim'] ? base : 0) + (options['point-blank-shot'] ? 1 : 0);
}

/** What one tap does to an option state. Turns off always means a plain toggle between off and kept on. */
export function nextOptionState(state: OptionState, mode: TapMode): OptionState {
  if (mode === 'kept') return state ? undefined : 'kept';
  if (mode === 'turn') return state ? undefined : 'turn';
  return state === undefined ? 'turn' : state === 'turn' ? 'kept' : undefined;
}

/** Attack penalties for the main and off hand. */
export function twoWeaponPenalties(hasFeat: boolean, offLight: boolean): [number, number] {
  const main = hasFeat ? -4 : -6;
  const off = hasFeat ? -4 : -10;
  return offLight ? [main + 2, off + 2] : [main, off];
}

export interface Movement {
  move: number; double: number; run: number; charge: number; step: boolean; climb: number; noMove: boolean; prone: boolean;
}
const floorToFive = (value: number) => Math.floor(value / 5) * 5;

/** Movement in feet; 0 means "Not now". */
export function movement(speed: number | null, flags: ReadonlySet<CombatFlag>, terrain: boolean, heavyArmor: boolean): Movement {
  const noMove = flags.has('no-move');
  const prone = flags.has('prone');
  if (speed === null || speed <= 0 || noMove) return { move: 0, double: 0, run: 0, charge: 0, step: false, climb: 0, noMove, prone };
  const base = flags.has('half-speed') ? floorToFive(speed / 2) : speed;
  const move = terrain ? floorToFive(base / 2) : base;
  const double = terrain ? floorToFive(base) : base * 2;
  const free = !flags.has('no-run') && !terrain;
  return {
    move, double, run: free ? base * (heavyArmor ? 3 : 4) : 0, charge: free ? base * 2 : 0,
    step: !terrain && !prone, climb: Math.max(5, floorToFive(move / 4)), noMove, prone,
  };
}
