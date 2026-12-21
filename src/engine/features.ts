import { abilityAbbr, chooseAbility } from './ability-substitution';
import { traitGrant } from './character-traits';
import { domainPowerLevels, subdomainRageId, subdomainRagePowerPrefix } from './domains';
import { abilityNames, gateIds, maneuverNames, weaponGroupNames, type AbilityId, type ManeuverId, type Amount, type BonusType, type Catalog, type CombatFlag, type Effect, type Feature, modifiesFeature, type FeatureValue, type Race, type Skill, type StateDuration, type SubstituteTarget, type ShamanSpiritTier } from '../catalog/types';
import type { Inventory, TableSession } from './character';
import {
  buildWeaponView, equippedGear, evaluateLoad, inventoryEffects, itemName, loadCheckPenalty, loadMaxDex, wieldsTwoWeapons,
  type TransferredEnhancement, type TwoWeapon, type WeaponEffect, type WeaponLine, type WeaponSubstitute,
} from './equipment';
import type { Wielder } from './customization';
import { stack, vsText, type TypedValue } from './modifiers';
import { fitsSpell, type SpellModifier } from './spell-modifiers';
import { mergeClassFeatures } from './multiclass';
import { evaluateScale } from './scale';
import type { OptionContext } from './combat';
import { enhancedInventory } from './magus';
import { gritPool } from './gunslinger';
import { kiAbilities, kiCounter, kiLevels, kiPool, ninjaKiFeature } from './ki';

const abilityIds = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
type Modifiers = Record<AbilityId, number | null>;
type Scores = Record<AbilityId, { score: number | null; modifier: number | null }>;

/** Speed in medium or heavy armor or under a medium or heavy load: 30 → 20, 40 → 30, 50 → 35. */
export const slowedSpeed = (base: number) => Math.ceil(base * 2 / 3 / 5) * 5;

export type { TwoWeapon, WeaponLine };
export { vsText };
export interface SourcedEffect {
  effect: Effect;
  /** Display name of the option, feat or race that supplied the effect. */
  source: string;
  /** Class whose level gates the effect; the character level applies when absent. */
  classId?: string;
  /** Level in `classId` at which the option was picked. */
  pickLevel?: number;
  /** A condition, buff or custom modifier toggled at the table. */
  session?: true;
  /** The effect comes from a feat. */
  feat?: true;
}

/** One contribution to a skill or save, with the stacking outcome. */
export interface ModifierPart {
  source: string;
  value: number;
  bonusType: BonusType;
  /** Came from a condition, buff or custom modifier. */
  session?: true;
  /** Same-type bonus that does not stack, so it is not counted. */
  ignored?: true;
}

export interface ActiveFeature { feature: Feature; level: number }
export interface FeatureView {
  id: string;
  name: string;
  group: string;
  type?: 'Ex' | 'Su' | 'Sp';
  uses?: string;
  /** Daily amount including feat and item adjustments; undefined when at will or unresolved. */
  usesMax?: number;
  usesPer?: NonNullable<Feature['uses']>['per'];
  unavailable?: string;
  dc?: number | null;
  /** Feat and item adjustments already included in uses, DC and values, such as `Extra Channel +2/day`. */
  adjustments: string[];
  values: { label: string; text: string }[];
  summary: string;
  state?: { id: string; name: string; active: boolean; story?: true };
}
export interface StateView {
  id: string; name: string; active: boolean; parent?: string; choose?: number; stanceLimit?: number; story?: true;
  /** Rounds the state lasts when it starts; absent for hours and for states without a duration. */
  rounds?: number;
  /** True for an hours duration. */
  hours?: true;
  /** Reserve units one start or extension spends (1 for minutes, 60 for hours), for features with uses per minutes. */
  spend?: number;
}
export interface Conditional {
  target: string; value: number; vs: string; sources: string[]; bonusType?: BonusType;
  /** The bonus counts for these maneuvers only. */
  maneuvers?: ManeuverId[];
  /** The condition on a maneuver bonus, such as `while standing on the ground`; the maneuvers themselves are in `vs`. */
  extra?: string;
}
export interface ConditionalGroup { target: string; vs: string; items: TraceModifier[]; maneuvers?: ManeuverId[]; extra?: string }

/** "to bull rush or trip" for CMB, "against bull rush or trip" for CMD, then the extra condition. */
export function maneuverText(stat: 'cmb' | 'cmd', maneuvers: readonly ManeuverId[], vs?: string): string {
  const names = Object.keys(maneuverNames).filter((id): id is ManeuverId => maneuvers.includes(id as ManeuverId)).map((id) => maneuverNames[id]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0] ?? '';
  return `${stat === 'cmb' ? 'to' : 'against'} ${list}${vs ? ` ${vs}` : ''}`;
}

export const targetLabels: Record<string, string> = {
  saves: 'Saves', ac: 'AC', fort: 'Fortitude', ref: 'Reflex', will: 'Will', attack: 'Attack', melee: 'Melee attack',
  ranged: 'Ranged attack', damage: 'Damage', 'melee-damage': 'Melee damage', cmb: 'CMB', cmd: 'CMD', speed: 'Speed', initiative: 'Initiative', hp: 'HP',
  'check:str': 'Strength checks', 'check:dex': 'Dexterity checks', 'check:con': 'Constitution checks',
  'check:int': 'Intelligence checks', 'check:wis': 'Wisdom checks', 'check:cha': 'Charisma checks',
};

/** One line of a panel: `Attack +4 circumstance to confirm critical hits · Critical Focus`. */
export const panelLine = (entry: Conditional, label: string | undefined = targetLabels[entry.target] ?? entry.target) =>
  `${label ? `${label} ` : ''}${conditionalAmount(entry)}${entry.vs === 'always' ? '' : ` ${vsText(entry.vs)}`} · ${entry.sources.join(', ')}`;

/** The situational lines of some targets: no `always` group, and with `skipWeaponBound` no bonus a weapon line already counts. */
export function situationalLines(groups: readonly ConditionalGroup[], targets: readonly string[], { skipWeaponBound = false, always = false } = {}): Conditional[] {
  return groups.flatMap(({ target, vs, items, maneuvers, extra }) => {
    if ((vs === 'always' && !always) || !targets.includes(target)) return [];
    const left = skipWeaponBound
      ? items.filter(({ effect }) => !(effect?.kind === 'stat-modifier' && (effect.weapon || effect.weaponGroup))) : items;
    const value = stack(left);
    if (!left.length || value === 0) return [];
    const bonusType = left[0]!.bonusType;
    const sameType = bonusType && bonusType !== 'untyped' && left.every((item) => item.bonusType === bonusType);
    return [{
      target, vs, value, sources: unique(left.map(({ source }) => source)), ...(sameType ? { bonusType } : {}),
      ...(maneuvers ? { maneuvers } : {}), ...(extra !== undefined ? { extra } : {}),
    }];
  });
}
export interface DefenseView { kind: string; label: string; sources: string[] }

const featEffectSets = new WeakMap<Catalog, Set<Effect>>();
/** The effects that belong to catalog feats. */
function featEffectsOf(catalog: Catalog) {
  let set = featEffectSets.get(catalog);
  if (!set) featEffectSets.set(catalog, set = new Set(catalog.feats.flatMap(({ effects }) => effects)));
  return set;
}

const rowLevels = new WeakMap<Catalog, Map<string, number>>();
function featureRow(catalog: Catalog, classId: string, featureId: string) {
  let cache = rowLevels.get(catalog);
  if (!cache) {
    cache = new Map();
    for (const entry of catalog.classes) {
      for (const row of entry.progression?.levels ?? []) {
        for (const id of row.featureIds ?? []) if (!cache.has(`${entry.id}:${id}`)) cache.set(`${entry.id}:${id}`, row.level);
      }
    }
    rowLevels.set(catalog, cache);
  }
  return cache.get(`${classId}:${featureId}`);
}

interface ActivationInput {
  raceId: string;
  classLevels: ReadonlyMap<string, number>;
  totalLevel: number;
  selected: ReadonlySet<string>;
  oracleCurseLevel?: number;
  feats: ReadonlySet<string>;
  /** Race feature ids replaced by alternate racial traits. */
  replaced: ReadonlySet<string>;
  /** The Shaman's wandering spirit for today, an option id. */
  wanderingSpirit?: string;
}

/** The Shaman level at which a spirit's feature applies, for the main spirit and for today's wandering spirit. */
export const shamanSpiritLevels: Record<ShamanSpiritTier, { main: number; wandering: number }> = {
  ability: { main: 1, wandering: 4 },
  greater: { main: 8, wandering: 12 },
  true: { main: 16, wandering: 20 },
  manifestation: { main: 20, wandering: Infinity },
  animal: { main: 1, wandering: Infinity },
};

