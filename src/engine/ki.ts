import type { TableSession } from './character';
import { spendUse, spentUseCount } from './session';

export const kiCounter = 'monk-ki-pool';
export const ninjaKiFeature = 'ninja-ki-pool';
export const kiAbilities = [{ id: 'wis', name: 'Wisdom' }, { id: 'cha', name: 'Charisma' }] as const;
export type KiAbility = (typeof kiAbilities)[number]['id'];

export interface KiPool {
  ability: KiAbility;
  maximum: number;
  left: number;
  ninjaLevel: number;
  monkLevel: number;
}

export function kiLevels(classes: ReadonlyMap<string, number>) {
  const ninja = classes.get('ninja') ?? 0;
  const monk = classes.get('monk') ?? 0;
  return { ninjaLevel: ninja >= 2 ? ninja : 0, monkLevel: monk >= 4 ? monk : 0 };
}

export function kiPool(classes: ReadonlyMap<string, number>, sharedAbility: KiAbility | undefined,
  modifiers: Record<KiAbility, number | null>, extra: number, spent: number): KiPool | undefined {
  const { ninjaLevel, monkLevel } = kiLevels(classes);
  const ability = ninjaLevel && monkLevel ? sharedAbility : ninjaLevel ? 'cha' : monkLevel ? 'wis' : undefined;
  if (!ability || modifiers[ability] === null) return undefined;
  const maximum = Math.max(0, Math.floor((ninjaLevel + monkLevel) / 2) + modifiers[ability] + extra);
  return { ability, maximum, left: Math.max(0, maximum - spent), ninjaLevel, monkLevel };
}

interface KiAction {
  id: string;
  name: string;
  cost: number;
  action?: string;
  option?: string;
  note: string;
  upgrades?: readonly string[];
}

const acts: readonly KiAction[] = [
  { id: 'extra-strike', name: 'Extra full-attack strike', cost: 1, action: 'Swift', note: 'Add one attack at your highest attack bonus during a full attack.' },
  { id: 'speed', name: 'Increase speed', cost: 1, action: 'Swift', note: 'Gain 20 ft. of speed for 1 round.' },
  { id: 'stealth', name: 'Stealth bonus', cost: 1, action: 'Swift', note: 'Gain +4 insight on Stealth for 1 round.' },
  { id: 'acrobatic-master', name: 'Acrobatic Master', cost: 1, action: 'Swift', option: 'acrobatic-master', note: '+20 on one Acrobatics check before your next turn.' },
  { id: 'darkvision', name: 'Darkvision', cost: 1, action: 'Standard', option: 'darkvision', note: 'Gain darkvision 60 ft. for 1 hour.' },
  { id: 'feather-fall', name: 'Feather Fall', cost: 1, action: 'Immediate', option: 'feather-fall', note: 'Use feather fall at your Ninja level.' },
  { id: 'flurry-of-stars', name: 'Flurry of Stars', cost: 1, action: 'Swift', option: 'flurry-of-stars', note: 'Add two throws at your highest attack bonus during a shuriken full attack. All its shuriken attacks take −2.' },
  { id: 'ki-charge', name: 'Ki Charge', cost: 1, action: 'Standard', option: 'ki-charge', note: 'Charge and throw a weapon for a 5-ft. fire burst. See the trick for damage and the Reflex save.' },
  { id: 'shadow-clone', name: 'Shadow Clone', cost: 1, action: 'Standard', option: 'shadow-clone', note: 'Create 1d4 shadow duplicates as mirror image at your Ninja level.' },
  { id: 'smoke-bomb', name: 'Smoke Bomb', cost: 1, action: 'Standard', option: 'smoke-bomb', note: 'Create a 15-ft.-radius smokestick cloud at your position or throw it as a ranged touch attack with a 20-ft. range.', upgrades: ['poison-bomb', 'choking-bomb', 'blinding-bomb'] },
  { id: 'sudden-disguise', name: 'Sudden Disguise', cost: 1, action: 'Swift', option: 'sudden-disguise', note: 'Use disguise self for 1 minute per Ninja level.', upgrades: ['master-disguise'] },
  { id: 'vanishing-trick', name: 'Vanishing Trick', cost: 1, action: 'Swift', option: 'vanishing-trick', note: 'Use invisibility for 1 round per Ninja level.', upgrades: ['invisible-blade'] },
  { id: 'ventriloquism', name: 'Ventriloquism', cost: 1, action: 'Swift', option: 'ventriloquism', note: 'Throw your voice as ventriloquism for 1 minute per Ninja level.' },
  { id: 'ghost-step', name: 'Ghost Step', cost: 1, action: 'Swift', option: 'ghost-step', note: 'Move through up to 5 ft. of solid matter per Ninja level. Exit it by the end of your turn.' },
  { id: 'see-the-unseen', name: 'See the Unseen', cost: 1, action: 'Swift', option: 'see-the-unseen', note: 'Use see invisibility at your Ninja level.' },
  { id: 'shadow-split', name: 'Shadow Split', cost: 1, action: 'Standard', option: 'shadow-split', note: 'Send an illusory double in a fixed direction at twice your speed for 1 round per Ninja level. Interaction allows a Will save.' },
  { id: 'unbound-steps', name: 'Unbound Steps', cost: 1, action: 'Full-round (Light Steps)', option: 'unbound-steps', note: 'Use Light Steps on air, including changes in elevation. End on solid ground.' },
];
const hiddenMaster: KiAction = {
  id: 'hidden-master', name: 'Hidden Master', cost: 3, action: 'Standard',
  note: 'Use personal greater invisibility at your Ninja level, undetectable by magical detection.',
};
const manual: KiAction = { id: 'manual', name: 'Spend 1 ki', cost: 1, note: 'Record a Monk use, part of a Forgotten Trick spend, or another use resolved at the table.' };
const trick = (suffix: string) => `ninja-trick-${suffix}`;

export function kiActions(pool: KiPool, owned: ReadonlySet<string>) {
  if (!pool.ninjaLevel) return [];
  return [
    ...acts.filter(({ option }) => !option || owned.has(trick(option))),
    ...(owned.has('hidden-master') ? [hiddenMaster] : []),
    manual,
  ].map((action) => ({ ...action, upgrades: (action.upgrades ?? []).map(trick).filter((id) => owned.has(id)) }));
}

type Spend = { ok: true; session: TableSession } | { ok: false; message: string };

export function spendKi(session: TableSession, pool: KiPool, cost: number): Spend {
  if (!Number.isInteger(cost) || cost <= 0) return { ok: false, message: 'Enter a positive whole number of ki points.' };
  if (cost > pool.maximum - spentUseCount(session, kiCounter)) return { ok: false, message: 'Not enough ki.' };
  return { ok: true, session: spendUse(session, kiCounter, cost, pool.maximum) };
}

export function spendKiAction(session: TableSession, pool: KiPool, owned: ReadonlySet<string>, id: string) {
  const action = kiActions(pool, owned).find((candidate) => candidate.id === id);
  if (!action) return { ok: false as const, message: 'This ki action is unavailable.' };
  const outcome = spendKi(session, pool, action.cost);
  return outcome.ok ? { ...outcome, action } : outcome;
}
