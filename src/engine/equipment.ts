import { weaponGroupNames, type AbilityId, type Amount, type Armor, type CombatOption, type Catalog, type CombatFlag, type Effect, type Item, type Shield, type Weapon, type WeaponGroup } from '../catalog/types';
import type { Inventory, InventoryEntry, TableSession } from './character';
import { activeOptions, dieBonus, firstAttackRefund, lineActions, optionDamage, twoWeaponPenalties, type OptionContext } from './combat';
import { evaluateScale } from './scale';
import { fillEffect } from './rule-fill';
import type { ModifierPart } from './features';
import {
  customName, effectiveGear, endsOf, entryWeight, forWielder, gearEffects, isBasicAmmo, modificationOf, weaponCustom, weaponPropertyEffects, type CustomEntry, type Wielder,
} from './customization';
import { stack, type TypedValue } from './modifiers';
import { isEntryProficient, isWeaponProficient, type ProficiencyContext } from './proficiency';
import { staffWeaponType } from './staves';
import { abilityAbbr, chooseAbilityValue, type Substitute } from './ability-substitution';

export type LoadCategory = 'light' | 'medium' | 'heavy' | 'over';
export interface Load {
  weight: number;
  category: LoadCategory;
  /** Upper limit of the current category; the heavy limit when heavy or over. */
  limit: number;
  limits: { light: number; medium: number; heavy: number };
}

const strengthRows: [number, number, number][] = [
  [3, 6, 10], [6, 13, 20], [10, 20, 30], [13, 26, 40], [16, 33, 50], [20, 40, 60], [23, 46, 70], [26, 53, 80], [30, 60, 90],
  [33, 66, 100], [38, 76, 115], [43, 86, 130], [50, 100, 150], [58, 116, 175], [66, 133, 200], [76, 153, 230], [86, 173, 260],
  [100, 200, 300], [116, 233, 350], [133, 266, 400], [153, 306, 460], [173, 346, 520], [200, 400, 600], [233, 466, 700],
  [266, 533, 800], [306, 613, 920], [346, 693, 1040], [400, 800, 1200], [466, 933, 1400],
];

export function carryLimits(strength: number, size: 'small' | 'medium') {
  if (strength <= 0) return { light: 0, medium: 0, heavy: 0 };
  let score = strength;
  let multiplier = 1;
  while (score > 29) {
    score -= 10;
    multiplier *= 4;
  }
  const [light, medium, heavy] = strengthRows[score - 1];
  const scale = (value: number) => Math.floor(value * multiplier * (size === 'small' ? 3 / 4 : 1));
  return { light: scale(light), medium: scale(medium), heavy: scale(heavy) };
}

export interface Gear { armor?: Armor; shield?: Shield }

/** Worn armor and shield with enhancement, masterwork and materials already applied. */
export function equippedGear(inventory: Inventory | undefined, catalog: Catalog, wielder?: Wielder): Gear {
  const gear: Gear = {};
  for (const entry of inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type === 'armor') gear.armor = effectiveGear(catalog, item, entry, wielder);
    if (item?.type === 'shield') gear.shield = effectiveGear(catalog, item, entry, wielder);
  }
  // An equipped buckler gun is also a buckler, unless another shield is in use.
  if (!gear.shield && inventory?.entries.some((entry) => entry.location === 'equipped'
    && (catalog.items.find(({ id }) => id === entry.itemId) as Weapon | undefined)?.firearm?.buckler)) {
    const buckler = catalog.items.find(({ id }) => id === 'buckler');
    if (buckler?.type === 'shield') gear.shield = effectiveGear(catalog, buckler, { itemId: buckler.id, size: 'medium' });
  }
  return gear;
}

/** The weapon an entry attacks with and the entry as that weapon sees it: a form in use swaps in the form's weapon and magic. */
function formOf(catalog: Catalog, entry: InventoryEntry): { entry: InventoryEntry; weapon: Weapon } | undefined {
  const item = catalog.items.find(({ id }) => id === entry.itemId);
  const form = (item?.type === 'gear' || item?.type === 'weapon') && item.weaponForms?.find(({ id }) => id === entry.form);
  if (form) {
    const weapon = catalog.items.find(({ id }) => id === form.weapon);
    return weapon?.type === 'weapon'
      ? { entry: { ...entry, enhancement: form.enhancement, abilities: form.abilities, second: form.second, choices: undefined }, weapon } : undefined;
  }
  return item?.type === 'weapon' ? { entry, weapon: item } : undefined;
}

/** Weapons held in a hand, with the form in use applied. */
function equippedWeapons(inventory: Inventory | undefined, catalog: Catalog): { entry: InventoryEntry; weapon: Weapon }[] {
  const equipped: { entry: InventoryEntry; weapon: Weapon }[] = [];
  for (const entry of inventory?.entries ?? []) {
    if (entry.location !== 'equipped' || !entry.grip) continue;
    const found = formOf(catalog, entry);
    if (found && !(found.entry === entry && found.weapon.wornAttack)) equipped.push(found);
  }
  return equipped;
}

/** A main-hand and an off-hand weapon, or a double weapon in two hands. Unarmed weapons don't count. */
export function wieldsTwoWeapons(inventory: Inventory | undefined, catalog: Catalog): boolean {
  const held = equippedWeapons(inventory, catalog).filter(({ weapon }) => weapon.category !== 'unarmed');
  return (held.some(({ entry }) => entry.grip === 'main') && held.some(({ entry }) => entry.grip === 'off'))
    || held.some(({ entry, weapon }) => entry.grip === 'two-handed' && weapon.special.includes('double'));
}

export interface InventoryEffect { effect: Effect; source: string }

/** The effects of an item's `pick` with the chosen skill or maneuver filled in. A copy without a pick gives none. */
function pickEffects(item: Item, entry: InventoryEntry): Effect[] {
  const value = entry.choices?.pick;
  return item.pick && value ? item.pick.effects.map((template) => fillEffect(template, value, value)) : [];
}

/** Effects of gear that is carried or worn, armor and shield abilities, and worn magic items. */
export function inventoryEffects(inventory: Inventory | undefined, catalog: Catalog, wielder?: Wielder): InventoryEffect[] {
  return (inventory?.entries ?? []).flatMap((entry): InventoryEffect[] => {
    if (entry.location === 'stored') return [];
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (!item) return [];
    const equipped = entry.location === 'equipped';
    if (item.type === 'wondrous') {
      if (!equipped) return [];
      const picks = (entry.choices?.abilities ?? '').split(',').filter(Boolean);
      const chosen: Effect[] = item.abilityChoice
        ? picks.filter((pick) => item.abilityChoice!.from.includes(pick as never)).map((pick) => ({
          kind: 'ability-bonus', ability: pick as never, value: item.abilityChoice!.value, bonusType: 'enhancement' }))
        : [];
      return [...item.effects, ...chosen, ...pickEffects(item, entry)].map((effect) => ({ effect, source: item.name }));
    }
    if (item.type === 'armor' || item.type === 'shield') {
      return equipped ? gearEffects(catalog, item, entry, wielder).map((effect) => ({ effect, source: customName(catalog, entry) })) : [];
    }
    if (item.type === 'gear' && item.wornOnly) {
      const requiredSlot = item.section === 'wondrous' ? item.wear : undefined;
      if (!equipped || !entry.worn || (requiredSlot && entry.worn !== requiredSlot)) return [];
    }
    const own = [...(item.effects ?? []), ...pickEffects(item, entry), ...(equipped && !entry.worn ? item.heldEffects ?? [] : [])]
      .map((effect) => ({ effect: effect as Effect, source: item.name }));
    // A weapon's properties count while it is in a hand, or worn for a weapon worn on the body.
    const form = equipped && (entry.grip || entry.worn) ? formOf(catalog, entry) : undefined;
    const properties = form && (entry.grip || form.weapon.wornAttack)
      ? weaponPropertyEffects(catalog, form.weapon, { ...form.entry, itemId: form.weapon.id }, wielder)
        .map((effect) => ({ effect, source: form.entry === entry ? customName(catalog, entry) : item.name })) : [];
    return [...own, ...properties];
  });
}