/** Features whose source is present and whose level basis reaches `minLevel`. */
export function activeFeatures(catalog: Catalog, input: ActivationInput): ActiveFeature[] {
  const domainLevels = domainPowerLevels(catalog, input.selected, input.classLevels);
  const replacementPowers = new Set(catalog.subdomains.flatMap(({ powerIds }) => powerIds));
  const borrowed = new Map<string, number>();
  for (const option of catalog.choiceOptions) {
    if (!option.featuresOf || !input.selected.has(option.id)) continue;
    const grant = catalog.choiceGrants.find(({ id }) => id === option.grantId);
    const owner = grant?.owner;
    if (owner?.kind === 'class') {
      const level = input.classLevels.get(owner.id) ?? 0;
      borrowed.set(option.featuresOf, (borrowed.get(option.featuresOf) ?? 0) + level);
      continue;
    }
    if (owner?.kind !== 'race' || !grant) continue;
    // A race-owned borrow lends the character level while its grant's requirement holds and the target isn't picked directly.
    if (input.selected.has(option.featuresOf)) continue;
    if (grant.requiresOption && !grant.requiresOption.some((id) => input.selected.has(id))) continue;
    borrowed.set(option.featuresOf, (borrowed.get(option.featuresOf) ?? 0) + input.totalLevel);
  }
  // ARG affinities: a race trait raises the level of its element's domain powers by its value.
  const domainBonus = new Map<string, number>();
  for (const feature of catalog.features) {
    if (feature.source.kind !== 'race' || feature.source.raceId !== input.raceId || input.replaced.has(feature.id)) continue;
    for (const effect of feature.effects) {
      if (effect.kind !== 'domain-caster-level') continue;
      for (const option of effect.options) domainBonus.set(option, (domainBonus.get(option) ?? 0) + effect.value);
    }
  }
  const result: ActiveFeature[] = [];
  for (const feature of catalog.features) {
    const { source } = feature;
    let level: number | undefined;
    if (feature.shamanSpirit) {
      const shaman = input.classLevels.get('shaman') ?? 0;
      const spirit = source.kind === 'option' ? source.optionIds[0] : undefined;
      const thresholds = shamanSpiritLevels[feature.shamanSpirit];
      if (spirit && ((input.selected.has(spirit) && shaman >= thresholds.main)
        || (input.wanderingSpirit === spirit && shaman >= thresholds.wandering))) result.push({ feature, level: shaman });
      continue;
    }
    if (source.kind === 'class') {
      const classLevel = input.classLevels.get(source.classId);
      if (classLevel === undefined) continue;
      const unlock = 'featureId' in source ? featureRow(catalog, source.classId, source.featureId) : source.level;
      if (unlock === undefined || classLevel < unlock) continue;
      level = classLevel;
    } else if (source.kind === 'race') {
      if (source.raceId === input.raceId && !input.replaced.has(feature.id)
        && !(feature.trait && input.replaced.has(feature.trait))) level = input.totalLevel;
    } else if (source.kind === 'feat') {
      if (input.feats.has(source.featId)) level = input.totalLevel;
    } else if (source.kind === 'homebrew') {
      level = input.totalLevel;
    } else if (!replacementPowers.has(feature.id)) {
      const direct = source.optionIds.some((id) => input.selected.has(id));
      const extra = source.optionIds.reduce((sum, id) => sum + (borrowed.get(id) ?? 0), 0);
      if (direct || extra > 0) {
        const own = !direct ? 0 : source.levelOf.length
          ? Math.max(...source.levelOf.map((id) => input.classLevels.get(id) ?? 0)) : input.totalLevel;
        level = feature.id.startsWith('oracle-curse-') ? input.oracleCurseLevel ?? own : own + extra;
      }
    }
    const inherited = domainLevels.get(feature.id);
    if (inherited !== undefined) level = Math.max(level ?? 0, inherited);
    if (level !== undefined && level >= (feature.minLevel ?? 1)) {
      // The bonus raises a power's caster level without unlocking it early.
      const bonus = source.kind === 'option' ? Math.max(0, ...source.optionIds.filter((id) => input.selected.has(id)).map((id) => domainBonus.get(id) ?? 0)) : 0;
      result.push({ feature, level: level + bonus });
    }
  }
  return result;
}

export function grantedFeatIds(active: readonly ActiveFeature[]) {
  return active.flatMap(({ feature }) => feature.effects.flatMap((effect) => effect.kind === 'grant-feat' ? [effect.id] : []));
}

export interface SheetInput {
  catalog: Catalog;
  race?: Race;
  classLevels: ReadonlyMap<string, number>;
  totalLevel: number;
  selected: ReadonlySet<string>;
  oracleCurseLevel?: number;
  deityFavoredWeapon?: string;
  nonproficiencyReductions?: ReadonlyMap<string, number>;
  feats: ReadonlySet<string>;
  /** Race feature ids replaced by alternate racial traits. */
  replaced: ReadonlySet<string>;
  /** The Shaman's wandering spirit for today, an option id. */
  wanderingSpirit?: string;
  /** Feats taken through a slot; their effects arrive in `sourcedEffects`. Feats granted by features are added here. */
  purchasedFeats: ReadonlySet<string>;
  scores: Scores;
  activeStates: readonly string[];
  options?: TableSession['options'];
  /** Enhancement a Defending or Guardian power moved off a weapon, by inventory entry key. */
  transferred?: ReadonlyMap<string, TransferredEnhancement>;
  /** Ids of the options that are on and whose `when` holds; they count as gates. */
  activeOptionIds: ReadonlySet<string>;
  optionContext: OptionContext;
  magusEnhancement?: NonNullable<TableSession['magus']>['enhancement'];
  tableGrit?: TableSession['grit'];
  extraGrit?: number;
  spentKi?: number;
  mounted?: boolean;
  /** Ability damage lowers the modifier by 1 per 2 points; drain lowers the score. */
  abilityDamage?: TableSession['abilityDamage'];
  abilityDrain?: TableSession['abilityDrain'];
  sourcedEffects: readonly SourcedEffect[];
  base: { bab: number; fort: number; ref: number; will: number };
  hasClass: boolean;
  /** Hit Die result of every level in order, or null when unresolved. */
  hitDice: number[];
  favoredHp: number;
  ranks: Readonly<Record<string, number>>;
  classSkills: ReadonlySet<string>;
  /** BAB a class contributes on its own at its current level. */
  classBab: (classId: string) => number;
  /** Gold and gear; without an inventory the equipment states are on and no armor or load applies. */
  equipment?: {
    inventory?: Inventory; proficiencies: ReadonlySet<string>; iterativeAttacks: number[];
    /** Class, race and alignment for the wielder variants of specific weapons and armor. */
    wielder?: Wielder;
    /** The Combat view: carried weapons, option damage, blocked reasons, ammunition and the two-weapon card. */
    combat?: { includeCarried: boolean; freeAmmo: boolean; spentUses?: Record<string, number> };
  };
}

interface Entry { effect: Effect; source: string; level: number; pickLevel?: number; session?: true; item?: true; feat?: true }
export const acCmdTypes = new Set<BonusType>(['circumstance', 'deflection', 'dodge', 'insight', 'luck', 'morale', 'profane', 'sacred']);
const signed = (value: number) => value >= 0 ? `+${value}` : String(value);
/** The highest enhancement a worn item gives unarmed strikes and natural attacks; the first one wins a tie. */
function strikeEnhancement(entries: readonly Entry[]): { value: number; source: string; perRound?: true } | undefined {
  let best: { value: number; source: string; perRound?: true } | undefined;
  for (const { effect, source } of entries) {
    if (effect.kind === 'strike-enhancement' && (!best || effect.value > best.value)) {
      best = { value: effect.value, source, ...(effect.perRound ? { perRound: true as const } : {}) };
    }
  }
  return best;
}
export const conditionalAmount = ({ value, bonusType }: Conditional) =>
  `${signed(value)}${bonusType ? ` ${bonusType.replaceAll('-', ' ')}` : ''}`;
const modifierOf = (score: number | null) => score === null ? null : Math.floor((score - 10) / 2);

function pickRow<T>(table: readonly [number, T][], level: number) {
  let best: [number, T] | undefined;
  for (const row of table) if (row[0] <= level && (!best || row[0] > best[0])) best = row;
  return best?.[1];
}

export function matchesSkill(target: string, skill: string) {
  return target === skill || target === 'all'
    || ((target === 'knowledge' || target === 'craft' || target === 'perform' || target === 'profession') && skill.startsWith(`${target}-`));
}

function unique(values: string[]) {
  return [...new Set(values)];
}

/** The amount plus a flat adjustment, for a scaling amount through its base. */
function addAmount(amount: Amount, extra: number): Amount {
  return typeof amount === 'number' ? amount + extra : { ...amount, base: (amount.base ?? 0) + extra };
}

function renderValue(value: FeatureValue, level: number, modifiers: Modifiers, size: 'small' | 'medium', totalLevel: number) {
  const suffix = value.text && (value.amount !== undefined || value.dice) ? ` ${value.text}` : '';
  if (value.table || value.bySize) {
    const text = pickRow(value.table ?? value.bySize![size], level);
    return text === undefined ? undefined : { label: value.label, text };
  }
  if (value.dice) {
    const count = evaluateScale(value.dice.count, { level, totalLevel, modifiers });
    const bonus = value.dice.bonus === undefined ? 0 : evaluateScale(value.dice.bonus, { level, totalLevel, modifiers });
    if (count === null || bonus === null) return { label: value.label, text: '—' };
    if (count === 0) return undefined;
    return { label: value.label, text: `${count}d${value.dice.sides}${bonus ? signed(bonus) : ''}${suffix}` };
  }
  if (value.amount !== undefined) {
    const amount = evaluateScale(value.amount, { level, totalLevel, modifiers });
    if (amount === null) return { label: value.label, text: '—' };
    const text = value.format === 'bonus' ? signed(amount) : value.format === 'feet' ? `${amount} ft` : String(amount);
    return { label: value.label, text: text + suffix };
  }
  return value.text === undefined ? undefined : { label: value.label, text: value.text };
}

const usesUnit: Record<NonNullable<Feature['uses']>['per'], string> = {
  day: '/day', rounds: ' rounds/day', minutes: ' minutes/day', feet: ' ft/day', points: ' points',
};

