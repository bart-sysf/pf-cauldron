import type { AbilityId, Amount, Catalog, CombatFlag, CombatOption, Effect, OptionDamageEntry } from '../catalog/types';
import type { TableSession } from './character';
import type { OwnedEffect } from './effects';
import type { SourcedEffect } from './features';
import { evaluateScale } from './scale';
import { spentUseCount } from './session';

export type OptionState = 'turn' | 'kept' | undefined;
export type TapMode = 'cycle' | 'turn' | 'kept';
type Grip = 'main' | 'off' | 'two-handed';
type OptionSession = Pick<TableSession, 'options'>;

export interface OptionContext {
  catalog: Catalog; bab: number; casterLevel: number; classLevels: ReadonlyMap<string, number>; totalLevel: number;
  modifiers: Record<AbilityId, number | null>; ranks: Readonly<Record<string, number>>;
  feats: ReadonlySet<string>; features: ReadonlySet<string>; selected: ReadonlySet<string>;
  /** Active state ids. */
  states: ReadonlySet<string>;
  /** Effects of everything the character owns, for `option-modifier` and effects gated on an option. */
  owned: readonly OwnedEffect[];
  mountedArchery?: boolean;
  /** Uses per day (or rounds) of each active feature, for `spends`. */
  uses: ReadonlyMap<string, number>;
}
export interface OptionView { id: string; name: string; text: string; state: OptionState; disabled?: string }

/** The ten options Cauldron always had come first, in this order. */
const original = ['power-attack', 'combat-expertise', 'deadly-aim', 'rapid-shot', 'point-blank-shot', 'flanking',
  'fighting-defensively', 'total-defense', 'charge', 'higher-ground'];

const number = (amount: Amount, ctx: OptionContext) => evaluateScale(amount, {
  level: ctx.totalLevel, totalLevel: ctx.totalLevel, bab: ctx.bab, casterLevel: ctx.casterLevel, classLevels: ctx.classLevels, modifiers: ctx.modifiers,
}) ?? 0;
const owns = (option: CombatOption, ctx: OptionContext) => !(option.feats || option.features || option.choiceOptions)
  || Boolean(option.feats?.some((id) => ctx.feats.has(id)) || option.features?.some((id) => ctx.features.has(id))
    || option.choiceOptions?.some((id) => ctx.selected.has(id)));

/** The switches a character can use, the original ten first. */
export function ownedOptions(ctx: OptionContext): CombatOption[] {
  const owned = ctx.catalog.combatOptions.filter((option) => !option.action && owns(option, ctx));
  const rank = (option: CombatOption) => original.indexOf(option.id);
  return [...owned.filter((option) => rank(option) >= 0).sort((a, b) => rank(a) - rank(b)),
    ...owned.filter((option) => rank(option) < 0).sort((a, b) => a.name.localeCompare(b.name))];
}

/** The action lines a character owns, after the ones another action replaces. */
export function lineActions(ctx: OptionContext): CombatOption[] {
  const owned = ctx.catalog.combatOptions.filter((option) => option.action && owns(option, ctx));
  const replaced = new Set(owned.flatMap(({ replaces }) => replaces ?? []));
  return owned.filter(({ id }) => !replaced.has(id));
}

const gateName = (ctx: OptionContext, id: string) =>
  ctx.catalog.combatOptions.find((option) => option.id === id)?.name
  ?? ctx.catalog.features.find(({ state }) => state?.id === id)?.state?.name ?? id;
const gateOn = (session: OptionSession, ctx: OptionContext, id: string) =>
  ctx.states.has(id) || Boolean(session.options?.[id] && ctx.catalog.combatOptions.some((option) => option.id === id && !option.when));
const gates = (when: CombatOption['when']) => when === undefined ? [] : [when].flat();

/** Why an option can't be switched on right now. */
export function optionDisabled(session: TableSession, ctx: OptionContext, option: CombatOption): string | undefined {
  const excluder = ctx.catalog.combatOptions.find((other) => other.excludes?.includes(option.id) && session.options?.[other.id]);
  if (excluder) return `Not with ${excluder.name.toLowerCase()}`;
  if (option.blockedBy?.some((id) => session.effects.includes(id)) || (option.terrain && session.difficultTerrain)) return option.blockedText ?? 'Not now';
  const missing = gates(option.when).filter((id) => !gateOn(session, ctx, id));
  if (missing.length) return `Needs ${missing.map((id) => gateName(ctx, id)).join(', ')}`;
  if (option.spends && (ctx.uses.get(option.spends.feature) ?? 0) - spentUseCount(session, option.spends.feature) < option.spends.amount) {
    return 'Not enough rounds left';
  }
  return undefined;
}