export function evaluateLoad(inventory: Inventory | undefined, catalog: Catalog, strength: number | null, size: 'small' | 'medium'): Load {
  const entries = inventory?.entries ?? [];
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  let weight = 0;
  for (const entry of entries) {
    if (entry.location === 'stored') continue;
    // Animals and vehicles carry themselves, and what they hold.
    const own = catalog.items.find(({ id }) => id === entry.itemId);
    if (own?.type === 'gear' && (own.animal || own.container?.carrier)) continue;
    if (entry.container) {
      const holder = byKey.get(entry.container);
      const item = holder && catalog.items.find(({ id }) => id === holder.itemId);
      if (item?.type === 'gear' && (item.container?.extradimensional || item.container?.carrier)) continue;
    }
    weight += entryWeight(catalog, entry) * entry.quantity;
  }
  weight = Math.round(weight * 100) / 100;
  const limits = carryLimits(strength ?? 10, size);
  if (strength === null) return { weight, category: 'light', limit: limits.light, limits };
  if (weight <= limits.light) return { weight, category: 'light', limit: limits.light, limits };
  if (weight <= limits.medium) return { weight, category: 'medium', limit: limits.medium, limits };
  if (weight <= limits.heavy) return { weight, category: 'heavy', limit: limits.heavy, limits };
  return { weight, category: 'over', limit: limits.heavy, limits };
}

export const loadMaxDex = (category: LoadCategory) => category === 'light' ? undefined : category === 'medium' ? 3 : 1;
export const loadCheckPenalty = (category: LoadCategory) => category === 'light' ? 0 : category === 'medium' ? -3 : -6;

export const unarmedStrike: Weapon = {
  id: 'unarmed-strike', name: 'Unarmed strike', type: 'weapon', price: 0, weight: 0, proficiency: 'simple', category: 'unarmed',
  damage: { small: '1d2', medium: '1d3' }, critical: { threat: 20, multiplier: 2 }, damageType: 'B', special: [], hands: 1,
  strength: 'full', groups: ['close', 'monk', 'natural'], made: [],
};

export interface BreakdownPart { label: string; value: number; /** Same-type bonus that does not stack, so it is not counted. */ ignored?: true }
export interface WeaponLine {
  /** Inventory key, `unarmed-strike`, or `<key>:thrown`. */
  key: string;
  name: string;
  attacks: number[];
  damage: string;
  critical: string;
  notes: string[];
  /** First attack, before iteratives. */
  hit: number;
  /** Die text without the bonus, such as `2d6`. */
  dice: string;
  damageBonus: number;
  /** False for a weapon that is only carried. */
  inHand: boolean;
  grip: NonNullable<InventoryEntry['grip']>;
  kind: 'melee' | 'ranged' | 'thrown';
  /** Weapon category and damage type, for the card's subtext. */
  category: Weapon['category'];
  damageType: string;
  /** Range increment in feet. */
  range?: number;
  /** Damage multiplier of a mounted charge. Combat view only. */
  multiplier?: 2 | 3;
  /** Why the weapon can't be used right now. */
  blocked?: string;
  breakdown: { attack: BreakdownPart[]; damage: BreakdownPart[] };
  ammo?: { name: string; quantity: number | 'free' };
  /** Firearms only: misfire, capacity, range, loading and the ammunition carried. */
  firearm?: FirearmLine;
  /** Razor-sharp edges left today, in the combat view; `key` is the session counter. */
  razor?: { key: string; left: number; max: number };
  /** The weapon's groups, and its item id (`unarmed-strike` for unarmed), for action lines. */
  groups: WeaponGroup[];
  weaponId: string;
  /** Combat view, weapons in hand: what the character's feats let this weapon do, with finished numbers. */
  actions?: LineAction[];
}

export interface LineAction {
  id: string;
  name: string;
  attack?: number;
  /** Damage text such as `4d6+10`. */
  damage?: string;
  note?: string;
  breakdown: { attack: BreakdownPart[]; damage: BreakdownPart[] };
}

export interface FirearmLine {
  /** Misfire text for the header, for example `1–2 (5 ft.)`. */
  misfire: string;
  capacity: number;
  range?: string;
  load: string;
  broken: boolean;
  breakCause?: InventoryEntry['breakCause'];
  /** False for the culverin and fire lance, which have no `ammo`. */
  usesAmmo: boolean;
  loads: { name: string; quantity: number; misfire: string; load?: string }[];
  powder?: { doses: number; shots: number };
  notes: string[];
}

const loadSteps = ['full-round action', 'standard action', 'move action', 'free action'];

/** The firearm part of a weapon line: misfire values, loading, range and the ammunition carried. */
export function firearmLine(catalog: Catalog, weapon: Weapon, entry: Partial<CustomEntry> & Pick<InventoryEntry, 'size' | 'broken' | 'breakCause'>,
  inventory: Inventory | undefined, proficient: boolean, feats: ReadonlySet<string>, misfireChange: number, trained = false): FirearmLine {
  const gun = weapon.firearm!;
  const early = gun.kind === 'early';
  const broken = Boolean(entry.broken);
  const value = (base: number, increase: number) =>
    Math.max(0, base + increase + (broken ? trained ? 2 : 4 : 0) + (proficient ? 0 : 4) + misfireChange);
  const text = (amount: number) => {
    if (amount === 0) return 'none';
    const range = amount === 1 ? '1' : `1–${amount}`;
    return early && gun.burst ? `${range} (${gun.burst} ft.)` : range;
  };
  const carried = (inventory?.entries ?? []).filter(({ location }) => location !== 'stored');
  const ammoItems = carried.flatMap((held) => {
    const item = catalog.items.find(({ id }) => id === held.itemId);
    return item?.type === 'ammunition' && item.firearm ? [{ held, item }] : [];
  });
  const start = Math.min(3, (early ? (weapon.hands === 2 ? 0 : 1) : 2) + (feats.has(`rapid-reload-${weapon.id}`) ? 1 : 0));
  const suffix = early ? ' per barrel' : ' to full capacity';
  const rows = new Map<string, FirearmLine['loads'][number]>();
  if (weapon.ammo) {
    for (const { held, item } of ammoItems) {
      const info = item.firearm!;
      if (info.kind !== gun.kind || info.powder || (info.scatterOnly && !gun.scatter)) continue;
      const increase = gun.scatter && info.scatterMisfire !== undefined ? info.scatterMisfire : info.misfire ?? 0;
      const name = customName(catalog, held);
      const step = early && info.cartridge ? Math.min(3, start + 1) : start;
      const existing = rows.get(name);
      rows.set(name, {
        name, quantity: (existing?.quantity ?? 0) + held.quantity, misfire: text(value(gun.misfire, increase)),
        ...(step !== start ? { load: `loads as a ${loadSteps[step]}` } : {}),
      });
    }
  }
  const metal = catalog.items.find(({ id }) => id === 'metal-cartridge');
  const headerLoad = early || metal?.type !== 'ammunition' ? 0 : metal.firearm?.misfire ?? 0;
  const notes: string[] = [];
  if (entry.battered) notes.push('Anyone else treats this firearm as broken.');
  if (gun.scatter) notes.push(gun.scatter.cone ? `Scatter: ${gun.scatter.cone}-ft. cone with pellets, −2 on each attack roll` : 'Scatter');
  if (weapon.hands === 2) notes.push('One hand: −4 on attack rolls');
  if (early && (broken || gun.alwaysBroken)) {
    notes.push(`A misfire makes it explode: ${gun.burst}-ft. burst, damage as a hit, DC 12 Reflex half`);
  }
  const increment = weapon.range ?? 0;
  const doses = early ? ammoItems.reduce((sum, { held, item }) => item.firearm!.powder ? sum + held.quantity : sum, 0) : 0;
  return {
    misfire: text(value(gun.misfire, headerLoad)), capacity: gun.capacity,
    ...(increment ? { range: gun.normalAc ? `Max range ${increment * 5} ft.`
      : early ? `Touch AC within ${increment} ft. · Max range ${increment * 5} ft.`
        : `Touch AC within ${increment * 5} ft. · Max range ${increment * 10} ft.` } : {}),
    load: `Load: ${loadSteps[start]}${suffix}`, broken, breakCause: entry.breakCause, usesAmmo: Boolean(weapon.ammo), loads: [...rows.values()],
    ...(early ? { powder: { doses, shots: Math.floor(doses / (gun.powder ?? 1)) } } : {}),
    notes,
  };
}