function renderUses(feature: Feature, level: number, modifiers: Modifiers, totalLevel: number, extra = 0, classLevels?: ReadonlyMap<string, number>): { text: string; max?: number } | undefined {
  const { uses } = feature;
  if (!uses) return undefined;
  if (uses.atWillFrom !== undefined && level >= uses.atWillFrom) return { text: 'At will' };
  const base = evaluateScale(uses.amount, { level, totalLevel, modifiers, classLevels });
  if (base === null) return { text: '—' };
  const amount = base + extra;
  switch (uses.per) {
    case 'day': return { text: `${amount}/day`, max: amount };
    case 'rounds': return { text: `${amount} rounds/day`, max: amount };
    case 'minutes': return { text: `${amount} minutes/day`, max: amount };
    case 'feet': return { text: `${amount} ft/day`, max: amount };
    default: return { text: `${amount} points`, max: amount };
  }
}

/** A modifier with where it came from, kept for the explanations. */
export interface TraceModifier extends TypedValue { source: string; session?: true; effect?: Effect; item?: true; note?: string }

/** What the sheet used to reach its numbers. `explain.ts` reads it; nothing else does. */
export type SheetTrace = ReturnType<typeof evaluateSheet>['trace'];

/** Lists modifiers with the ones that stacking ignores marked. Mirrors `stack`. */
export function partsOf(items: readonly (TypedValue & { source: string; session?: true })[]): ModifierPart[] {
  const best = new Map<BonusType, number>();
  const stacking = new Set<BonusType>(['untyped', 'dodge']);
  for (const { value, bonusType = 'untyped' } of items) {
    if (value >= 0 && !stacking.has(bonusType)) best.set(bonusType, Math.max(best.get(bonusType) ?? 0, value));
  }
  const taken = new Set<BonusType>();
  return items.map(({ value, bonusType = 'untyped', source, session }) => {
    const part: ModifierPart = { source, value, bonusType, ...(session ? { session } : {}) };
    if (value >= 0 && !stacking.has(bonusType)) {
      if (value === best.get(bonusType) && !taken.has(bonusType)) taken.add(bonusType);
      else part.ignored = true;
    }
    return part;
  });
}

function defenseText(kind: string, label: string, value: number | undefined) {
  if (kind === 'dr') return `DR ${value}/${label}`;
  if (kind === 'resist') return `Resist ${label} ${value}`;
  if (kind === 'immunity') return `Immune: ${label}`;
  if (kind === 'sr') return `SR ${value}`;
  if (value === undefined) return label;
  const [, head, tail = ''] = /^(.*?)( \(.*\))?$/.exec(label) ?? [];
  return `${head} ${value} ${kind === 'movement' ? 'ft.' : 'ft'}${tail}`;
}