/** Options that are on and whose `when` holds. Unknown ids and options the character lost are ignored. */
export function activeOptions(session: OptionSession, ctx: OptionContext): CombatOption[] {
  return ownedOptions(ctx).filter((option) => session.options?.[option.id] && gates(option.when).every((id) => gateOn(session, ctx, id)));
}

export function optionStep(option: CombatOption, ctx: OptionContext): number {
  return option.step === undefined ? 1 : number(option.step, ctx);
}

const modifiers = (ctx: OptionContext, id: string): Extract<Effect, { kind: 'option-modifier' }>[] => ctx.owned.flatMap(({ effect }) =>
  effect.kind === 'option-modifier' && effect.option === id ? [effect] : []);
/** The Vital Strike bonus of Devastating Strike, and whether it also confirms critical hits. */
export function dieBonus(ctx: OptionContext, id: string, dice: number) {
  const mods = modifiers(ctx, id);
  const rule = mods.find(({ dieBonus }) => dieBonus)?.dieBonus;
  return { value: rule ? Math.min(rule.max, rule.value * (dice - 1)) : 0, confirm: mods.some(({ confirm }) => confirm) };
}
/** Furious Focus: the first attack of a two-handed weapon ignores the option's melee penalty. Gives what comes back, and who gives it. */
export function firstAttackRefund(session: OptionSession, ctx: OptionContext): { value: number; source: string } | undefined {
  let value = 0;
  let source: string | undefined;
  for (const option of activeOptions(session, ctx)) {
    const owner = ctx.owned.find(({ effect }) => effect.kind === 'option-modifier' && effect.option === option.id && effect.firstAttack === 'two-handed');
    if (!owner) continue;
    const step = optionStep(option, ctx);
    for (const stat of option.effects) {
      const amount = stat.stat === 'melee' || stat.stat === 'attack' ? effectValue(stat, ctx, step) : undefined;
      if (typeof amount === 'number' && amount < 0) { value -= amount; source = owner.source; }
    }
  }
  return source ? { value, source } : undefined;
}
export const optionNotes = (ctx: OptionContext, id: string) => modifiers(ctx, id).flatMap(({ note }) => note ? [note] : []);

type Stat = CombatOption['effects'][number];
const effectValue = (stat: Stat, ctx: OptionContext, step: number): Amount | undefined => {
  if (stat.ranks && (ctx.ranks[stat.ranks.skill] ?? 0) < stat.ranks.min) return undefined;
  const value = stat.perStep ? (stat.value as number) * step : stat.value;
  return stat.negative ? -(value as number) : value;
};

/** Sheet effects of every option that is on. */
export function optionEffects(session: OptionSession & Partial<Pick<TableSession, 'mounted'>>, ctx: OptionContext): SourcedEffect[] {
  const result: SourcedEffect[] = [];
  for (const option of activeOptions(session, ctx)) {
    const step = optionStep(option, ctx);
    for (const stat of option.effects) {
      const value = effectValue(stat, ctx, step);
      if (value === undefined) continue;
      result.push({
        source: option.name, session: true,
        effect: {
          // A bonus bound to one weapon is a weapon effect, which only the attack and damage stats carry.
          kind: 'stat-modifier', stat: stat.weapon && (stat.stat === 'melee' || stat.stat === 'ranged') ? 'attack' : stat.stat, value,
          ...(stat.bonusType ? { bonusType: stat.bonusType } : {}), ...(stat.vs ? { vs: stat.vs } : {}),
          ...(stat.weapon ? { weapon: stat.weapon } : {}), ...(stat.maneuvers ? { maneuvers: stat.maneuvers } : {}),
        },
      });
    }
  }
  const move = session.mounted?.move;
  if (move) {
    // A mount that double moves or runs spoils ranged attacks; Mounted Archery halves it.
    const penalty = (move === 'run' ? 8 : 4) / (ctx.mountedArchery ? 2 : 1);
    result.push({ effect: { kind: 'stat-modifier', stat: 'ranged', value: -penalty }, source: 'Mounted', session: true });
  }
  return result;
}

const multiplierText = (value: number) => value === 1.5 ? ' ×1.5' : value === 2 ? ' ×2' : value === 0.5 ? ' ×½' : value === 1 ? '' : ` ×${value}`;
/** The damage multiplier of an entry for a grip, after `option-modifier`. */
function damageMultiplier(entry: OptionDamageEntry, option: CombatOption, ctx: OptionContext, grip: Grip, light: boolean) {
  if (grip === 'off') return entry.offHand ?? 1;
  if (grip === 'two-handed' && !light && entry.twoHanded) {
    return modifiers(ctx, option.id).find(({ twoHanded }) => twoHanded !== undefined)?.twoHanded ?? entry.twoHanded;
  }
  return 1;
}