export interface TwoWeapon {
  main: WeaponLine;
  off: WeaponLine;
  /** Penalties for the main and off hand. */
  penalties: [number, number];
  feat: boolean;
  improved: boolean;
  greater: boolean;
  /** The off-hand weapon is light. */
  light: boolean;
  /** Every attack of a full attack, main hand first. */
  attacks: number[];
  /** Why neither hand can attack right now. */
  blocked?: string;
  rows: { label: string; main: number; off: number }[];
}

export interface WeaponEffect {
  stat: 'attack' | 'damage';
  value: number;
  bonusType?: TypedValue['bonusType'];
  weapon?: string;
  group?: WeaponGroup;
}

export interface WeaponSubstitute extends Substitute {
  target: 'attack' | 'damage';
  modifier: number;
  weapon?: string;
  attack?: 'melee' | 'thrown' | 'ranged';
  oneHanded?: true;
}

export interface TransferredEnhancement { value: number; label: string; end: 0 | 1 }

/** Damage dice one size larger for a Medium weapon: Pathfinder Core Rulebook Table 6-5 (Large column), then the damage dice progression. */
const largeDice: Record<string, string> = {
  '1d2': '1d3', '1d3': '1d4', '1d4': '1d6', '1d6': '1d8', '1d8': '2d6', '1d10': '2d8', '1d12': '3d6',
  '2d4': '2d6', '2d6': '3d6', '2d8': '3d8', '2d10': '4d8', '3d6': '4d6',
};
/** The dice one size larger, or undefined when the table has no row. A Small weapon steps up to its own Medium dice. */
export function oneSizeLarger(weapon: { damage: Weapon['damage'] }, size: 'small' | 'medium', dice: string): string | undefined {
  if (size === 'small') return weapon.damage?.medium;
  return largeDice[dice];
}
const sizeUpNote = 'One size larger: adjust the dice by hand';

export interface WeaponLineInput {
  catalog: Catalog;
  inventory: Inventory | undefined;
  size: 'small' | 'medium';
  strength: number | null;
  dexterity: number | null;
  melee: number | null;
  ranged: number | null;
  shield?: Shield;
  iterativeAttacks: number[];
  effects: WeaponEffect[];
  substitutes?: readonly WeaponSubstitute[];
  criticalWeapons: ReadonlySet<string>;
  gunTraining?: ReadonlySet<string>;
  /** Total of damage conditionals that always apply. */
  alwaysDamage: number;
  alwaysMeleeDamage: number;
  finesse: boolean;
  proficiency: ProficiencyContext;
  /** Present when the character fights with Improved Unarmed Strike. */
  unarmed?: { damage?: string };
  /** Class, race and alignment for the wielder variants of specific weapons. */
  wielder?: Wielder;
  /** Racial natural attacks, such as the tengu's bite. */
  natural?: Extract<Effect, { kind: 'natural-attack' }>[];
  /** The character has Improved Shield Bash, so a bash keeps the shield's AC bonus. */
  improvedShieldBash?: boolean;
  /** Double Slice: the off hand adds full Strength to damage. */
  doubleSlice?: boolean;
  /** Two-Handed Thrower: a weapon thrown from two hands adds 1½ × Strength. */
  twoHandedThrower?: boolean;
  /** Shield Master: a shield bash has no two-weapon penalty and adds the shield's enhancement. */
  shieldMaster?: boolean;
  /** Feature states that are on, for properties such as Furious. */
  states?: ReadonlySet<string>;
  /** Enhancement a Defending or Guardian power moved off a weapon, by inventory entry key. */
  transferred?: ReadonlyMap<string, TransferredEnhancement>;
  /** The wielder's Strength score, for weapons with a Strength minimum. */
  strengthScore?: number;
  /** The highest enhancement bonus that worn items give unarmed strikes and natural attacks. */
  strikeEnhancement?: { value: number; source: string; perRound?: true };
  /** Combat view only: carried weapons, option damage, blocked reasons, ammunition and the two-weapon card. */
  combat?: {
    bab: number;
    feats: ReadonlySet<string>;
    options: TableSession['options'];
    optionContext: OptionContext;
    flags: ReadonlySet<CombatFlag>;
    includeCarried: boolean;
    freeAmmo: boolean;
    /** The rider is mounted. */
    mounted: boolean;
    mightyCharge: boolean;
    supremeCharge: boolean;
    /** Attack modifiers from features, feats and session effects. */
    attackParts: { melee: ModifierPart[]; ranged: ModifierPart[] };
    /** Damage modifiers that always apply, with their sources. */
    damageParts: ModifierPart[];
    meleeDamageParts: ModifierPart[];
    /** Armor and shield penalties already inside `melee` and `ranged`. */
    attackPenalty: number;
    abilityLabels: { str: string; dex: string };
    /** Session counters, such as spent razor-sharp edges. */
    spentUses?: Record<string, number>;
  };
}

const signed = (value: number) => value < 0 ? `-${-value}` : `+${value}`;

export function criticalText(weapon: Weapon, doubled = false, broken = false) {
  if (!weapon.critical) return '—';
  if (broken) return '×2';
  const { multiplier, secondMultiplier } = weapon.critical;
  const threat = doubled ? 21 - 2 * (21 - weapon.critical.threat) : weapon.critical.threat;
  const times = `×${multiplier}${secondMultiplier ? `/×${secondMultiplier}` : ''}`;
  return threat < 20 ? `${threat}–20/${times}` : times;
}

interface StrengthRules { doubleSlice?: boolean; thrower?: boolean }
function strengthDamage(weapon: Weapon, mode: 'melee' | 'thrown' | 'ranged', grip: NonNullable<InventoryEntry['grip']>,
  strength: number, rating = 0, rules: StrengthRules = {}) {
  if (weapon.strength === 'none') return 0;
  if (weapon.strength === 'penalty') return Math.min(0, strength);
  if (weapon.strength === 'composite') return strength > 0 ? Math.min(strength, rating) : strength;
  if (strength <= 0) return strength;
  if (grip === 'off') return rules.doubleSlice ? strength : Math.floor(strength / 2);
  const light = weapon.category === 'light' || weapon.category === 'unarmed';
  if (grip === 'two-handed' && (mode === 'melee' || (mode === 'thrown' && rules.thrower)) && !light && !weapon.oneHandedStrength) return Math.floor(strength * 3 / 2);
  return strength;
}

const strengthLabel = (weapon: Weapon, mode: 'melee' | 'thrown' | 'ranged', grip: NonNullable<InventoryEntry['grip']>, strength: number, rules: StrengthRules = {}) => {
  if (weapon.strength === 'none') return 'Str (none)';
  if (weapon.strength === 'penalty') return 'Str (penalty only)';
  if (weapon.strength === 'composite') return 'Str (composite rating)';
  if (strength <= 0) return 'Str';
  if (grip === 'off') return rules.doubleSlice ? 'Str (Double Slice)' : 'Str ×½ (off hand)';
  const light = weapon.category === 'light' || weapon.category === 'unarmed';
  if (grip === 'two-handed' && mode === 'thrown' && rules.thrower && !light) return 'Str ×1.5 (Two-Handed Thrower)';
  return grip === 'two-handed' && mode === 'melee' && !light && !weapon.oneHandedStrength ? 'Str ×1.5' : 'Str';
};
const isLight = (weapon: Weapon) => weapon.category === 'light' || weapon.category === 'unarmed';