export function evaluateSheet(input: SheetInput) {
  const { catalog, race, classLevels, totalLevel } = input;
  const size = race?.size ?? 'medium';
  const small = size === 'small';
  const active = activeFeatures(catalog, {
    raceId: race?.id ?? '', classLevels, totalLevel, selected: input.selected, feats: input.feats, replaced: input.replaced,
    oracleCurseLevel: input.oracleCurseLevel, wanderingSpirit: input.wanderingSpirit,
  });
  const baseModifiers = Object.fromEntries(abilityIds.map((id) => [id, input.scores[id].modifier])) as Modifiers;
  // ARG affinities: a held casting-score effect raises one class's casting ability for that class's own features.
  const activeIds = new Set(active.map(({ feature }) => feature.id));
  const castingBoost = new Map<string, number>();
  for (const { feature } of active) {
    for (const effect of feature.effects) {
      if (effect.kind !== 'casting-score' || !effect.requires.some((id) => input.selected.has(id) || activeIds.has(id))) continue;
      castingBoost.set(effect.classId, (castingBoost.get(effect.classId) ?? 0) + effect.value);
    }
  }
  const featureModifiers = (feature: Feature): Modifiers => {
    const { source } = feature;
    const classId = source.kind === 'class' ? source.classId : source.kind === 'option' ? source.levelOf.find((id) => castingBoost.has(id)) : undefined;
    const boost = classId ? castingBoost.get(classId) : undefined;
    const ability = classId ? catalog.classes.find(({ id }) => id === classId)?.progression?.casting?.ability : undefined;
    const score = ability ? input.scores[ability].score : null;
    return boost && ability && score !== null ? { ...baseModifiers, [ability]: modifierOf(score + boost) } : baseModifiers;
  };
  const stanceLimit = input.feats.has('combat-style-master') ? 2 : 1;
  const ownedStances = new Set(active.flatMap(({ feature }) => feature.state?.stance ? [feature.state.id] : []));
  const activeStances = new Set([...new Set(input.activeStates.filter((id) => ownedStances.has(id)))].slice(-stanceLimit));
  const states: StateView[] = [];
  const stateChoices: StateView[] = [];
  const timedStates: { view: StateView; feature: Feature; duration: StateDuration; level: number }[] = [];
  for (const { feature, level } of active) {
    const state = feature.state;
    if (!state) continue;
    const on = state.stance ? activeStances.has(state.id) : input.activeStates.includes(state.id);
    const parent: StateView = { id: state.id, name: state.name, active: on, ...(state.stance ? { stanceLimit } : {}), ...(state.story ? { story: true as const } : {}) };
    if (state.duration) timedStates.push({ view: parent, feature, duration: state.duration, level });
    states.push(parent);
    if (!state.choices) continue;
    const choose = evaluateScale(state.choose ?? 1, { level, totalLevel, modifiers: baseModifiers }) ?? 1;
    parent.choose = Math.max(0, choose);
    const ids = new Set(state.choices.map(({ id }) => id));
    const effective = on ? [...new Set(input.activeStates.filter((id) => ids.has(id)))].slice(0, parent.choose) : [];
    for (const choice of state.choices) {
      const view: StateView = { ...choice, active: effective.includes(choice.id), parent: state.id };
      stateChoices.push(view);
      if (on) states.push(view);
    }
  }
  const stateNames = new Map([...states, ...stateChoices].map(({ id, name }) => [id, name]));
  const activeStates = new Set(states.flatMap(({ id, active }) => active ? [id] : []));

  const levelOf = (classId?: string) => classId === undefined ? totalLevel : classLevels.get(classId) ?? totalLevel;
  const usesGrit = classLevels.has('gunslinger') || input.feats.has('amateur-gunslinger');
  const suspendedGritEffects = usesGrit ? undefined : new Set<Effect>(catalog.feats.flatMap((feat) => feat.grit ? feat.effects : []));
  // Feats granted by features, other feats and items; a purchased feat arrives through `sourcedEffects`.
  const grantedFeats = catalog.feats.filter(({ id }) => input.feats.has(id) && !input.purchasedFeats.has(id));
  const raw: Entry[] = [
    ...grantedFeats.flatMap((feat) => feat.effects.map((effect) => ({ effect, source: feat.name, level: totalLevel, feat: true as const }))),
    ...active.flatMap(({ feature, level }) => feature.effects.map((effect) => ({ effect, source: feature.name, level }))),
    ...input.sourcedEffects.map(({ effect, source, classId, pickLevel, session, feat }) => ({ effect, source, level: levelOf(classId), pickLevel, session, feat })),
  ].filter(({ effect }) => !suspendedGritEffects?.has(effect));
  const gatesFor = (states: ReadonlySet<string>) => (entry: Entry) => {
    const effect = entry.effect as { when?: string | string[]; unless?: string; minLevel?: number; maxLevel?: number };
    return !(effect.minLevel !== undefined && entry.level < effect.minLevel)
      && !(effect.maxLevel !== undefined && entry.level > effect.maxLevel)
      && gateIds(effect.when).every((id) => states.has(id))
      && !gateIds(effect.unless).some((id) => states.has(id));
  };
  const equipment = input.equipment;
  const inventory = equipment?.inventory;
  const itemEffects: Entry[] = inventoryEffects(inventory, catalog, equipment?.wielder).map(({ effect, source }) => ({ effect, source, level: totalLevel, item: true as const }));
  // Ability bonuses never depend on equipment, so they settle the scores the load needs.
  const abilityEntries = [...raw.filter(gatesFor(activeStates)), ...itemEffects.filter(({ effect }) => effect.kind === 'ability-bonus')];

  const abilityBonuses = new Map<AbilityId, TraceModifier[]>();
  const abilityEffects = Object.fromEntries(abilityIds.map((id) => [id, [] as { source: string; value: number }[]])) as
    Record<AbilityId, { source: string; value: number }[]>;
  // Every bonus on top of the built score, permanent items and features included, for the dashboard's score line.
  const abilitySources = Object.fromEntries(abilityIds.map((id) => [id, [] as { source: string; value: number }[]])) as
    Record<AbilityId, { source: string; value: number }[]>;
  for (const { effect, level, pickLevel, session, source, item } of abilityEntries) {
    if (effect.kind !== 'ability-bonus') continue;
    const value = evaluateScale(effect.value, { level, pickLevel, modifiers: baseModifiers });
    // Table effects and state-gated bonuses (Rage) are named on the sheet; permanent bonuses are part of the built score.
    if (value && (session || effect.when !== undefined)) abilityEffects[effect.ability].push({ source, value });
    if (value) abilitySources[effect.ability].push({ source, value });
    if (value) abilityBonuses.set(effect.ability, [...abilityBonuses.get(effect.ability) ?? [],
      { value, bonusType: effect.bonusType, source, effect, ...(session ? { session } : {}), ...(item ? { item } : {}) }]);
  }
  const current = {} as Scores;
  for (const id of abilityIds) {
    const score = input.scores[id].score === null ? null
      : input.scores[id].score! + stack(abilityBonuses.get(id) ?? []) - (input.abilityDrain?.[id] ?? 0);
    const modifier = modifierOf(score);
    current[id] = { score, modifier: modifier === null ? null : modifier - Math.floor((input.abilityDamage?.[id] ?? 0) / 2) };
  }
  const modifiers = Object.fromEntries(abilityIds.map((id) => [id, current[id].modifier])) as Modifiers;
  // Durations read the finished sheet, so Guarded Stance counts the Constitution that rage raises.
  for (const { view, feature, duration, level } of timedStates) {
    const length = (amount: Amount) => Math.max(1, evaluateScale(amount, { level, totalLevel, modifiers, classLevels }) ?? 1);
    if ('hours' in duration) view.hours = true;
    else view.rounds = 'rounds' in duration ? length(duration.rounds) : 10 * length(duration.minutes);
    if (feature.uses?.per === 'minutes') view.spend = 'hours' in duration ? 60 : length((duration as { minutes: Amount }).minutes);
  }

  const gear = equippedGear(inventory, catalog, equipment?.wielder);
  const gunslingerLevel = classLevels.get('gunslinger') ?? 0;
  const grit = gritPool(gunslingerLevel > 0, input.feats.has('amateur-gunslinger'), current.wis.modifier, input.extraGrit ?? 0, input.tableGrit);
  const hasGrit = (grit?.points ?? 0) > 0;
  const evasive = hasGrit && gunslingerLevel >= 15;
  const magusLevel = classLevels.get('magus') ?? 0;
  const armorThreshold = gear.armor?.category === 'heavy' ? 13 : gear.armor?.category === 'medium' ? 7 : 1;
  const magusSpellFailure = magusLevel
    ? (magusLevel < armorThreshold ? gear.armor?.spellFailure ?? 0 : 0) + (gear.shield?.spellFailure ?? 0)
    : undefined;
  const load = evaluateLoad(inventory, catalog, current.str.score, size);
  const equipmentStates = [
    ...(!gear.armor && !gear.shield && load.category === 'light' ? ['equipment-unarmored'] : []),
    ...(gear.armor?.category !== 'heavy' && (load.category === 'light' || load.category === 'medium') ? ['equipment-not-heavy'] : []),
    ...(gear.armor || gear.shield ? ['equipment-armored'] : []),
    ...(gear.shield?.shieldType ? [`equipment-shield-${gear.shield.shieldType}`] : []),
    ...(wieldsTwoWeapons(inventory, catalog) ? ['equipment-two-weapons'] : []),
  ];
  const itemEntries = itemEffects.filter(({ effect }) => effect.kind !== 'ability-bonus');
  const optionStates = [...input.activeOptionIds, ...(input.mounted ? ['mounted'] : [])];
  const entries = [...raw, ...itemEntries].filter(gatesFor(new Set([...activeStates, ...equipmentStates, ...optionStates])));
  if (gunslingerLevel >= 2 && (!gear.armor || gear.armor.category === 'light')) entries.push({
    effect: { kind: 'stat-modifier', stat: 'ac', value: Math.floor((gunslingerLevel + 2) / 4), bonusType: 'dodge' },
    source: 'Nimble', level: gunslingerLevel,
  });
  if (hasGrit && gunslingerLevel >= 3) entries.push({
    effect: { kind: 'stat-modifier', stat: 'initiative', value: 2 }, source: 'Gunslinger Initiative', level: gunslingerLevel,
  });
  if (evasive) entries.push({ effect: { kind: 'flag', flag: 'uncanny-dodge' }, source: 'Evasive', level: gunslingerLevel });
  if (input.feats.has('no-name') && grit && input.tableGrit?.noNameRounds) entries.push({
    effect: { kind: 'skill-modifier', skill: 'disguise', value: 10 }, source: 'No Name', level: gunslingerLevel, session: true,
  });

  type Modifier = TraceModifier;
  const byStat = new Map<string, Modifier[]>();
  const bySkill = new Map<string, Modifier[]>();
  const conditionalGroups = new Map<string, ConditionalGroup>();
  // A maneuver bonus keeps its own group: a homebrew bonus worded "to trip" is a general line.
  const addConditional = (target: string, vs: string, item: Modifier, maneuvers?: { list: ManeuverId[]; extra?: string }) => {
    const key = `${target}\u0000${vs}${maneuvers ? `\u0000${maneuvers.list.join(',')}` : ''}`;
    const group = conditionalGroups.get(key) ?? { target, vs, items: [], ...(maneuvers ? { maneuvers: maneuvers.list, ...(maneuvers.extra !== undefined ? { extra: maneuvers.extra } : {}) } : {}) };
    group.items.push(item);
    conditionalGroups.set(key, group);
  };
  const maneuverItems: { stat: 'cmb' | 'cmd'; maneuvers: ManeuverId[]; vs?: string; item: Modifier }[] = [];
  const weaponEffects: WeaponEffect[] = [];
  for (const { effect, level, pickLevel, source, session, item: fromItem } of entries) {
    if (effect.kind === 'class-skill' && effect.ifClassSkill) {
      for (const skill of catalog.skills) {
        if (!matchesSkill(effect.skill, skill.id)) continue;
        if (!input.classSkills.has(skill.id)) continue;
        bySkill.set(skill.id, [...bySkill.get(skill.id) ?? [], {
          value: effect.ifClassSkill.value, bonusType: effect.ifClassSkill.bonusType, source, effect,
          ...(session ? { session } : {}), ...(fromItem ? { item: fromItem } : {}),
        }]);
      }
      continue;
    }
    if (effect.kind === 'ability-check') {
      const amount = evaluateScale(effect.value, { level, pickLevel, modifiers, classLevels });
      if (amount) addConditional(`check:${effect.ability}`, effect.vs ?? 'always', { value: amount, bonusType: effect.bonusType, source, effect, ...(session ? { session } : {}), ...(fromItem ? { item: fromItem } : {}) });
      continue;
    }
    if (effect.kind !== 'stat-modifier' && effect.kind !== 'skill-modifier') continue;
    const trained = effect.kind === 'skill-modifier' && effect.atTenRanks !== undefined
      && Object.hasOwn(input.ranks, effect.skill) && input.ranks[effect.skill]! >= 10;
    const value = evaluateScale(trained ? (effect as { atTenRanks: number }).atTenRanks : effect.value, { level, pickLevel, modifiers, classLevels });
    if (!value) continue;
    const item: Modifier = { value, bonusType: effect.bonusType, source, effect, ...(session ? { session } : {}), ...(fromItem ? { item: fromItem } : {}) };
    if (effect.kind === 'stat-modifier' && effect.maneuvers && (effect.stat === 'cmb' || effect.stat === 'cmd')) {
      maneuverItems.push({ stat: effect.stat, maneuvers: effect.maneuvers, ...(effect.vs !== undefined ? { vs: effect.vs } : {}), item });
      addConditional(effect.stat, maneuverText(effect.stat, effect.maneuvers, effect.vs), item, { list: effect.maneuvers, extra: effect.vs });
      continue;
    }
    if (effect.kind === 'stat-modifier' && (effect.weapon || effect.weaponGroup)) {
      // Weapon-bound bonuses never join the general totals; weapon lines apply them.
      const label = effect.weapon ? `with ${itemName(catalog, effect.weapon) ?? effect.weapon}`
        : `with ${weaponGroupNames[effect.weaponGroup!]} weapons`;
      addConditional(effect.stat, effect.vs ?? label, item);
      if (effect.stat === 'attack' || effect.stat === 'damage') {
        weaponEffects.push({ stat: effect.stat, value, bonusType: effect.bonusType, weapon: effect.weapon, group: effect.weaponGroup });
      }
      continue;
    }
    const damage = effect.kind === 'stat-modifier' && (effect.stat === 'damage' || effect.stat === 'melee-damage');
    const vs = effect.vs ?? (damage ? 'always' : undefined);
    if (effect.kind === 'stat-modifier') {
      if (vs) addConditional(effect.stat, vs, item);
      else byStat.set(effect.stat, [...byStat.get(effect.stat) ?? [], item]);
    } else if (vs) {
      for (const skill of catalog.skills) if (matchesSkill(effect.skill, skill.id)) addConditional(`skill:${skill.id}`, vs, item);
    } else {
      bySkill.set(effect.skill, [...bySkill.get(effect.skill) ?? [], item]);
    }
  }
  const scaledAmount = (value: Amount, { level, pickLevel }: Entry) => evaluateScale(value, { level, pickLevel, modifiers }) ?? 0;
  if (gear.armor) byStat.set('ac', [...byStat.get('ac') ?? [], { value: gear.armor.bonus, bonusType: 'armor', source: gear.armor.name, item: true }]);
  const shieldBonuses = entries.flatMap((entry) => entry.effect.kind === 'shield-bonus'
    ? [{ source: entry.source, value: scaledAmount(entry.effect.value, entry) }] : []).filter(({ value }) => value);
  const wornShield: Modifier | undefined = gear.shield && {
    value: gear.shield.bonus + shieldBonuses.reduce((sum, { value }) => sum + value, 0), bonusType: 'shield', source: gear.shield.name, item: true,
    ...(shieldBonuses.length ? { note: `includes ${shieldBonuses.map(({ source, value }) => `${source} ${signed(value)}`).join(', ')}` } : {}),
  };
  if (wornShield) byStat.set('ac', [wornShield, ...byStat.get('ac') ?? []]);
  // Shield Specialization: the shield's base bonus and its feat bonuses count for CMD, never its enhancement.
  const shieldCmd = gear.shield && entries.find(({ effect }) => effect.kind === 'shield-cmd');
  if (gear.shield && shieldCmd) {
    const total = (gear.shield.baseBonus ?? gear.shield.bonus) + shieldBonuses.reduce((sum, { value }) => sum + value, 0);
    if (total) byStat.set('cmd', [...byStat.get('cmd') ?? [], { value: total, bonusType: 'shield', source: shieldCmd.source }]);
  }
  const featEffects = featEffectsOf(catalog);
  const spellNames = (ids: string[]) => ids.map((id) => catalog.spells.find((spell) => spell.id === id)?.name.toLowerCase() ?? id);
  const spellModifiers = entries.flatMap(({ effect, level, pickLevel, source, session, feat }): SpellModifier[] => {
    if (effect.kind !== 'spell-modifier') return [];
    const value = evaluateScale(effect.value, { level, pickLevel, modifiers, classLevels });
    if (!value) return [];
    const { kind: _kind, value: _value, when: _when, minLevel: _minLevel, ...rest } = effect;
    return [{
      ...rest, value, source, ...(session ? { session } : {}), ...(rest.spells ? { spellNames: spellNames(rest.spells) } : {}),
      ...(feat || featEffects.has(effect) ? { feat: true as const } : {}),
    }];
  });
  for (const { effect } of entries) {
    if (effect.kind !== 'spell-perfection') continue;
    for (const id of effect.spells) {
      const spell = catalog.spells.find((candidate) => candidate.id === id);
      if (!spell) continue;
      const name = `Spell Perfection (${spell.name})`;
      const feats = spellModifiers.filter((modifier) => modifier.feat && modifier.vs === undefined && !modifier.defensive && !modifier.classId && fitsSpell(modifier, spell));
      for (const stat of ['dc', 'caster-level', 'spell-resistance'] as const) {
        const value = stack(feats.filter((modifier) => modifier.stat === stat));
        if (!value) continue;
        spellModifiers.push(stat === 'spell-resistance'
          ? { stat, value, source: name, vs: `with ${spell.name.toLowerCase()}` } : { stat, value, source: name, spells: [id], spellNames: spellNames([id]) });
      }
    }
  }
  const stat = (...targets: string[]) => stack(targets.flatMap((target) => byStat.get(target) ?? []));
  const flatFootedKept = entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'uncanny-dodge');
  const combatFlags = new Set<CombatFlag>(entries.flatMap(({ effect }) => effect.kind === 'combat-flag' ? [effect.flag] : []));
  // Flat-footed without uncanny dodge, or an effect that takes the Dex bonus away, costs Dex and dodge bonuses.
  const deniedDex = combatFlags.has('denied-dex') || (combatFlags.has('flat-footed') && !flatFootedKept);
  const acModifiers = byStat.get('ac') ?? [];

  const str = current.str.modifier;
  const dex = current.dex.modifier;
  const abilitySubstitutes = entries.flatMap(({ effect, source }) => effect.kind === 'ability-substitute'
    ? [{ ...effect, source, best: effect.mode === 'best' }] : []);
  const choice = (ordinary: AbilityId, target: SubstituteTarget, skill?: string) =>
    chooseAbility(ordinary, abilitySubstitutes.filter((sub) => sub.target === target
      && (skill === undefined || (sub.skill !== undefined && matchesSkill(sub.skill, skill)))), modifiers);
  const acChoice = choice('dex', 'ac');
  const cmdChoice = choice('dex', 'cmd');
  const saveChoices = { fort: choice('con', 'fort'), ref: choice('dex', 'ref'), will: choice('wis', 'will') };
  const saveAbility = ({ ability, source }: typeof acChoice) => ({ ability, ...(source !== undefined ? { source } : {}) });
  const saveAbilities = {
    fort: saveAbility(saveChoices.fort), ref: saveAbility(saveChoices.ref), will: saveAbility(saveChoices.will),
  };
  const acAbility = acChoice.modifier;
  const fortAbility = saveChoices.fort.modifier;
  const reflexAbility = saveChoices.ref.modifier;
  const willAbility = saveChoices.will.modifier;
  const cmbAbility = choice('str', 'cmb').modifier;
  const initAbility = choice('dex', 'initiative').modifier;
  const con = current.con.modifier;
  const sizeModifier = small ? 1 : 0;
  const specialSize = small ? -1 : 0;
  const bab = input.hasClass ? input.base.bab : null;
  const cmbAdjustment = Math.max(0, ...entries.flatMap(({ effect }) =>
    effect.kind === 'cmb-class-level' ? [(classLevels.get(effect.classId) ?? 0) - input.classBab(effect.classId)] : []));
  const armorBonus = stack(acModifiers.filter(({ bonusType }) => bonusType === 'armor'));
  const shieldBonus = stack(acModifiers.filter(({ bonusType }) => bonusType === 'shield'));
  // Armor adjustments change what armor does to Dexterity, checks and speed; the item's own numbers stay as they are.
  const hasFeature = (id: string | undefined) => id === undefined || active.some(({ feature }) => feature.id === id);
  const armorAdjustments = entries.flatMap((entry) => entry.effect.kind === 'armor-adjustment' && gear.armor && hasFeature(entry.effect.feature)
    && (!entry.effect.categories || entry.effect.categories.includes(gear.armor.category))
    ? [{ ...entry.effect, maxDex: entry.effect.maxDex === undefined ? 0 : scaledAmount(entry.effect.maxDex, entry),
      checkPenalty: entry.effect.checkPenalty === undefined ? 0 : scaledAmount(entry.effect.checkPenalty, entry) }] : []);
  const covers = ({ skill: id, ability }: { skill?: string; ability?: AbilityId }, skill?: Skill) =>
    (!id && !ability) || (skill !== undefined && (id === skill.id || ability === skill.ability));
  const armorMaxDex = gear.armor?.maxDex === undefined ? undefined
    : gear.armor.maxDex + armorAdjustments.filter((entry) => covers(entry)).reduce((sum, { maxDex }) => sum + maxDex, 0);
  const armorPenaltyFor = (skill?: Skill) => {
    const relevant = armorAdjustments.filter((entry) => covers(entry, skill));
    if (relevant.some(({ ignorePenalty }) => ignorePenalty)) return 0;
    const rest = (gear.armor?.checkPenalty ?? 0) + relevant.filter(({ floor }) => floor === undefined).reduce((sum, { checkPenalty }) => sum + checkPenalty, 0);
    // A floored reduction never lifts the penalty above its floor; a penalty already above it stays as it is.
    const floored = relevant.filter(({ floor }) => floor !== undefined);
    if (!floored.length) return Math.min(0, rest);
    const floor = Math.max(...floored.map(({ floor }) => floor!));
    const reduction = floored.reduce((sum, { checkPenalty }) => sum + checkPenalty, 0);
    return Math.min(0, rest >= floor ? rest : Math.min(floor, rest + reduction));
  };
  // Looked up in the entries: it also holds with a shield and no armor.
  const shieldPenaltyFor = (skill?: Skill) => entries.some(({ effect }) => effect.kind === 'armor-adjustment'
    && effect.ignorePenalty === 'all' && hasFeature(effect.feature) && covers(effect, skill)) ? 0 : gear.shield?.checkPenalty ?? 0;
  const penaltyFor = (skill?: Skill) => Math.min(armorPenaltyFor(skill) + shieldPenaltyFor(skill), loadCheckPenalty(load.category));
  const maxDexCaps = [armorMaxDex, gear.shield?.maxDex, loadMaxDex(load.category)].filter((value) => value !== undefined);
  const maxDex = maxDexCaps.length ? Math.min(...maxDexCaps) : undefined;
  const capAbility = (modifier: number | null) => modifier === null || maxDex === undefined ? modifier : Math.min(modifier, maxDex);
  const dexToAc = capAbility(acAbility);
  // Apply the cap to substituted CMD contributions while preserving the ordinary CMD calculation.
  const cmdAbility = cmdChoice.source === undefined ? cmdChoice.modifier : capAbility(cmdChoice.modifier);
  const checkPenalty = penaltyFor();
  const proficient = equipment?.proficiencies;
  const attackPenalty = proficient
    ? (gear.armor && (!proficient.has(gear.armor.proficiency) || gear.armor.needsAdept) ? armorPenaltyFor() : 0)
      + (gear.shield && !proficient.has(gear.shield.proficiency) ? gear.shield.checkPenalty : 0) + (gear.shield?.attackPenalty ?? 0)
    : 0;
  const dodge = stack(acModifiers.filter(({ bonusType }) => bonusType === 'dodge'));
  const fullAc = dexToAc === null ? null : 10 + dexToAc + sizeModifier + stat('ac');
  const ac = fullAc === null || dexToAc === null ? null : deniedDex ? fullAc - Math.max(0, dexToAc) - dodge : fullAc;
  const natural = stack(acModifiers.filter(({ bonusType }) => bonusType === 'natural' || bonusType === 'natural-enhancement'));
  const hp = con === null || !input.hasClass ? null
    : input.hitDice.reduce((sum, die) => sum + Math.max(1, die + con), 0) + input.favoredHp + stat('hp');
  const lame = input.selected.has('oracle-curse-lame');
  const cinderDance = input.selected.has('oracle-revelation-flame-cinder-dance');
  const speedOverride = entries.find(({ effect }) => effect.kind === 'base-speed');
  const startSpeed = speedOverride && speedOverride.effect.kind === 'base-speed' ? speedOverride.effect.value : race?.speed;
  const racialSpeed = startSpeed !== undefined ? startSpeed - (lame ? startSpeed >= 30 ? 10 : 5 : 0) : null;
  const situationalSpeed = lame || cinderDance ? stat('speed') - (cinderDance ? 10 : 0) : 0;
  const baseSpeed = racialSpeed === null ? null : racialSpeed + stat('speed') - situationalSpeed;
  const steady = entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'steady-speed');
  const armorSlows = !lame || (input.oracleCurseLevel ?? 0) < 10;
  const halfSpeed = armorSlows && gear.armor?.speed === 'half';
  const heavyEnough = (gear.armor?.category === 'medium' || gear.armor?.category === 'heavy') && !armorAdjustments.some(({ normalSpeed }) => normalSpeed);
  const slowed = halfSpeed || (armorSlows && heavyEnough) || (!lame && load.category !== 'light');
  let speed = baseSpeed;
  if (baseSpeed !== null && slowed && !steady) {
    speed = halfSpeed ? Math.floor(baseSpeed / 2 / 5) * 5 : slowedSpeed(baseSpeed);
  }
  // Armor modification drawbacks take 5 ft. more after armor and load slowing, to a minimum of 5 ft.
  if (speed !== null && gear.armor?.speedPenalty && speed >= 5) speed = Math.max(5, speed - gear.armor.speedPenalty);
  const afterSlowing = speed;
  if (speed !== null) speed += situationalSpeed;
  const stats = {
    hp,
    initiative: initAbility === null ? null : initAbility + stat('initiative'),
    ac,
    touchAc: ac === null ? null : ac - natural - armorBonus - shieldBonus,
    flatFootedAc: ac === null || fullAc === null || dexToAc === null ? null : flatFootedKept ? ac : fullAc - Math.max(0, dexToAc) - dodge,
    bab,
    fort: input.hasClass && fortAbility !== null ? input.base.fort + fortAbility + stat('fort', 'saves') : null,
    ref: input.hasClass && reflexAbility !== null ? input.base.ref + reflexAbility + stat('ref', 'saves') : null,
    will: input.hasClass && willAbility !== null ? input.base.will + willAbility + stat('will', 'saves') : null,
    cmb: bab === null || cmbAbility === null ? null : bab + cmbAdjustment + cmbAbility + specialSize + stat('cmb'),
    cmd: bab === null || str === null || cmdAbility === null ? null
      : 10 + bab + str + (deniedDex ? Math.min(0, cmdAbility) : cmdAbility) + specialSize
        // A size modifier to AC never carries to CMD, which has its own size modifier.
        // The CMD modifiers share the stack, so one sacred bonus from AC and another from CMD count once.
        + stack([...acModifiers.filter(({ bonusType = 'untyped', value }) =>
          ((value < 0 && bonusType !== 'size') || acCmdTypes.has(bonusType)) && !(deniedDex && bonusType === 'dodge')), ...(byStat.get('cmd') ?? [])]),
    melee: bab === null || str === null ? null : bab + str + sizeModifier + stat('attack', 'melee') + attackPenalty,
    ranged: bab === null || dex === null ? null : bab + dex + sizeModifier + stat('attack', 'ranged') + attackPenalty,
    speed,
    spellFailure: (gear.armor?.spellFailure ?? 0) + (gear.shield?.spellFailure ?? 0),
    size,
  };

  const found = (kind: 'class-skill' | 'untrained-skill', skill: string) =>
    entries.some(({ effect }) => effect.kind === kind && matchesSkill(effect.skill, skill));
  const blocks = entries.flatMap(({ effect }) => effect.kind === 'skill-unavailable' ? [effect] : []);
  const skillTotals = catalog.skills.map((skill: Skill) => {
    const rank = Object.hasOwn(input.ranks, skill.id) ? input.ranks[skill.id] : 0;
    const classSkill = input.classSkills.has(skill.id) || found('class-skill', skill.id);
    const { ability, modifier, source } = choice(skill.ability, 'skill', skill.id);
    const unavailable = skill.trainedOnly && !rank && !found('untrained-skill', skill.id);
    const passive = stack([...bySkill].filter(([target]) => matchesSkill(target, skill.id)).flatMap(([, list]) => list));
    const focus = entries.some(({ effect }) => effect.kind === 'skill-focus' && effect.skill === skill.id) ? (rank >= 10 ? 6 : 3) : 0;
    const sizeBonus = small ? ({ stealth: 4, fly: 2 } as Record<string, number>)[skill.id] ?? 0 : 0;
    const penalty = skill.ability === 'str' || skill.ability === 'dex' ? penaltyFor(skill) : 0;
    const total = modifier === null || unavailable ? null
      : modifier + rank + (classSkill && rank ? 3 : 0) + passive + focus + sizeBonus + penalty;
    const block = blocks.find((effect) => effect.abilities.includes(skill.ability) && !effect.except.includes(skill.id));
    const parts = partsOf([...bySkill].filter(([target]) => matchesSkill(target, skill.id)).flatMap(([, list]) => list));
    return {
      ...skill, ability, ...(source !== undefined ? { abilitySource: source } : {}), rank, classSkill, unavailable, total, parts,
      bits: { classBonus: classSkill && rank ? 3 : 0, abilityModifier: modifier, focus, size: sizeBonus, penalty },
      blocked: block ? `Unavailable while ${stateNames.get(block.when)}` : undefined,
    };
  });
  const saveParts = Object.fromEntries((['fort', 'ref', 'will'] as const).map((save) =>
    [save, partsOf([...byStat.get(save) ?? [], ...byStat.get('saves') ?? []])])) as Record<'fort' | 'ref' | 'will', ModifierPart[]>;
  const substitutes = entries.flatMap(({ effect }) => effect.kind === 'skill-substitute' ? [effect] : []);
  const saves = ['fort', 'ref', 'will'];
  for (const { target, vs, items } of [...conditionalGroups.values()]) {
    if (target !== 'saves' || !saves.some((save) => conditionalGroups.has(`${save}\u0000${vs}`))) continue;
    conditionalGroups.delete(`saves\u0000${vs}`);
    for (const save of saves) {
      for (const item of items) addConditional(save, vs, item);
    }
  }
  const conditionals: Conditional[] = [...conditionalGroups.values()].map(({ target, vs, items, maneuvers, extra }) => {
    const bonusType = items[0]?.bonusType;
    const sameType = bonusType && bonusType !== 'untyped' && items.every((item) => item.bonusType === bonusType);
    return {
      target, vs, value: stack(items), sources: unique(items.map(({ source }) => source)), ...(sameType ? { bonusType } : {}),
      ...(maneuvers ? { maneuvers } : {}), ...(extra !== undefined ? { extra } : {}),
    };
  }).filter(({ value }) => value !== 0);
  const safeManeuvers = new Set<ManeuverId>(entries.flatMap(({ effect }) => effect.kind === 'maneuver-safe' ? effect.maneuvers : []));
  const alwaysDamage = conditionalGroups.get('damage\u0000always')?.items ?? [];
  const meleeDamage = [...alwaysDamage, ...conditionalGroups.get('melee-damage\u0000always')?.items ?? []];
  const unarmedFeature = active.find(({ feature }) => feature.id === 'monk-unarmed-strike');
  const unarmedRows = unarmedFeature?.feature.values?.find((value) => value.bySize)?.bySize?.[size];
  const showUnarmed = input.feats.has('improved-unarmed-strike');
  const combat = equipment?.combat;
  const scoreLabel = (id: 'str' | 'dex', name: string) => {
    const sources = abilityEffects[id].map(({ source, value }) => `${source} ${signed(value)}`);
    return `${name} ${current[id].score}${sources.length ? ` (${sources.join(', ')})` : ''}`;
  };
  const weaponSubstitutes = abilitySubstitutes.flatMap<WeaponSubstitute>(({ target, ability, from, weapon, attack, oneHanded, best, source }) => {
    if (target !== 'attack' && target !== 'damage') return [];
    const match = weapon === 'deity-favored' ? input.deityFavoredWeapon : weapon;
    const modifier = modifiers[ability];
    if (modifier === null || (weapon === 'deity-favored' && !match)) return [];
    return [{ target, ability, from, weapon: match, attack, oneHanded, best, source, modifier }];
  });
  const weaponView = equipment ? buildWeaponView({
    catalog, inventory: enhancedInventory(catalog, inventory, magusLevel, input.magusEnhancement),
    size, strength: str, dexterity: dex, melee: stats.melee, ranged: stats.ranged, shield: gear.shield,
    iterativeAttacks: equipment.iterativeAttacks, effects: weaponEffects, substitutes: weaponSubstitutes, alwaysDamage: stack(alwaysDamage), alwaysMeleeDamage: stack(meleeDamage),
    criticalWeapons: new Set(entries.flatMap(({ effect }) => effect.kind === 'weapon-critical' ? [effect.weapon] : [])),
    gunTraining: new Set([...input.selected].flatMap((id) => id.startsWith('gunslinger-training-') ? [id.slice('gunslinger-training-'.length)] : [])),
    finesse: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'weapon-finesse'),
    // Items make a wielder proficient on weapon lines only; feat prerequisites and the Proficiencies panel don't see them.
    proficiency: {
      raceId: race?.id, nonproficiencyReductions: input.nonproficiencyReductions,
      proficiencies: new Set([...equipment.proficiencies, ...entries.flatMap(({ effect }) => effect.kind === 'proficiency' ? [effect.id] : [])]),
    },
    wielder: equipment.wielder,
    states: activeStates, transferred: input.transferred, strengthScore: current.str.score ?? undefined,
    strikeEnhancement: strikeEnhancement(entries),
    // One attack per id: Razortusk and Toothy give the same bite.
    natural: entries.flatMap(({ effect }) => effect.kind === 'natural-attack' ? [effect] : [])
      .filter(({ id }, index, all) => all.findIndex((other) => other.id === id) === index),
    improvedShieldBash: input.feats.has('improved-shield-bash'),
    doubleSlice: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'double-slice'),
    twoHandedThrower: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'two-handed-thrower'),
    shieldMaster: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'shield-master'),
    unarmed: showUnarmed || (combat && magusLevel)
      ? { damage: unarmedFeature && unarmedRows ? pickRow(unarmedRows, unarmedFeature.level) : undefined } : undefined,
    ...(combat ? {
      combat: {
        bab: bab ?? 0, feats: input.feats, options: input.options, optionContext: { ...input.optionContext, modifiers }, flags: combatFlags, includeCarried: combat.includeCarried,
        freeAmmo: combat.freeAmmo, mounted: input.mounted ?? false, attackPenalty, spentUses: combat.spentUses,
        mightyCharge: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'mighty-charge'),
        supremeCharge: entries.some(({ effect }) => effect.kind === 'flag' && effect.flag === 'supreme-charge'),
        attackParts: {
          melee: partsOf([...byStat.get('attack') ?? [], ...byStat.get('melee') ?? []]),
          ranged: partsOf([...byStat.get('attack') ?? [], ...byStat.get('ranged') ?? []]),
        },
        damageParts: partsOf(alwaysDamage), meleeDamageParts: partsOf(meleeDamage),
        abilityLabels: { str: scoreLabel('str', 'Str'), dex: scoreLabel('dex', 'Dex') },
      },
    } : {}),
  }) : { lines: [] as WeaponLine[], twoWeapon: undefined as TwoWeapon | undefined };
  const magusUnarmed = magusLevel && combat ? weaponView.lines.find(({ key }) => key === 'unarmed-strike') : undefined;
  const weapons = magusUnarmed && !showUnarmed ? weaponView.lines.filter((line) => line !== magusUnarmed) : weaponView.lines;
  // What makes up AC and speed, for the Combat view.
  type AcPart = { label: string; value: number; source?: string };
  const acParts = ([
    ...(gear.armor ? [{ label: gear.armor.name, value: gear.armor.bonus }] : []),
    ...partsOf(acModifiers.filter(({ bonusType }) => bonusType === 'shield'))
      .filter(({ ignored }) => !ignored).map(({ source, value }) => ({ label: source, value })),
    ...(dexToAc !== null && !(deniedDex && dexToAc > 0) ? [{ label: abilityAbbr(acChoice.ability), value: dexToAc, ...(acChoice.source !== undefined ? { source: acChoice.source } : {}) }] : []),
    ...(sizeModifier ? [{ label: 'Size', value: sizeModifier }] : []),
    ...partsOf(acModifiers.filter(({ bonusType }) => bonusType !== 'armor' && bonusType !== 'shield'))
      .filter(({ ignored, bonusType, value }) => !ignored && !(deniedDex && bonusType === 'dodge' && value > 0))
      .map(({ source, value }) => ({ label: source, value })),
  ] as AcPart[]).filter(({ value, source }) => value !== 0 || source !== undefined);
  const speedInfo = {
    base: racialSpeed,
    parts: partsOf(byStat.get('speed') ?? []).filter(({ ignored }) => !ignored),
    slowed: baseSpeed !== null && afterSlowing !== null && afterSlowing < baseSpeed
      ? { source: gear.armor && ((armorSlows && (halfSpeed || heavyEnough)) || gear.armor.speedPenalty) ? gear.armor.name : 'Load', amount: afterSlowing - baseSpeed } : undefined,
  };
  const equipmentView = {
    load,
    armor: gear.armor ? {
      name: gear.armor.name, checkPenalty, maxDex, category: gear.armor.category,
      ...(gear.armor.notes ? { notes: gear.armor.notes } : {}), ...(gear.armor.needsAdept ? { needsAdept: gear.armor.needsAdept } : {}),
    } : undefined,
    worn: gear.armor || gear.shield ? { checkPenalty, maxDex } : undefined,
    shield: gear.shield ? { name: gear.shield.name } : undefined,
    bardSpellFailure: gear.armor?.category === 'light' && classLevels.has('bard') ? gear.shield?.spellFailure ?? 0 : undefined,
    magusSpellFailure,
    magusUnarmed,
    weapons, twoWeapon: weaponView.twoWeapon,
  };
  const skills = skillTotals.map((skill) => ({
    ...skill,
    alternatives: substitutes.flatMap(({ from, skills: targets }) => {
      const source = skillTotals.find(({ id }) => id === from);
      return source && source.total !== null && targets.includes(skill.id) ? [{ name: source.name, total: source.total }] : [];
    }),
  }));

  interface Defense { kind: string; label: string; value?: number; stacks: boolean; source: string }
  const cloudedVision = active.find(({ feature }) => feature.id === 'oracle-curse-clouded-vision')?.feature;
  const defenseEntries: Defense[] = entries.flatMap(({ effect, level, pickLevel, source }) => {
    if (effect.kind !== 'defense') return [];
    if (cloudedVision && effect.defense === 'sense' && effect.label === 'Darkvision' && !cloudedVision.effects.includes(effect)) return [];
    const value = effect.value === undefined ? undefined : evaluateScale(effect.value, { level, pickLevel, modifiers });
    if (value === null || (value === 0 && effect.defense !== 'sense')) return [];
    return [{ kind: effect.defense, label: effect.label, value, stacks: Boolean(effect.stacks), source }];
  });
  const defenseGroups = new Map<string, Defense[]>();
  for (const item of defenseEntries) {
    const key = item.kind === 'sr' ? 'sr' : `${item.kind}:${item.label}`;
    defenseGroups.set(key, [...defenseGroups.get(key) ?? [], item]);
  }
  const defenseOrder = ['dr', 'resist', 'immunity', 'sr', 'sense', 'movement'];
  const defenses: DefenseView[] = [...defenseGroups.values()]
    .sort((a, b) => defenseOrder.indexOf(a[0].kind) - defenseOrder.indexOf(b[0].kind))
    .map((group) => {
      const summed = group.filter(({ stacks }) => stacks).reduce((sum, { value = 0 }) => sum + value, 0);
      const highest = Math.max(0, ...group.filter(({ stacks }) => !stacks).map(({ value = 0 }) => value));
      const known = group.some(({ value }) => value !== undefined);
      return {
        kind: group[0].kind,
        label: defenseText(group[0].kind, group[0].label, known ? summed + highest : undefined),
        sources: unique(group.map(({ source }) => source)),
      };
    });
  if (evasive) defenses.push(...['Evasion', 'Uncanny Dodge', `Improved Uncanny Dodge (Gunslinger ${gunslingerLevel})`]
    .map((label) => ({ kind: 'class-feature', label, sources: ['Evasive'] })));

  const classOrder = [...classLevels.keys()];
  const modifiers_ = entries.flatMap((entry) => entry.effect.kind === 'feature-modifier'
    ? [{ ...entry, effect: entry.effect }] : []);
  const { ninjaLevel, monkLevel } = kiLevels(classLevels);
  const kiTarget = ninjaLevel ? ninjaKiFeature : monkLevel ? kiCounter : undefined;
  const sharedAbility = kiAbilities.find(({ id }) => input.selected.has(`shared-ki-ability-${id}`))?.id;
  const extraKi = catalog.feats.find(({ id }) => id === 'extra-ki')?.effects;
  const kiModifiers = modifiers_.filter(({ effect }) =>
    (ninjaLevel > 0 && effect.features?.includes(ninjaKiFeature))
    || (monkLevel > 0 && effect.features?.includes(kiCounter))
    || (ninjaLevel > 0 && extraKi?.includes(effect)));
  const kiAdjustment = kiModifiers.reduce((sum, { effect, level, pickLevel }) => sum + (effect.uses === undefined
    ? 0 : evaluateScale(effect.uses, { level, pickLevel, totalLevel, modifiers: baseModifiers }) ?? 0), 0);
  const ki = kiPool(classLevels, sharedAbility, baseModifiers, kiAdjustment, input.spentKi ?? 0);
  const optionName = (ids: string[]) => {
    const id = ids.find((candidate) => input.selected.has(candidate) || input.selected.has(subdomainRagePowerPrefix + candidate));
    const direct = catalog.choiceOptions.find((option) => option.id === id);
    return direct?.name ?? catalog.choiceOptions.find(({ id, featuresOf, subdomain }) =>
      input.selected.has(id) && (featuresOf && ids.includes(featuresOf)
        || subdomain && ids.some((key) => key === `cleric-domain-${subdomain.parentDomainId}` || key === `druid-bond-${subdomain.parentDomainId}`)))?.name;
  };
  const openStories = active.filter(({ feature }) => feature.state?.story && !activeStates.has(feature.state.id)).length;
  const sharedRageLevel = active.some(({ feature }) => feature.id === 'barbarian-rage')
    ? active.find(({ feature }) => feature.id === subdomainRageId)?.level : undefined;
  const featureTrace = new Map<string, { level: number; modifiers: Modifiers; uses: TraceModifier[]; dc: TraceModifier[]; sharedRage: number; classLevels: ReadonlyMap<string, number> }>();
  const views = active.map(({ feature, level }) => {
    const { source } = feature;
    const alternate = source.kind === 'option' && source.optionIds.some((id) =>
      catalog.choiceOptions.find((option) => option.id === id)?.groupId === 'alternate-racial-traits');
    const trait = source.kind === 'option' && source.optionIds.some((id) =>
      [traitGrant, 'drawbacks'].includes(catalog.choiceOptions.find((option) => option.id === id)?.groupId ?? ''));
    const [rank, group, unlock] = source.kind === 'race'
      ? [0, race?.name ?? source.raceId, 0]
      : alternate ? [0, race?.name ?? '', 0]
      : trait ? [1500, 'Traits', 0]
      : source.kind === 'class'
        ? [1 + classOrder.indexOf(source.classId), catalog.classes.find(({ id }) => id === source.classId)?.name ?? source.classId,
          'featureId' in source ? featureRow(catalog, source.classId, source.featureId) ?? 1 : source.level]
        : source.kind === 'feat'
          ? [1000, catalog.feats.find(({ id }) => id === source.featId)?.name ?? source.featId, 0]
          : source.kind === 'homebrew' ? [3000, source.sourceName, 0]
          : [2000, optionName(source.optionIds) ?? feature.name, feature.minLevel ?? 0];
    const oracleChannel = feature.id === 'oracle-revelation-life-channel' || feature.id === 'oracle-revelation-bones-undead-servitude';
    const kiFeature = feature.id === kiCounter || feature.id === ninjaKiFeature;
    const mine = kiFeature ? (feature.id === kiTarget ? kiModifiers : []) : modifiers_.filter(({ effect }) => modifiesFeature(effect, feature)
      || (oracleChannel && effect.features?.includes('cleric-channel-energy') && (effect.uses !== undefined || effect.dc !== undefined)));
    const adjustments: string[] = [];
    const amountOf = (value: Amount, entry: typeof mine[number]) =>
      evaluateScale(value, { level: entry.level, pickLevel: entry.pickLevel, totalLevel, modifiers }) ?? 0;
    let extraUses = 0;
    let extraDc = 0;
    const adjustedValues: Record<string, number> = {};
    const adjustedDice: Record<string, number> = {};
    const notes: { label: string; text: string }[] = [];
    const usesTrace: TraceModifier[] = [];
    const dcTrace: TraceModifier[] = [];
    const atWill = feature.uses?.atWillFrom !== undefined && level >= feature.uses.atWillFrom;
    for (const entry of mine) {
      const { effect, source } = entry;
      if (effect.uses !== undefined && feature.uses && !atWill) {
        const amount = amountOf(effect.uses, entry);
        extraUses += amount;
        if (amount) usesTrace.push({ value: amount, source, effect, ...(entry.session ? { session: entry.session } : {}), ...(entry.item ? { item: entry.item } : {}) });
        if (amount) adjustments.push(`${source} ${signed(amount)}${usesUnit[feature.uses.per]}`);
      }
      if (effect.dc !== undefined && feature.dc !== undefined) {
        const amount = amountOf(effect.dc, entry);
        extraDc += amount;
        if (amount) dcTrace.push({ value: amount, source, effect, ...(entry.session ? { session: entry.session } : {}), ...(entry.item ? { item: entry.item } : {}) });
        if (amount) adjustments.push(`${source} ${signed(amount)} DC`);
      }
      if (effect.value && effect.amount !== undefined) {
        const target = feature.values?.find(({ label, amount }) => label === effect.value && amount !== undefined);
        const diceTarget = feature.values?.find(({ label, dice }) => label === effect.value && dice !== undefined);
        if (target) {
          const amount = amountOf(effect.amount, entry);
          adjustedValues[target.label] = (adjustedValues[target.label] ?? 0) + amount;
          if (amount) adjustments.push(`${source} ${signed(amount)} ${target.label.toLowerCase()}`);
        } else if (diceTarget?.dice) {
          const amount = amountOf(effect.amount, entry);
          adjustedDice[diceTarget.label] = (adjustedDice[diceTarget.label] ?? 0) + amount;
          if (amount) adjustments.push(`${source} ${signed(amount)}d${diceTarget.dice.sides}`);
        }
      }
      if (effect.note) notes.push({ label: source, text: effect.note });
    }
    const featureMods = featureModifiers(feature);
    const base = feature.dc === undefined ? undefined : evaluateScale(feature.dc, { level, totalLevel, modifiers: featureMods, classLevels });
    const dc = base === undefined || base === null ? base : base + extraDc;
    const rendered = (feature.values ?? []).flatMap((value) => {
      const extra = adjustedValues[value.label];
      const dice = adjustedDice[value.label];
      const adjusted = extra ? { ...value, amount: addAmount(value.amount!, extra) }
        : dice ? { ...value, dice: { ...value.dice!, count: addAmount(value.dice!.count, dice) } } : value;
      return renderValue(adjusted, level, featureMods, size, totalLevel) ?? [];
    });
    const sharedRage = sharedRageLevel && feature.id === 'barbarian-rage' ? sharedRageLevel : 0;
    featureTrace.set(feature.id, { level, modifiers: featureMods, uses: usesTrace, dc: dcTrace, sharedRage, classLevels });
    const minimum = feature.minimumAbility;
    const score = minimum ? input.scores[minimum.ability].score : null;
    const unavailable = minimum && (score === null || score < minimum.value)
      ? `Needs ${abilityNames[minimum.ability]} ${minimum.value} (yours is ${score ?? '—'}).` : undefined;
    const uses = kiFeature ? (feature.id === kiTarget && ki ? { text: `${ki.maximum} points`, max: ki.maximum } : undefined)
      : unavailable || (sharedRageLevel && feature.id === subdomainRageId)
        ? undefined : renderUses(feature, level, featureMods, totalLevel, extraUses + sharedRage, classLevels);
    if (kiFeature && feature.id === kiTarget && ki && ninjaLevel) {
      notes.push({ label: 'Ki ability', text: abilityNames[ki.ability] });
    }
    if (openStories >= 2 && feature.state?.story && !activeStates.has(feature.state.id)) {
      notes.push({ label: 'Note', text: 'Ultimate Campaign allows one uncompleted story feat at a time.' });
    }
    if (feature.id === 'gunslinger-grit' && grit) notes.push({ label: 'Grit', text: `${grit.points} of ${grit.maximum}` });
    if (feature.id === 'gunslinger-nimble' && (!gear.armor || gear.armor.category === 'light') && !deniedDex) {
      notes.push({ label: 'Dodge AC', text: signed(Math.floor((gunslingerLevel + 2) / 4)) });
    }
    if (feature.id === 'gunslinger-training') {
      const trained = catalog.items.filter(({ id }) => input.selected.has(`gunslinger-training-${id}`));
      if (trained.length) notes.push({ label: 'Trained', text: trained.map(({ name }) => name).join(', ') });
    }
    if (feature.id === 'gunslinger-initiative' && hasGrit) notes.push({ label: 'Initiative', text: '+2' });
    const view: FeatureView = {
      id: feature.id, name: feature.name, group, type: feature.type,
      uses: uses?.text, usesMax: uses?.max, usesPer: uses?.max === undefined ? undefined : feature.uses?.per,
      values: [...rendered, ...notes], adjustments: adjustments.sort((a, b) => a.localeCompare(b)),
      summary: feature.summary,
      state: feature.state ? { ...feature.state, active: activeStates.has(feature.state.id) } : undefined,
    };
    if (dc !== undefined) view.dc = dc;
    if (unavailable) view.unavailable = unavailable;
    return { view, rank, group, unlock: Math.max(unlock, feature.minLevel ?? 0) };
  });
  const groupRank = new Map<string, number>();
  for (const { rank, group } of views) groupRank.set(group, Math.min(groupRank.get(group) ?? rank, rank));
  const classSources = new Map(active.flatMap(({ feature }) => feature.source.kind === 'class'
    ? [[feature.id, { classId: feature.source.classId, effects: JSON.stringify(feature.effects) }] as const] : []));
  const features = mergeClassFeatures(views
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => groupRank.get(a.group)! - groupRank.get(b.group)! || a.group.localeCompare(b.group) || a.unlock - b.unlock || a.index - b.index)
    .map(({ view }) => view), classSources, [...classLevels].map(([id, level]) => ({
    id, level, name: catalog.classes.find((entry) => entry.id === id)?.name ?? id,
  })));
  const trace = {
    modifiers, scores: current, abilityDamage: input.abilityDamage ?? {}, abilityDrain: input.abilityDrain ?? {}, abilityBonuses,
    byStat, bySkill, hitDice: input.hitDice, favoredHp: input.favoredHp,
    choices: { ac: acChoice, cmd: cmdChoice, cmb: choice('str', 'cmb'), initiative: choice('dex', 'initiative'), ...saveChoices },
    dexToAc, cmdAbility, deniedDex, flatFootedKept, sizeModifier, specialSize, cmbAdjustment, attackPenalty,
    raceSpeed: startSpeed ?? null, racialSpeed,
    speedSource: speedOverride?.source,
    slowDelta: afterSlowing === null || baseSpeed === null ? 0 : afterSlowing - baseSpeed,
    slowSource: speedInfo.slowed?.source,
    conditionals: [...conditionalGroups.values()], maneuvers: maneuverItems, safeManeuvers,
    features: featureTrace, ki,
    kiModifiers: kiModifiers.flatMap(({ effect, level, pickLevel, source, session, item }): TraceModifier[] => effect.uses === undefined ? [] : [{
      value: evaluateScale(effect.uses, { level, pickLevel, totalLevel, modifiers: baseModifiers }) ?? 0, source, effect,
      ...(session ? { session } : {}), ...(item ? { item } : {}),
    }]),
  };
  return { trace, stats, combatFlags, uncannyDodge: flatFootedKept, acParts, speedInfo, scores: current, abilityEffects, abilitySources, saveAbilities, saveParts,
    rangedParts: partsOf([...byStat.get('attack') ?? [], ...byStat.get('ranged') ?? []]),
    damageParts: partsOf(alwaysDamage), meleeDamageParts: partsOf(meleeDamage),
    skills, conditionals, spellModifiers, defenses, features, states, stateChoices, active, equipment: equipmentView, grit, ki,
    /** The context option text, damage and spending read: settled ability modifiers and the uses of every active feature. */
    optionContext: {
      ...input.optionContext, modifiers,
      uses: new Map(features.flatMap(({ id, usesMax }) => usesMax === undefined ? [] : [[id, usesMax] as const])),
    } satisfies OptionContext };
}
