import { weaponGroupNames, type Armor, type Catalog, type CombatFlag, type Effect, type Item, type Shield, type Weapon, type WeaponGroup } from '../catalog/types';
import type { Inventory, InventoryEntry, TableSession } from './character';
import { optionDamage, twoWeaponPenalties } from './combat';
import type { ModifierPart } from './features';
import { customName, effectiveGear, entryWeight, gearEffects, isBasicAmmo, weaponCustom, type CustomEntry } from './customization';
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

/** Worn armor and shield with enhancement, masterwork and materials already applied. */
export function equippedGear(inventory: Inventory | undefined, catalog: Catalog): Gear {
  const gear: Gear = {};
  for (const entry of inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type === 'armor') gear.armor = effectiveGear(catalog, item, entry);
    if (item?.type === 'shield') gear.shield = effectiveGear(catalog, item, entry);
  }
  return gear;
}

export interface InventoryEffect { effect: Effect; source: string }

/** Effects of gear that is carried or worn, armor and shield abilities, and worn magic items. */
export function inventoryEffects(inventory: Inventory | undefined, catalog: Catalog): InventoryEffect[] {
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
      return [...item.effects, ...chosen].map((effect) => ({ effect, source: item.name }));
    }
    if (item.type === 'armor' || item.type === 'shield') {
      return equipped ? gearEffects(catalog, item, entry).map((effect) => ({ effect, source: customName(catalog, entry) })) : [];
    }
    if (item.type === 'gear' && item.wornOnly && (!equipped || !entry.worn)) return [];
    return (item.effects ?? []).map((effect) => ({ effect: effect as Effect, source: item.name }));
  });
}