export interface WeaponView { lines: WeaponLine[]; twoWeapon?: TwoWeapon }

/** One action line under a weapon: the weapon's numbers with the action's changes, and notes. */
function lineAction(option: CombatOption, line: WeaponLine, ctx: OptionContext): LineAction[] {
  const action = option.action!;
  const number = (amount: Amount) => evaluateScale(amount, {
    level: ctx.totalLevel, totalLevel: ctx.totalLevel, bab: ctx.bab, casterLevel: ctx.casterLevel, classLevels: ctx.classLevels, modifiers: ctx.modifiers,
  }) ?? 0;
  const text = (dice: string, bonus: number) => bonus ? `${dice}${signed(bonus)}` : dice;
  const notes = [...option.notes ?? []];
  if (action.kind === 'note') {
    return [{ id: option.id, name: option.name, note: notes.map((note) => note.replaceAll('{hit}', signed(line.hit))).join('. '), breakdown: { attack: [], damage: [] } }];
  }
  if (action.kind === 'vital-strike') {
    const match = /^(\d+)d(\d+)$/.exec(line.dice);
    if (!match) return [];
    const bonus = dieBonus(ctx, option.id, action.dice);
    if (bonus.value && bonus.confirm) notes.push(`+${bonus.value} to confirm critical hits`);
    return [{
      id: option.id, name: option.name, attack: line.hit,
      damage: text(`${Number(match[1]) * action.dice}d${match[2]}`, line.damageBonus + bonus.value),
      note: ["Extra dice aren't multiplied on a critical hit", ...notes].filter(Boolean).join('. '),
      breakdown: {
        attack: line.breakdown.attack,
        damage: [...line.breakdown.damage, ...(bonus.value ? [{ label: 'Devastating Strike', value: bonus.value }] : [])],
      },
    }];
  }
  const attack = action.attack === undefined ? 0 : number(action.attack);
  const damage = action.damage === undefined ? 0 : number(action.damage);
  let damageParts = [...line.breakdown.damage];
  let extra = damage;
  if (action.strength !== undefined) {
    // The Strength part is the first damage part; the action replaces its multiplier.
    const first = damageParts[0];
    const modifier = ctx.modifiers.str ?? 0;
    const value = modifier > 0 ? Math.floor(modifier * action.strength) : modifier;
    if (first) {
      damageParts[0] = { label: `Str ×${action.strength} (${option.name})`, value };
      extra += value - first.value;
    }
  }
  if (damage) damageParts = [...damageParts, { label: option.name, value: damage }];
  return [{
    id: option.id, name: option.name, attack: line.hit + attack,
    damage: line.dice === '—' ? '—' : text(line.dice, line.damageBonus + extra), note: notes.join('. ') || undefined,
    breakdown: { attack: [...line.breakdown.attack, ...(attack ? [{ label: option.name, value: attack }] : [])], damage: damageParts },
  }];
}

