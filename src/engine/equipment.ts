import { weaponGroupNames, type Armor, type Catalog, type Item, type Shield, type Weapon, type WeaponGroup } from '../catalog/types';
import type { Inventory, InventoryEntry } from './character';
import { unitWeight } from './inventory';
import { stack, type TypedValue } from './modifiers';
import { isWeaponProficient, type ProficiencyContext } from './proficiency';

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

export function equippedGear(inventory: Inventory | undefined, catalog: Catalog): Gear {
  const gear: Gear = {};
  for (const entry of inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type === 'armor') gear.armor = item;
    if (item?.type === 'shield') gear.shield = item;
  }
  return gear;
}

export function evaluateLoad(inventory: Inventory | undefined, catalog: Catalog, strength: number | null, size: 'small' | 'medium'): Load {
  let weight = 0;
  for (const entry of inventory?.entries ?? []) {
    if (entry.location === 'stored') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item) weight += unitWeight(item, entry.size) * entry.quantity;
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
  strength: 'full', groups: ['close', 'monk', 'natural'],
};

export interface WeaponLine {
  /** Inventory key, `unarmed-strike`, or `<key>:thrown`. */
  key: string;
  name: string;
  attacks: number[];
  damage: string;
  critical: string;
  notes: string[];
}

export interface WeaponEffect {
  stat: 'attack' | 'damage';
  value: number;
  bonusType?: TypedValue['bonusType'];
  weapon?: string;
  group?: WeaponGroup;
}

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
  criticalWeapons: ReadonlySet<string>;
  /** Total of damage conditionals that always apply. */
  alwaysDamage: number;
  finesse: boolean;
  proficiency: ProficiencyContext;
  /** Present when the character fights with Improved Unarmed Strike. */
  unarmed?: { damage?: string };
}

const signed = (value: number) => value < 0 ? `−${-value}` : `+${value}`;

function criticalText(weapon: Weapon, doubled: boolean) {
  if (!weapon.critical) return '—';
  const { multiplier, secondMultiplier } = weapon.critical;
  const threat = doubled ? 21 - 2 * (21 - weapon.critical.threat) : weapon.critical.threat;
  const times = `×${multiplier}${secondMultiplier ? `/×${secondMultiplier}` : ''}`;
  return threat < 20 ? `${threat}–20/${times}` : times;
}

function strengthDamage(weapon: Weapon, mode: 'melee' | 'thrown' | 'ranged', grip: NonNullable<InventoryEntry['grip']>,
  strength: number, rating = 0) {
  if (weapon.strength === 'none') return 0;
  if (weapon.strength === 'penalty') return Math.min(0, strength);
  if (weapon.strength === 'composite') return strength > 0 ? Math.min(strength, rating) : strength;
  if (strength <= 0) return strength;
  if (grip === 'off') return Math.floor(strength / 2);
  const light = weapon.category === 'light' || weapon.category === 'unarmed';
  if (grip === 'two-handed' && mode === 'melee' && !light) return Math.floor(strength * 3 / 2);
  return strength;
}

export function buildWeaponLines(input: WeaponLineInput): WeaponLine[] {
  const { catalog, size, strength, dexterity, iterativeAttacks } = input;
  if (strength === null || dexterity === null || input.melee === null || input.ranged === null || !iterativeAttacks.length) return [];
  const lines: WeaponLine[] = [];
  const effectTotal = (weapon: Weapon, stat: WeaponEffect['stat']) => {
    const own = stack(input.effects.filter((effect) => effect.stat === stat && effect.weapon === weapon.id));
    const groups = weapon.groups.map((group) => stack(input.effects.filter((effect) => effect.stat === stat && effect.group === group)));
    return own + Math.max(0, ...groups);
  };
  const add = (key: string, weapon: Weapon, entry: Pick<InventoryEntry, 'size' | 'strengthRating'>,
    grip: NonNullable<InventoryEntry['grip']>, mode: 'melee' | 'thrown' | 'ranged', unarmed?: { damage?: string }) => {
    const notes: string[] = [];
    let base = mode === 'melee' ? input.melee! : input.ranged!;
    const eligible = weapon.category === 'light' || weapon.category === 'unarmed' || weapon.finesse;
    if (mode === 'melee' && input.finesse && eligible && entry.size === size) {
      base = base - strength + Math.max(strength, dexterity) + (input.shield?.checkPenalty ?? 0);
    }
    let total = base + effectTotal(weapon, 'attack');
    if (!unarmed && !isWeaponProficient(catalog, weapon.id, input.proficiency)) {
      total -= 4;
      notes.push('Not proficient');
    }
    if (entry.size !== size) {
      total -= 2;
      notes.push('Wrong size (−2)');
    }
    if (weapon.strength === 'composite' && (entry.strengthRating ?? 0) > strength) {
      total -= 2;
      notes.push('Strength below bow rating (−2)');
    }
    if (weapon.special.includes('nonlethal') && !unarmed) notes.push('Nonlethal');
    const bonus = strengthDamage(weapon, mode, grip, strength, entry.strengthRating) + effectTotal(weapon, 'damage') + input.alwaysDamage;
    const dice = unarmed?.damage ?? weapon.damage?.[entry.size];
    const second = weapon.secondDamage?.[entry.size];
    const text = (die: string) => bonus ? `${die}${signed(bonus)}` : die;
    lines.push({
      key, name: key.endsWith(':thrown') ? `${weapon.name} (thrown)` : weapon.name,
      attacks: iterativeAttacks.map((value) => total - iterativeAttacks[0] + value),
      damage: dice === undefined ? '—' : second ? `${text(dice)}/${text(second)}` : text(dice),
      critical: criticalText(weapon, input.criticalWeapons.has(weapon.id)),
      notes,
    });
  };
  for (const entry of input.inventory?.entries ?? []) {
    if (entry.location !== 'equipped' || !entry.grip) continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type !== 'weapon') continue;
    add(entry.key, item, entry, entry.grip, item.category === 'ranged' ? 'ranged' : 'melee');
    if (item.category !== 'ranged' && item.range) add(`${entry.key}:thrown`, item, entry, 'main', 'thrown');
  }
  if (input.unarmed) add('unarmed-strike', unarmedStrike, { size, strengthRating: undefined }, 'main', 'melee', input.unarmed);
  return lines;
}

export const itemName = (catalog: Catalog, id: string): string | undefined => {
  if (id === 'unarmed-strike') return unarmedStrike.name;
  const item: Item | undefined = catalog.items.find((entry) => entry.id === id);
  return item?.name ?? catalog.feats.find(({ parameter }) => parameter?.target === id)?.name;
};
export const groupLabel = (group: WeaponGroup) => weaponGroupNames[group];