/** Extra damage from options, with one part per option. */
export function optionDamage(session: OptionSession, ctx: OptionContext, kind: 'melee' | 'ranged' | 'thrown', grip: Grip, light: boolean) {
  const parts: { label: string; value: number }[] = [];
  for (const option of activeOptions(session, ctx)) {
    const step = optionStep(option, ctx);
    let value = 0;
    let multiplier = 1;
    for (const entry of option.damage ?? []) {
      if (!entry.attacks.includes(kind)) continue;
      const base = entry.perStep ? (entry.value as number) * step : number(entry.value, ctx);
      multiplier = damageMultiplier(entry, option, ctx, grip, light);
      value += Math.floor(base * multiplier);
    }
    if (value !== 0) parts.push({ label: `${option.name}${multiplierText(multiplier)}`, value });
  }
  return { value: parts.reduce((sum, part) => sum + part.value, 0), parts };
}

const signed = (value: number) => value >= 0 ? `+${value}` : String(value);
const statLabels: Record<Stat['stat'], string> = {
  attack: 'attacks', melee: 'melee', ranged: 'ranged', damage: 'damage', 'melee-damage': 'melee damage', cmb: 'CMB', cmd: 'CMD', ac: 'AC',
};
const bonusLabel = (type: string | undefined) => type ? `${type.replaceAll('-', ' ')} ` : '';
/** `-4 attacks, +3 dodge AC`: effects with the same stat and bonus type combine. */
function statText(stats: { stat: Stat['stat']; value: number; bonusType?: string; maneuvers?: readonly string[] }[]) {
  const merged = new Map<string, { label: string; value: number }>();
  for (const { stat, value, bonusType, maneuvers } of stats) {
    if (!value) continue;
    const label = `${bonusLabel(bonusType)}${maneuvers ? `${maneuvers.map((id) => id.replaceAll('-', ' ')).join(' or ')} ` : ''}${statLabels[stat]}`;
    const entry = merged.get(label);
    if (entry) entry.value += value; else merged.set(label, { label, value });
  }
  return [...merged.values()].map(({ label, value }) => `${signed(value)} ${label}`);
}

/** The line a tile shows: effects, damage, extra attacks, values, then notes. */
export function optionText(option: CombatOption, ctx: OptionContext, grip: Grip, light: boolean): string {
  const step = optionStep(option, ctx);
  const stats = option.effects.flatMap((stat) => {
    const value = effectValue(stat, ctx, step);
    if (value === undefined) return [];
    return [{ stat: stat.stat, value: typeof value === 'number' ? value : number(value, ctx), bonusType: stat.bonusType, maneuvers: stat.maneuvers }];
  });
  const parts = statText(stats);
  for (const entry of option.damage ?? []) {
    const multiplier = damageMultiplier(entry, option, ctx, grip, light);
    const value = Math.floor((entry.perStep ? (entry.value as number) * step : number(entry.value, ctx)) * multiplier);
    if (!value) continue;
    const all = entry.attacks.length === 3 || entry.attacks.includes('melee');
    parts.push(`${signed(value)} ${all ? '' : 'ranged '}damage${multiplier > 1 && grip === 'two-handed' && !light ? ' two-handed' : ''}`);
  }
  if (option.extraAttacks) parts.push(option.extraAttacks.count === 1 ? 'one extra shot' : `${option.extraAttacks.count} extra attacks`);
  if (option.noAttacks) parts.push('no attacks');
  for (const value of option.values ?? []) if (value.amount !== undefined) parts.push(`${value.label} ${number(value.amount, ctx)}`);
  // Feat and feature effects gated on the option, such as Crane Style on fighting defensively.
  const gated = ctx.owned.flatMap(({ effect, source }) => {
    const when = 'when' in effect ? gates(effect.when) : [];
    if (effect.kind !== 'stat-modifier' || !when.includes(option.id)) return [];
    if (!when.every((id) => id === option.id || ctx.states.has(id) || ctx.catalog.combatOptions.some((other) => other.id === id))) return [];
    const value = typeof effect.value === 'number' ? effect.value : number(effect.value, ctx);
    const [text] = statText([{ stat: effect.stat as Stat['stat'], value, bonusType: effect.bonusType, maneuvers: effect.maneuvers }]);
    return text ? [`${source}: ${text}`] : [];
  });
  return [parts.join(', '), ...(option.notes ?? []), ...optionNotes(ctx, option.id), gated.join(', ')].filter(Boolean).join(' · ');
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