export function buildWeaponView(input: WeaponLineInput): WeaponView {
  const { catalog, size, strength, dexterity, iterativeAttacks } = input;
  if (strength === null || dexterity === null || input.melee === null || input.ranged === null || !iterativeAttacks.length) return { lines: [] };
  const combat = input.combat;
  const offHandBusy = Boolean(input.shield) || input.inventory?.entries.some(({ location, grip }) =>
    location === 'equipped' && grip === 'off');
  const lines: WeaponLine[] = [];
  const effectTotal = (weapon: Weapon, stat: WeaponEffect['stat'], weaponGroups: readonly WeaponGroup[] = weapon.groups) => {
    const own = stack(input.effects.filter((effect) => effect.stat === stat && effect.weapon === staffWeaponType(weapon)));
    const groups = weaponGroups.map((group) => stack(input.effects.filter((effect) => effect.stat === stat && effect.group === group)));
    return own + Math.max(0, ...groups);
  };
  const ammoLine = (weapon: Weapon) => {
    if (!weapon.ammo || !combat) return undefined;
    const compatible = catalog.items.filter((item) => item.type === 'ammunition' && (item.id === weapon.ammo || item.countsAs === weapon.ammo));
    const base = compatible.find(({ id }) => id === weapon.ammo);
    let quantity = 0;
    for (const entry of input.inventory?.entries ?? []) {
      if (entry.location === 'stored') continue;
      const item = compatible.find(({ id }) => id === entry.itemId);
      if (item && !(combat.freeAmmo && isBasicAmmo(entry, item))) quantity += entry.quantity;
    }
    const free = combat.freeAmmo && quantity === 0 && base && isBasicAmmo({}, base);
    return { name: base?.name ?? weapon.ammo, quantity: free ? 'free' as const : quantity };
  };
  const blockedReason = (weapon: Weapon, grip: NonNullable<InventoryEntry['grip']>, mode: 'melee' | 'thrown' | 'ranged') => {
    if (!combat) return undefined;
    const refusing = activeOptions(combat, combat.optionContext).find(({ noAttacks }) => noAttacks);
    if (refusing) return `No attacks during ${refusing.name.toLowerCase()}`;
    if (combat.flags.has('no-actions')) return 'No actions while stunned';
    if (combat.flags.has('no-two-hands') && (grip === 'two-handed' || (mode === 'ranged' && weapon.hands === 2))) {
      return "Can't use two hands while grappled";
    }
    if (combat.flags.has('prone') && mode === 'ranged' && weapon.groups.includes('bows')) return "Can't shoot a bow while prone";
    return undefined;
  };
  /** One weapon's line. `damageGrip` is the grip that decides Strength damage. */
  const make = (key: string, weapon: Weapon, entry: Pick<InventoryEntry, 'size' | 'strengthRating' | 'broken' | 'breakCause' | 'grip'> & Partial<CustomEntry>,
    grip: NonNullable<InventoryEntry['grip']>, mode: 'melee' | 'thrown' | 'ranged', inHand: boolean,
    unarmed?: { damage?: string }, damageGrip: NonNullable<InventoryEntry['grip']> = grip, stubProficient?: boolean, shieldEnhancement = 0): WeaponLine => {
    const notes: string[] = [];
    // An amentum lengthens a javelin's range, but winding it is a martial skill.
    const amentum = Boolean(entry.amentum && weapon.id === 'javelin');
    const attackParts: BreakdownPart[] = [];
    const damageParts: BreakdownPart[] = [];
    const custom = unarmed ? undefined : weaponCustom(catalog, weapon, { ...entry, itemId: weapon.id }, input.wielder);
    // Furious: an enhancement bonus that is higher while its state is on, up to +5.
    const lineEnhancement = (end: 0 | 1) => {
      const base = custom?.enhancement[end];
      if (base === undefined) return undefined;
      const boost = (custom?.abilities[end] ?? []).reduce((best, { weapon: property }) =>
        property?.enhancementWhen && input.states?.has(property.enhancementWhen.state) ? Math.max(best, property.enhancementWhen.value) : best, 0);
      return boost ? Math.min(5, base + boost) : base;
    };
    // Defending and Guardian: the moved enhancement leaves the lines of the end that holds the property.
    const moved = input.transferred?.get(key.split(':')[0]!);
    const movedAt = (end: 0 | 1) => moved && moved.end === end ? moved.value : 0;
    const strike = (key === 'unarmed-strike' || key.startsWith('natural-')) ? input.strikeEnhancement : undefined;
    const groups = custom?.groups ?? weapon.groups;
    const special = custom?.special ?? weapon.special;
    // Enhancement and masterwork attack bonuses do not stack; the higher applies.
    const endBonus = (enhancement: number) => Math.max(enhancement, custom?.masterwork ? 1 : 0);
    const eligible = weapon.category === 'light' || weapon.category === 'unarmed' || weapon.finesse;
    const finesse = mode === 'melee' && input.finesse && eligible && entry.size === size;
    const matching = input.substitutes?.filter((sub) => (!sub.weapon || sub.weapon === staffWeaponType(weapon))
      && (!sub.attack || sub.attack === mode)
      && (!sub.oneHanded || (grip === 'main' && (entry.grip ?? grip) === 'main' && !offHandBusy))) ?? [];
    const ordinaryAttack: AbilityId = mode !== 'melee' || (finesse && dexterity > strength) ? 'dex' : 'str';
    const ordinaryAttackModifier = ordinaryAttack === 'dex' ? dexterity : strength;
    const attackChoice = chooseAbilityValue({ ability: ordinaryAttack, modifier: ordinaryAttackModifier },
      matching.filter(({ target }) => target === 'attack'));
    const attackDelta = (attackChoice.modifier ?? ordinaryAttackModifier) - ordinaryAttackModifier;
    const sheetParts = combat ? (mode === 'melee' ? combat.attackParts.melee : combat.attackParts.ranged) : [];
    const finesseDelta = finesse ? Math.max(strength, dexterity) - strength + (input.shield?.checkPenalty ?? 0) : 0;
    const base = (mode === 'melee' ? input.melee : input.ranged)! + finesseDelta + attackDelta;
    const enhancementBonus = endBonus(lineEnhancement(0) ?? 0);
    let total = base + effectTotal(weapon, 'attack', groups) + enhancementBonus - movedAt(0) + (strike?.value ?? 0);
    if (combat) {
      const usesDex = mode !== 'melee';
      attackParts.push({ label: 'Base attack bonus', value: combat.bab });
      attackParts.push({ label: usesDex ? combat.abilityLabels.dex : combat.abilityLabels.str, value: usesDex ? dexterity : strength });
      if (finesseDelta) attackParts.push({ label: 'Weapon Finesse (Dex instead of Str)', value: finesseDelta });
      if (attackDelta) {
        attackParts.push({
          label: `${attackChoice.source} (${abilityAbbr(attackChoice.ability)} instead of ${abilityAbbr(ordinaryAttack)})`,
          value: attackDelta,
        });
      }
      if (size === 'small') attackParts.push({ label: 'Small size', value: 1 });
      for (const part of sheetParts) {
        attackParts.push({ label: `${part.source}${part.bonusType !== 'untyped' ? ` (${part.bonusType})` : ''}`, value: part.ignored ? 0 : part.value, ...(part.ignored ? { ignored: true as const } : {}) });
      }
      if (combat.attackPenalty) attackParts.push({ label: 'Armor or shield without proficiency', value: combat.attackPenalty });
      const weaponBonus = effectTotal(weapon, 'attack', groups);
      if (weaponBonus) attackParts.push({ label: 'Weapon bonus', value: weaponBonus });
      if (enhancementBonus) attackParts.push({ label: custom?.enhancement[0] ? 'Enhancement' : 'Masterwork', value: enhancementBonus });
      if (movedAt(0)) attackParts.push({ label: moved!.label, value: -movedAt(0) });
      if (strike) attackParts.push({ label: `Enhancement (${strike.source})`, value: strike.value });
      if (weapon.attackModifier) attackParts.push({ label: 'Weapon', value: weapon.attackModifier });
    }
    total += weapon.attackModifier ?? 0;
    if (shieldEnhancement) {
      total += shieldEnhancement;
      if (combat) attackParts.push({ label: 'Shield enhancement', value: shieldEnhancement });
    }
    const proficient = stubProficient ?? (amentum ? Boolean(input.proficiency.proficiencies?.has('martial-weapons'))
      : Boolean(unarmed) || isEntryProficient(catalog, weapon, entry, input.proficiency));
    if (!proficient) {
      const penalty = -4 + (input.proficiency.nonproficiencyReductions?.get(staffWeaponType(weapon)) ?? 0);
      total += penalty;
      notes.push('Not proficient');
      attackParts.push({ label: 'Not proficient', value: penalty });
    }
    if (entry.broken) {
      total -= 2;
      notes.push('Broken');
      attackParts.push({ label: 'Broken', value: -2 });
    }
    if (entry.size !== size) {
      total -= 2;
      notes.push('Wrong size (-2)');
      attackParts.push({ label: 'Wrong size', value: -2 });
    }
    const minimum = weapon.strengthMinimum?.[entry.size];
    if (minimum !== undefined && input.strengthScore !== undefined && input.strengthScore < minimum) {
      total -= 2;
      notes.push(`Strength below ${minimum}`);
      attackParts.push({ label: `Strength below ${minimum}`, value: -2 });
    }
    const adaptive = weapon.strength === 'composite' && custom?.adaptive;
    if (!adaptive && weapon.strength === 'composite' && (entry.strengthRating ?? 0) > strength) {
      total -= 2;
      notes.push('Strength below bow rating (-2)');
      attackParts.push({ label: 'Strength below bow rating', value: -2 });
    }
    if (special.includes('nonlethal') && !unarmed) notes.push('Nonlethal');
    // A tactically adapted quality joins the line's special qualities.
    for (const quality of special.filter((value) => !weapon.special.includes(value) && value !== 'nonlethal')) {
      notes.push(quality[0]!.toUpperCase() + quality.slice(1));
    }
    if (amentum) notes.push('Winding the amentum takes a full-round action');
    const second = lineEnhancement(1);
    const firstBonus = enhancementBonus - movedAt(0);
    const otherBonus = second === undefined ? 0 : endBonus(second) - movedAt(1);
    if (second !== undefined && otherBonus !== firstBonus) {
      notes.push(`Other end: ${signed(total + otherBonus - firstBonus)}`);
    }
    for (const tag of custom?.tags ?? []) notes.push(tag);
    const materialDamage = custom?.materialDamage;
    if (materialDamage) notes.push(materialDamage.note);
    notes.push(...(custom?.notes ?? []), ...weapon.lineNotes ?? []);
    if (strike?.perRound) {
      const perRound = combat ? 1 + Number(combat.bab >= 6) + Number(combat.bab >= 11) + Number(combat.bab >= 16) : iterativeAttacks.length;
      notes.push(`${strike.source}: ${perRound} attacks per round`);
    }
    for (const text of custom?.critical ?? []) notes.push(text);
    const mountedCharge = combat?.mounted && combat.options?.charge && mode === 'melee';
    const enhancedCharge = combat?.feats.has('spirited-charge') || combat?.supremeCharge;
    const multiplier: 2 | 3 | undefined = mountedCharge
      ? weapon.id === 'lance' ? (enhancedCharge ? 3 : 2) : enhancedCharge ? 2 : undefined : undefined;
    if (multiplier) notes.push(`Mounted charge: ×${multiplier} damage`);

    const rating = adaptive ? Math.max(0, strength) : entry.strengthRating;
    const rules: StrengthRules = { doubleSlice: Boolean(input.doubleSlice) && !key.startsWith('natural-'), thrower: Boolean(input.twoHandedThrower) };
    const ordinaryDamage = strengthDamage(weapon, mode, damageGrip, strength, rating, rules);
    const damageSubstitutes = weapon.strength === 'full' && mode !== 'ranged'
      ? matching.filter(({ target }) => target === 'damage').map((sub) => ({
        ...sub, replacePriority: sub.modifier, modifier: strengthDamage(weapon, mode, damageGrip, sub.modifier, rating, rules),
      })) : [];
    const damageChoice = chooseAbilityValue({ ability: 'str', modifier: ordinaryDamage }, damageSubstitutes);
    const strengthPart = damageChoice.modifier ?? ordinaryDamage;
    const optionResult = combat ? optionDamage(combat, combat.optionContext, mode, damageGrip, isLight(weapon)) : { value: 0, parts: [] };
    const optionPart = optionResult.value;
    const weaponDamage = effectTotal(weapon, 'damage', groups);
    // Razor-sharp: +1 damage for 3 + BAB attacks a day, counted in the combat view.
    const entryKey = key.split(':')[0]!;
    const razorMax = combat ? 3 + combat.bab : 0;
    const razor = custom?.razor && combat ? { key: `razor-sharp:${entryKey}`, max: razorMax,
      left: Math.max(0, razorMax - (combat.spentUses?.[`razor-sharp:${entryKey}`] ?? 0)) } : undefined;
    const razorDamage = custom?.razor && (!razor || razor.left > 0) ? 1 : 0;
    if (custom?.razor && !combat) notes.push('Razor-sharp: 3 + BAB attacks a day');
    if (razor && !razor.left) notes.push('Edge dulled: whet it after rest.');
    const brokenDamage = entry.broken ? -2 : 0;
    const sheetDamage = mode === 'melee' ? input.alwaysMeleeDamage : input.alwaysDamage;
    const trained = Boolean(mode === 'ranged' && weapon.firearm && input.gunTraining?.has(weapon.id));
    const trainingDamage = trained ? dexterity : 0;
    const flat = strengthPart + weaponDamage + sheetDamage + (materialDamage?.value ?? 0) + optionPart + brokenDamage + trainingDamage + razorDamage + shieldEnhancement;
    if (combat) {
      const label = damageChoice.source
        ? `${abilityAbbr(damageChoice.ability)} (${damageChoice.source})`
        : strengthLabel(weapon, mode, damageGrip, strength, rules);
      damageParts.push({ label, value: strengthPart });
      damageParts.push(...optionResult.parts);
      if (shieldEnhancement) damageParts.push({ label: 'Shield enhancement', value: shieldEnhancement });
      for (const part of mode === 'melee' ? combat.meleeDamageParts : combat.damageParts) {
        damageParts.push({ label: part.source, value: part.ignored ? 0 : part.value, ...(part.ignored ? { ignored: true as const } : {}) });
      }
      if (weaponDamage) damageParts.push({ label: 'Weapon bonus', value: weaponDamage });
      if (materialDamage) damageParts.push({ label: materialDamage.label, value: materialDamage.value });
      if (brokenDamage) damageParts.push({ label: 'Broken', value: brokenDamage });
      if (razorDamage) damageParts.push({ label: 'Razor-sharp', value: razorDamage });
    }
    if (trained) damageParts.push({ label: 'Gun Training (Dexterity)', value: trainingDamage });
    const noDamage = weapon.fixed?.noDamage;
    if (noDamage) notes.push('No hit point damage');
    // Impact: the dice of the end that holds it step up one size.
    const larger = (die: string | undefined, end: 0 | 1, pair: Weapon['damage'] | undefined) => {
      if (!die || !(custom?.abilities[end] ?? []).some(({ weapon: property }) => property?.sizeUp)) return die;
      const up = oneSizeLarger({ damage: pair ?? null }, entry.size, die);
      if (up === undefined && !notes.includes(sizeUpNote)) notes.push(sizeUpNote);
      return up ?? die;
    };
    const dice = noDamage ? undefined : larger(unarmed?.damage ?? weapon.damage?.[entry.size], 0, weapon.damage);
    const secondDice = larger(weapon.secondDamage?.[entry.size], 1, weapon.secondDamage);
    const text = (die: string, enhancement: number, extra: string[]) => {
      const bonus = flat + enhancement;
      return `${bonus ? `${die}${signed(bonus)}` : die}${extra.map((part) => ` plus ${part}`).join('')}`;
    };
    const raised = lineEnhancement(0) ?? 0;
    const enhancement = raised - movedAt(0) + (strike?.value ?? 0);
    if (combat && raised) damageParts.push({ label: 'Enhancement', value: raised });
    if (combat && movedAt(0)) damageParts.push({ label: moved!.label, value: -movedAt(0) });
    if (combat && strike) damageParts.push({ label: `Enhancement (${strike.source})`, value: strike.value });
    const iteratives = iterativeAttacks.map((value) => total - iterativeAttacks[0]! + value);
    const extraAttacks = [
      ...(combat?.flags.has('extra-attack') ? [total] : []),
      ...(combat ? activeOptions(combat, combat.optionContext).flatMap(({ extraAttacks }) =>
        extraAttacks && extraAttacks.attacks === mode && (!extraAttacks.weapon || extraAttacks.weapon === weapon.id)
          ? Array.from({ length: extraAttacks.count }, () => total) : []) : []),
      ...(custom?.speed ? [total] : []),
    ];
    const ammo = weapon.firearm ? undefined : ammoLine(weapon);
    const firearm = weapon.firearm
      ? firearmLine(catalog, weapon, entry, input.inventory, proficient, combat?.feats ?? new Set<string>(), custom?.misfire ?? 0, trained) : undefined;
    // Furious Focus: the first attack of a two-handed melee weapon ignores Power Attack's penalty.
    const refund = combat && mode === 'melee' && grip === 'two-handed' ? firstAttackRefund(combat, combat.optionContext) : undefined;
    const attackList = [...extraAttacks, ...iteratives];
    if (refund && attackList.length) {
      attackList[0] = attackList[0]! + refund.value;
      attackParts.push({ label: `${refund.source} (first attack)`, value: refund.value });
    }
    return {
      key, name: key.endsWith(':thrown') ? `${customName(catalog, { ...entry, itemId: weapon.id })} (thrown)`
        : custom ? customName(catalog, { ...entry, itemId: weapon.id }) : weapon.name,
      attacks: attackList,
      damage: dice === undefined ? '—' : secondDice
        ? `${text(dice, enhancement, custom?.damage[0] ?? [])}/${text(secondDice, (lineEnhancement(1) ?? 0) - movedAt(1), custom?.damage[1] ?? [])}`
        : text(dice, enhancement, custom?.damage[0] ?? []),
      critical: criticalText(weapon, input.criticalWeapons.has(staffWeaponType(weapon)) || Boolean(custom?.keen)
        || Boolean(mountedCharge && combat?.mightyCharge), Boolean(entry.broken)),
      notes, hit: total + (refund?.value ?? 0), dice: dice ?? '—', damageBonus: noDamage ? 0 : flat + enhancement, inHand, grip, kind: mode,
      category: weapon.category, damageType: weapon.damageType,
      ...(amentum ? { range: 50 } : weapon.range ?? custom?.range ? { range: weapon.range ?? custom?.range } : {}),
      ...(multiplier ? { multiplier } : {}),
      ...(blockedReason(weapon, grip, mode) ? { blocked: blockedReason(weapon, grip, mode) } : {}),
      breakdown: { attack: attackParts, damage: noDamage ? [] : damageParts }, ...(ammo ? { ammo } : {}), ...(firearm ? { firearm } : {}),
      ...(razor ? { razor } : {}), groups, weaponId: unarmed && !key.startsWith('natural-') && key === 'unarmed-strike' ? 'unarmed-strike' : weapon.id,
    };
  };

  /** The melee half of a combination firearm, which shares the entry's customization, grip and broken state. */
  const meleeLine = (entry: InventoryEntry, weapon: Weapon, grip: NonNullable<InventoryEntry['grip']>, inHand: boolean): WeaponLine | undefined => {
    const id = weapon.firearm?.melee;
    const melee = id ? catalog.items.find((candidate) => candidate.id === id) : undefined;
    if (melee?.type !== 'weapon') return undefined;
    const line = make(`${entry.key}:melee`, melee, entry, grip, 'melee', inHand);
    return { ...line, name: `${customName(catalog, entry)} (${melee.name.toLowerCase()})` };
  };

  /** Two-Handed Thrower: a weapon held in two hands, or a two-handed weapon, adds 1½ × Strength when thrown. */
  const thrownGrip = (entry: Pick<InventoryEntry, 'grip'>, weapon: Weapon): NonNullable<InventoryEntry['grip']> =>
    input.twoHandedThrower && (entry.grip === 'two-handed' || weapon.category === 'two-handed') ? 'two-handed' : 'main';
  const equipped = equippedWeapons(input.inventory, catalog);
  for (const { entry, weapon } of equipped) {
    const mode = weapon.category === 'ranged' ? 'ranged' : 'melee';
    // In the combat view an off-hand weapon shows its numbers as if it were wielded alone.
    lines.push(make(entry.key, weapon, entry, entry.grip!, mode, true, undefined, combat && entry.grip === 'off' ? 'main' : entry.grip!));
    const throwing = weapon.category !== 'ranged' && (weapon.range || weaponCustom(catalog, weapon, entry, input.wielder).throwing);
    if (throwing) lines.push(make(`${entry.key}:thrown`, weapon, entry, 'main', 'thrown', true, undefined, thrownGrip(entry, weapon)));
    const melee = meleeLine(entry, weapon, entry.grip!, true);
    if (melee) lines.push(melee);
  }
  if (input.unarmed) lines.push(make('unarmed-strike', unarmedStrike, { size, strengthRating: undefined }, 'main', 'melee', true, input.unarmed));
  // A natural attack is primary: 1½ × Str when it is the only one and no weapon is wielded. While a manufactured weapon is
  // wielded it is secondary at −5 with ½ × Str. Natural attacks get no iterative attacks.
  // Weapons worn on the body attack without a hand. Head and feet weapons work like an off-hand weapon beside a wielded one;
  // a tail weapon follows the natural attack rule.
  const wornWeapons = (input.inventory?.entries ?? []).flatMap((entry) => {
    if (entry.location !== 'equipped' || !entry.worn) return [];
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    return item?.type === 'weapon' && item.wornAttack ? [{ entry, weapon: item }] : [];
  });
  const tails = wornWeapons.filter(({ weapon }) => weapon.wornAttack === 'tail').length;
  const natural = input.natural ?? [];
  // Worn tail weapons count as natural attacks too.
  const soleNaturalAttack = natural.reduce((sum, attack) => sum + (attack.count ?? 1), 0) + tails === 1;
  const wielding = equipped.length > 0;
  for (const attack of natural) {
    const weapon: Weapon = {
      id: `natural-${attack.id}`, name: attack.name, type: 'weapon', price: 0, weight: 0, proficiency: 'simple', category: 'one-handed',
      damage: attack.damage, critical: { threat: 20, multiplier: 2 }, damageType: attack.damageType, special: [], hands: 1,
      strength: 'full', groups: ['natural'], made: [], finesse: true,
    };
    const damageGrip = wielding ? 'off' as const : soleNaturalAttack ? 'two-handed' as const : 'main' as const;
    // Passing `unarmed` keeps the stub out of weapon customization and proficiency: natural attacks are always proficient.
    const line = make(`natural-${attack.id}`, weapon, { size, strengthRating: undefined }, 'main', 'melee', true, {}, damageGrip);
    const secondary = wielding ? -5 : 0;
    const hit = line.hit + secondary;
    const label = (part: BreakdownPart) => part.label === strengthLabel(weapon, 'melee', damageGrip, strength)
      ? { ...part, label: damageGrip === 'off' ? 'Str ×½ (secondary)' : damageGrip === 'two-handed' ? 'Str ×1.5 (sole natural attack)' : 'Str' } : part;
    lines.push({
      ...line, category: 'light', hit, attacks: Array.from({ length: attack.count ?? 1 }, () => hit),
      notes: [...line.notes, ...(wielding ? ['Secondary while wielding weapons'] : [])],
      breakdown: {
        attack: [...line.breakdown.attack, ...(secondary ? [{ label: 'Secondary natural attack', value: secondary }] : [])],
        damage: line.breakdown.damage.map(label),
      },
    });
  }
  for (const { entry, weapon } of wornWeapons) {
    if (weapon.wornAttack !== 'tail') {
      lines.push(make(entry.key, weapon, entry, 'main', 'melee', true, undefined, wielding ? 'off' : 'main'));
      continue;
    }
    const damageGrip = wielding ? 'off' as const : soleNaturalAttack ? 'two-handed' as const : 'main' as const;
    // Counted as one-handed so a sole tail attack adds 1½ × Str, like a natural attack.
    const asNatural: Weapon = { ...weapon, category: 'one-handed', finesse: true };
    const line = make(entry.key, asNatural, entry, 'main', 'melee', true, undefined, damageGrip);
    const secondary = wielding ? -5 : 0;
    const label = (part: BreakdownPart) => part.label === strengthLabel(asNatural, 'melee', damageGrip, strength)
      ? { ...part, label: damageGrip === 'off' ? 'Str ×½ (secondary)' : damageGrip === 'two-handed' ? 'Str ×1.5 (sole natural attack)' : 'Str' } : part;
    lines.push({
      ...line, category: weapon.category, hit: line.hit + secondary, attacks: [line.hit + secondary],
      notes: [...line.notes, ...(wielding ? ['Secondary while wielding weapons'] : [])],
      breakdown: {
        attack: [...line.breakdown.attack, ...(secondary ? [{ label: 'Secondary natural attack', value: secondary }] : [])],
        damage: line.breakdown.damage.map(label),
      },
    });
  }

  // Shield bashes, armor spikes and a throwing shield are weapons without an inventory entry of their own. Beside a main-hand
  // melee weapon the bash or spikes are the off-hand weapon. The shield's or armor's enhancement never applies.
  const mainMelee = equipped.some(({ entry, weapon }) => entry.grip === 'main' && weapon.category !== 'ranged');
  const stubGrip = mainMelee ? 'off' as const : 'main' as const;
  const martial = Boolean(input.proficiency.proficiencies?.has('martial-weapons'));
  const stub = (fields: Pick<Weapon, 'id' | 'name' | 'category' | 'damage' | 'damageType' | 'groups'> & Partial<Weapon>): Weapon => ({
    type: 'weapon', price: 0, weight: 0, proficiency: 'martial', critical: { threat: 20, multiplier: 2 }, special: [], hands: 1,
    strength: 'full', made: [], ...fields,
  });
  const offStubs: { line: WeaponLine; light: boolean }[] = [];
  for (const entry of input.inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    const modification = modificationOf(catalog, entry.modification);
    const razored = item?.type === 'armor' && Boolean(modification?.armor?.spikes);
    const spiked = Boolean(entry.spikes || razored || (item?.type === 'armor' && item.builtInSpikes)
      || (item?.type === 'armor' || item?.type === 'shield' ? item.fixed?.spikes : false));
    if (item?.type === 'shield' && item.bash) {
      const { bash } = item;
      const spikedBash = spiked && bash.spiked;
      const profile = item.id === 'klar' ? 'klar' : `${bash.category === 'light' ? 'light' : 'heavy'}${spikedBash ? '-spiked' : ''}-shield`;
      // Bashing: the bash deals its dice one size larger and counts as at least a +1 weapon.
      const properties = endsOf(catalog, forWielder(item, entry, input.wielder), item)[0]!.abilities.flatMap(({ weapon: property }) => property ? [property] : []);
      const sizeUp = properties.some((property) => property.sizeUp);
      const bashEnhancement = Math.max(0, ...properties.map((property) => property.bashEnhancement ?? 0));
      const printed = spikedBash ? bash.spiked! : bash.damage;
      const larger = sizeUp ? oneSizeLarger({ damage: printed }, entry.size, printed[entry.size]) : undefined;
      const weapon = stub({
        id: profile, name: spikedBash ? 'Spiked shield bash' : 'Shield bash', category: bash.category,
        damage: larger ? { ...printed, [entry.size]: larger } : printed, damageType: spikedBash ? 'P' : bash.damageType, groups: bash.groups,
      });
      // A bash with its own weapon, such as the dwarven war-shield, needs that weapon's proficiency.
      const bashProficient = bash.weapon ? isWeaponProficient(catalog, bash.weapon, input.proficiency)
        : martial || isWeaponProficient(catalog, profile, input.proficiency);
      const enhancement = Math.max(bashEnhancement, input.shieldMaster && stubGrip === 'off' ? entry.enhancement ?? 0 : 0);
      const line = make('shield-bash', weapon, { size: entry.size, strengthRating: undefined }, stubGrip, 'melee', true, {}, stubGrip, bashProficient, enhancement);
      if (sizeUp && !larger) line.notes.push(sizeUpNote);
      for (const quality of bash.special ?? []) line.notes.push(quality[0]!.toUpperCase() + quality.slice(1));
      line.notes.push(input.improvedShieldBash ? "Keeps the shield's AC bonus (Improved Shield Bash)" : "Loses the shield's AC bonus until your next turn");
      lines.push(line);
      offStubs.unshift({ line, light: bash.category === 'light' });
      if (entry.throwing) {
        const thrown = stub({
          id: 'throwing-shield', name: 'Thrown shield', proficiency: 'exotic', category: bash.category, damage: { small: '1d4', medium: '1d6' },
          damageType: 'B', range: 20, groups: ['thrown'],
        });
        lines.push(make('thrown-shield', thrown, { size: entry.size, strengthRating: undefined }, 'main', 'thrown', true, {}, 'main',
          isWeaponProficient(catalog, 'throwing-shield', input.proficiency)));
      }
    }
    if (item?.type === 'armor' && spiked) {
      const weapon = stub({
        id: 'spiked-armor', name: 'Armor spikes', category: 'light', damage: { small: '1d4', medium: '1d6' }, damageType: 'P', groups: ['close'],
      });
      const line = make('armor-spikes', weapon, { size: entry.size, strengthRating: undefined }, stubGrip, 'melee', true, {}, stubGrip,
        martial || isWeaponProficient(catalog, 'spiked-armor', input.proficiency));
      line.notes.push('Also deals damage on a successful grapple');
      // Razored armor counts as masterwork armor spikes.
      if (razored) {
        line.hit += 1;
        line.attacks = line.attacks.map((value) => value + 1);
        line.breakdown.attack.push({ label: 'Masterwork', value: 1 });
      }
      lines.push(line);
      offStubs.push({ line, light: true });
    }
  }
  {
    // Weapons that are carried count like equipped ones: they are swapped in and out, so they show everywhere and their weight counts.
    for (const entry of input.inventory?.entries ?? []) {
      if (entry.location !== 'carried') continue;
      const weapon = catalog.items.find(({ id }) => id === entry.itemId);
      // A worn weapon attacks once it is worn; it can't be drawn.
      if (weapon?.type !== 'weapon' || weapon.wornAttack) continue;
      const grip = weapon.category === 'two-handed' || (weapon.category === 'ranged' && weapon.hands === 2) ? 'two-handed' as const : 'main' as const;
      lines.push(make(entry.key, weapon, entry, grip, weapon.category === 'ranged' ? 'ranged' : 'melee', false));
      const throwing = weapon.category !== 'ranged' && (weapon.range || weaponCustom(catalog, weapon, entry, input.wielder).throwing);
      if (throwing) lines.push(make(`${entry.key}:thrown`, weapon, entry, 'main', 'thrown', false, undefined, thrownGrip(entry, weapon)));
      const melee = meleeLine(entry, weapon, grip, false);
      if (melee) lines.push(melee);
    }
  }

  if (combat) {
    const owned = lineActions(combat.optionContext);
    for (const line of lines) {
      if (!line.inHand) continue;
      const actions = owned.flatMap((option) => {
        const match = option.lines!;
        if (!match.attacks.includes(line.kind) || (match.grip && line.grip !== match.grip)
          || (match.groups && !match.groups.some((group) => line.groups.includes(group)))
          || (match.weapons && !match.weapons.includes(line.weaponId))) return [];
        return [lineAction(option, line, combat.optionContext)].flat();
      });
      if (actions.length) line.actions = actions;
    }
  }

  let twoWeapon: TwoWeapon | undefined;
  const mainEntry = equipped.find(({ entry, weapon }) => entry.grip === 'main' && weapon.category !== 'ranged');
  const offEntry = equipped.find(({ entry, weapon }) => entry.grip === 'off' && weapon.category !== 'ranged');
  // Without an off-hand weapon, a shield bash (or else armor spikes) is the off-hand attack. Its line already uses ½ × Str.
  const off = offEntry ? {
    alone: lines.find(({ key }) => key === offEntry.entry.key)!,
    line: make(offEntry.entry.key, offEntry.weapon, offEntry.entry, 'off', 'melee', true),
    light: isLight(offEntry.weapon),
  } : offStubs[0] ? { alone: offStubs[0].line, line: offStubs[0].line, light: offStubs[0].light } : undefined;
  if (combat?.includeCarried && mainEntry && off) {
    const feat = combat.feats.has('two-weapon-fighting');
    const light = off.light;
    // Two dual-balanced weapons make both penalties 1 smaller.
    const dualBalanced = Boolean(offEntry && weaponCustom(catalog, mainEntry.weapon, mainEntry.entry, input.wielder).dualBalanced
      && weaponCustom(catalog, offEntry.weapon, offEntry.entry, input.wielder).dualBalanced);
    const base = twoWeaponPenalties(feat, light);
    const balanced: [number, number] = dualBalanced ? [base[0] + 1, base[1] + 1] : base;
    // Shield Master: a shield bash in the off hand takes no two-weapon penalty.
    const masterBash = Boolean(input.shieldMaster && !offEntry && off.line.key === 'shield-bash');
    const penalties: [number, number] = masterBash ? [balanced[0], 0] : balanced;
    const mainLine = lines.find(({ key }) => key === mainEntry.entry.key)!;
    const offAlone = off.alone;
    const offLine = off.line;
    const improved = combat.feats.has('improved-two-weapon-fighting');
    const greater = combat.feats.has('greater-two-weapon-fighting');
    const mainAttacks = mainLine.attacks.map((attack) => attack + penalties[0]);
    const first = offAlone.hit + penalties[1];
    const offAttacks = [first, ...(improved ? [first - 5] : []), ...(greater ? [first - 10] : [])];
    const normal = twoWeaponPenalties(false, false);
    const rows = [{ label: 'Normal', main: normal[0], off: normal[1] }];
    if (light) rows.push({ label: 'Light off-hand weapon', main: 2, off: 2 });
    if (feat) rows.push({ label: 'Two-Weapon Fighting', main: 2, off: 6 });
    if (dualBalanced) rows.push({ label: 'Dual-balanced', main: 1, off: 1 });
    if (masterBash) rows.push({ label: 'Shield Master', main: 0, off: -balanced[1] });
    rows.push({ label: 'Result', main: penalties[0], off: penalties[1] });
    twoWeapon = {
      main: { ...mainLine, attacks: mainAttacks }, off: { ...offLine, attacks: offAttacks, hit: first }, penalties, feat, improved, greater, light,
      attacks: [...mainAttacks, ...offAttacks], blocked: mainLine.blocked ?? offAlone.blocked, rows,
    };
  }
  return { lines, ...(twoWeapon ? { twoWeapon } : {}) };
}

export function buildWeaponLines(input: WeaponLineInput): WeaponLine[] {
  return buildWeaponView(input).lines;
}

export const itemName = (catalog: Catalog, id: string): string | undefined => {
  if (id === 'unarmed-strike') return unarmedStrike.name;
  const item: Item | undefined = catalog.items.find((entry) => entry.id === id);
  const feat = catalog.feats.find(({ parameter }) => parameter?.kind === 'weapon' && parameter.target === id);
  // Weapon feats are named "Weapon Focus (Ray)"; the weapon is the part in parentheses.
  return item?.name ?? (feat && (/\((.*)\)$/.exec(feat.name)?.[1] ?? feat.name));
};
export const groupLabel = (group: WeaponGroup) => weaponGroupNames[group];