export function evaluateLoad(inventory: Inventory | undefined, catalog: Catalog, strength: number | null, size: 'small' | 'medium'): Load {
  let weight = 0;
  for (const entry of inventory?.entries ?? []) {
    if (entry.location === 'stored') continue;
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
  /** Combat view only: carried weapons, option damage, blocked reasons, ammunition and the two-weapon card. */
  combat?: {
    bab: number;
    feats: ReadonlySet<string>;
    options: TableSession['options'];
    flags: ReadonlySet<CombatFlag>;
    includeCarried: boolean;
    freeAmmo: boolean;
    /** The rider is mounted. */
    mounted: boolean;
    /** Attack modifiers from features, feats and session effects. */
    attackParts: { melee: ModifierPart[]; ranged: ModifierPart[] };
    /** Damage modifiers that always apply, with their sources. */
    damageParts: ModifierPart[];
    /** Armor and shield penalties already inside `melee` and `ranged`. */
    attackPenalty: number;
    abilityLabels: { str: string; dex: string };
  };
}

const signed = (value: number) => value < 0 ? `-${-value}` : `+${value}`;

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

const strengthLabel = (weapon: Weapon, mode: 'melee' | 'thrown' | 'ranged', grip: NonNullable<InventoryEntry['grip']>, strength: number) => {
  if (weapon.strength === 'none') return 'Str (none)';
  if (weapon.strength === 'penalty') return 'Str (penalty only)';
  if (weapon.strength === 'composite') return 'Str (composite rating)';
  if (strength <= 0) return 'Str';
  if (grip === 'off') return 'Str ×½ (off hand)';
  const light = weapon.category === 'light' || weapon.category === 'unarmed';
  return grip === 'two-handed' && mode === 'melee' && !light ? 'Str ×1.5' : 'Str';
};
const isLight = (weapon: Weapon) => weapon.category === 'light' || weapon.category === 'unarmed';

export interface WeaponView { lines: WeaponLine[]; twoWeapon?: TwoWeapon }

export function buildWeaponView(input: WeaponLineInput): WeaponView {
  const { catalog, size, strength, dexterity, iterativeAttacks } = input;
  if (strength === null || dexterity === null || input.melee === null || input.ranged === null || !iterativeAttacks.length) return { lines: [] };
  const combat = input.combat;
  const lines: WeaponLine[] = [];
  const effectTotal = (weapon: Weapon, stat: WeaponEffect['stat']) => {
    const own = stack(input.effects.filter((effect) => effect.stat === stat && effect.weapon === weapon.id));
    const groups = weapon.groups.map((group) => stack(input.effects.filter((effect) => effect.stat === stat && effect.group === group)));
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
    if (combat.options?.['total-defense']) return 'No attacks during total defense';
    if (combat.flags.has('no-actions')) return 'No actions while stunned';
    if (combat.flags.has('no-two-hands') && (grip === 'two-handed' || (mode === 'ranged' && weapon.hands === 2))) {
      return "Can't use two hands while grappled";
    }
    if (combat.flags.has('prone') && mode === 'ranged' && weapon.groups.includes('bows')) return "Can't shoot a bow while prone";
    return undefined;
  };
  /** One weapon's line. `damageGrip` is the grip that decides Strength damage. */
  const make = (key: string, weapon: Weapon, entry: Pick<InventoryEntry, 'size' | 'strengthRating'> & Partial<CustomEntry>,
    grip: NonNullable<InventoryEntry['grip']>, mode: 'melee' | 'thrown' | 'ranged', inHand: boolean,
    unarmed?: { damage?: string }, damageGrip: NonNullable<InventoryEntry['grip']> = grip): WeaponLine => {
    const notes: string[] = [];
    const attackParts: BreakdownPart[] = [];
    const damageParts: BreakdownPart[] = [];
    const custom = unarmed ? undefined : weaponCustom(catalog, weapon, { ...entry, itemId: weapon.id });
    // Enhancement and masterwork attack bonuses do not stack; the higher applies.
    const endBonus = (enhancement: number) => Math.max(enhancement, custom?.masterwork ? 1 : 0);
    const eligible = weapon.category === 'light' || weapon.category === 'unarmed' || weapon.finesse;
    const finesse = mode === 'melee' && input.finesse && eligible && entry.size === size;
    const sheetParts = combat ? (mode === 'melee' ? combat.attackParts.melee : combat.attackParts.ranged) : [];
    let base = (mode === 'melee' ? input.melee : input.ranged)!;
    if (finesse) base = base - strength + Math.max(strength, dexterity) + (input.shield?.checkPenalty ?? 0);
    const enhancementBonus = endBonus(custom?.enhancement[0] ?? 0);
    let total = base + effectTotal(weapon, 'attack') + enhancementBonus;
    if (combat) {
      const usesDex = mode !== 'melee';
      attackParts.push({ label: 'Base attack bonus', value: combat.bab });
      attackParts.push({ label: usesDex ? combat.abilityLabels.dex : combat.abilityLabels.str, value: usesDex ? dexterity : strength });
      if (finesse) {
        const swap = Math.max(strength, dexterity) - strength + (input.shield?.checkPenalty ?? 0);
        if (swap) attackParts.push({ label: 'Weapon Finesse (Dex instead of Str)', value: swap });
      }
      if (size === 'small') attackParts.push({ label: 'Small size', value: 1 });
      for (const part of sheetParts) {
        attackParts.push({ label: `${part.source}${part.bonusType !== 'untyped' ? ` (${part.bonusType})` : ''}`, value: part.ignored ? 0 : part.value, ...(part.ignored ? { ignored: true as const } : {}) });
      }
      if (combat.attackPenalty) attackParts.push({ label: 'Armor or shield without proficiency', value: combat.attackPenalty });
      const weaponBonus = effectTotal(weapon, 'attack');
      if (weaponBonus) attackParts.push({ label: 'Weapon bonus', value: weaponBonus });
      if (enhancementBonus) attackParts.push({ label: custom?.enhancement[0] ? 'Enhancement' : 'Masterwork', value: enhancementBonus });
    }
    if (!unarmed && !isWeaponProficient(catalog, weapon.id, input.proficiency)) {
      total -= 4;
      notes.push('Not proficient');
      attackParts.push({ label: 'Not proficient', value: -4 });
    }
    if (entry.size !== size) {
      total -= 2;
      notes.push('Wrong size (-2)');
      attackParts.push({ label: 'Wrong size', value: -2 });
    }
    const adaptive = weapon.strength === 'composite' && custom?.adaptive;
    if (!adaptive && weapon.strength === 'composite' && (entry.strengthRating ?? 0) > strength) {
      total -= 2;
      notes.push('Strength below bow rating (-2)');
      attackParts.push({ label: 'Strength below bow rating', value: -2 });
    }
    if (weapon.special.includes('nonlethal') && !unarmed) notes.push('Nonlethal');
    const second = custom?.enhancement[1];
    if (second !== undefined && endBonus(second) !== endBonus(custom!.enhancement[0])) {
      notes.push(`Other end: ${signed(total + endBonus(second) - endBonus(custom!.enhancement[0]))}`);
    }
    for (const tag of custom?.tags ?? []) notes.push(tag);
    const materialDamage = custom?.materialDamage;
    if (materialDamage) notes.push(materialDamage.note);
    notes.push(...(custom?.notes ?? []));
    for (const text of custom?.critical ?? []) notes.push(text);
    // A mounted charge multiplies damage: a lance doubles it, or triples it with Spirited Charge; other melee weapons need Spirited Charge.
    const spirited = combat?.feats.has('spirited-charge') ?? false;
    const multiplier: 2 | 3 | undefined = combat?.mounted && combat.options?.charge && mode === 'melee'
      ? weapon.id === 'lance' ? (spirited ? 3 : 2) : spirited ? 2 : undefined : undefined;
    if (multiplier) notes.push(`Mounted charge: ×${multiplier} damage`);

    const rating = adaptive ? Math.max(0, strength) : entry.strengthRating;
    const strengthPart = strengthDamage(weapon, mode, damageGrip, strength, rating);
    const optionPart = combat ? optionDamage({ options: combat.options } as TableSession, combat.bab, mode, damageGrip, isLight(weapon)) : 0;
    const weaponDamage = effectTotal(weapon, 'damage');
    const flat = strengthPart + weaponDamage + input.alwaysDamage + (materialDamage?.value ?? 0) + optionPart;
    if (combat) {
      damageParts.push({ label: strengthLabel(weapon, mode, damageGrip, strength), value: strengthPart });
      if (optionPart) {
        const picked = combat.options ?? {};
        const name = mode === 'melee' ? 'Power Attack' : picked['deadly-aim'] && picked['point-blank-shot'] ? 'Deadly Aim and Point-Blank Shot'
          : picked['deadly-aim'] ? 'Deadly Aim' : 'Point-Blank Shot';
        const ratio = mode === 'melee' && damageGrip === 'two-handed' && !isLight(weapon) ? ' ×1.5' : mode === 'melee' && damageGrip === 'off' ? ' ×½' : '';
        damageParts.push({ label: `${name}${ratio}`, value: optionPart });
      }
      for (const part of combat.damageParts) {
        damageParts.push({ label: part.source, value: part.ignored ? 0 : part.value, ...(part.ignored ? { ignored: true as const } : {}) });
      }
      if (weaponDamage) damageParts.push({ label: 'Weapon bonus', value: weaponDamage });
      if (materialDamage) damageParts.push({ label: materialDamage.label, value: materialDamage.value });
    }
    const dice = unarmed?.damage ?? weapon.damage?.[entry.size];
    const secondDice = weapon.secondDamage?.[entry.size];
    const text = (die: string, enhancement: number, extra: string[]) => {
      const bonus = flat + enhancement;
      return `${bonus ? `${die}${signed(bonus)}` : die}${extra.map((part) => ` plus ${part}`).join('')}`;
    };
    const enhancement = custom?.enhancement[0] ?? 0;
    if (combat && enhancement) damageParts.push({ label: 'Enhancement', value: enhancement });
    const iteratives = iterativeAttacks.map((value) => total - iterativeAttacks[0]! + value);
    const extraAttacks = [
      ...(combat?.flags.has('extra-attack') ? [total] : []),
      ...(combat?.options?.['rapid-shot'] && mode === 'ranged' ? [total] : []),
      ...(custom?.speed ? [total] : []),
    ];
    const ammo = ammoLine(weapon);
    return {
      key, name: key.endsWith(':thrown') ? `${customName(catalog, { ...entry, itemId: weapon.id })} (thrown)`
        : custom ? customName(catalog, { ...entry, itemId: weapon.id }) : weapon.name,
      attacks: [...extraAttacks, ...iteratives],
      damage: dice === undefined ? '—' : secondDice
        ? `${text(dice, enhancement, custom?.damage[0] ?? [])}/${text(secondDice, custom?.enhancement[1] ?? 0, custom?.damage[1] ?? [])}`
        : text(dice, enhancement, custom?.damage[0] ?? []),
      critical: criticalText(weapon, input.criticalWeapons.has(weapon.id) || Boolean(custom?.keen)),
      notes, hit: total, dice: dice ?? '—', damageBonus: flat + enhancement, inHand, grip, kind: mode,
      category: weapon.category, damageType: weapon.damageType, ...(weapon.range ? { range: weapon.range } : {}),
      ...(multiplier ? { multiplier } : {}),
      ...(blockedReason(weapon, grip, mode) ? { blocked: blockedReason(weapon, grip, mode) } : {}),
      breakdown: { attack: attackParts, damage: damageParts }, ...(ammo ? { ammo } : {}),
    };
  };

  const equipped: { entry: InventoryEntry; weapon: Weapon }[] = [];
  for (const entry of input.inventory?.entries ?? []) {
    if (entry.location !== 'equipped' || !entry.grip) continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (item?.type === 'weapon') equipped.push({ entry, weapon: item });
  }
  for (const { entry, weapon } of equipped) {
    const mode = weapon.category === 'ranged' ? 'ranged' : 'melee';
    // In the combat view an off-hand weapon shows its numbers as if it were wielded alone.
    lines.push(make(entry.key, weapon, entry, entry.grip!, mode, true, undefined, combat && entry.grip === 'off' ? 'main' : entry.grip!));
    const throwing = weapon.category !== 'ranged' && (weapon.range || weaponCustom(catalog, weapon, entry).throwing);
    if (throwing) lines.push(make(`${entry.key}:thrown`, weapon, entry, 'main', 'thrown', true));
  }
  if (input.unarmed) lines.push(make('unarmed-strike', unarmedStrike, { size, strengthRating: undefined }, 'main', 'melee', true, input.unarmed));
  {
    // Weapons that are carried count like equipped ones: they are swapped in and out, so they show everywhere and their weight counts.
    for (const entry of input.inventory?.entries ?? []) {
      if (entry.location !== 'carried') continue;
      const weapon = catalog.items.find(({ id }) => id === entry.itemId);
      if (weapon?.type !== 'weapon') continue;
      const grip = weapon.category === 'two-handed' || (weapon.category === 'ranged' && weapon.hands === 2) ? 'two-handed' as const : 'main' as const;
      lines.push(make(entry.key, weapon, entry, grip, weapon.category === 'ranged' ? 'ranged' : 'melee', false));
      const throwing = weapon.category !== 'ranged' && (weapon.range || weaponCustom(catalog, weapon, entry).throwing);
      if (throwing) lines.push(make(`${entry.key}:thrown`, weapon, entry, 'main', 'thrown', false));
    }
  }

  let twoWeapon: TwoWeapon | undefined;
  const mainEntry = equipped.find(({ entry, weapon }) => entry.grip === 'main' && weapon.category !== 'ranged');
  const offEntry = equipped.find(({ entry, weapon }) => entry.grip === 'off' && weapon.category !== 'ranged');
  if (combat?.includeCarried && mainEntry && offEntry) {
    const feat = combat.feats.has('two-weapon-fighting');
    const light = isLight(offEntry.weapon);
    const penalties = twoWeaponPenalties(feat, light);
    const mainLine = lines.find(({ key }) => key === mainEntry.entry.key)!;
    const offAlone = lines.find(({ key }) => key === offEntry.entry.key)!;
    const offLine = make(offEntry.entry.key, offEntry.weapon, offEntry.entry, 'off', 'melee', true);
    const improved = combat.feats.has('improved-two-weapon-fighting');
    const greater = combat.feats.has('greater-two-weapon-fighting');
    const mainAttacks = mainLine.attacks.map((attack) => attack + penalties[0]);
    const first = offAlone.hit + penalties[1];
    const offAttacks = [first, ...(improved ? [first - 5] : []), ...(greater ? [first - 10] : [])];
    const normal = twoWeaponPenalties(false, false);
    const rows = [{ label: 'Normal', main: normal[0], off: normal[1] }];
    if (light) rows.push({ label: 'Light off-hand weapon', main: 2, off: 2 });
    if (feat) rows.push({ label: 'Two-Weapon Fighting', main: 2, off: 6 });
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
  return item?.name ?? catalog.feats.find(({ parameter }) => parameter?.target === id)?.name;
};
export const groupLabel = (group: WeaponGroup) => weaponGroupNames[group];
