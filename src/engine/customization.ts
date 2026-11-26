import type {
  AbilityId, Armor, Catalog, Effect, Item, ItemAbility, Material, MaterialId, Shield, Weapon, Wondrous,
} from '../catalog/types';
import { spellItemEntryPrice, spellItemName } from './spell-items';

/** Fields a customized weapon, armor, shield or piece of ammunition stores; all optional so plain entries stay small. */
export interface Customization {
  masterwork?: boolean;
  material?: MaterialId;
  /** 1 to 5. */
  enhancement?: number;
  /** ItemAbility IDs. */
  abilities?: string[];
  /** Ability ID to choice value; `abilities` holds the two abilities of a belt or headband, for example `str,dex`. */
  choices?: Record<string, string>;
  /** The other end of a double weapon. */
  second?: { enhancement?: number; abilities?: string[] };
  spikes?: boolean;
}
export interface CustomEntry extends Customization {
  itemId: string;
  spellId?: string;
  casterLevel?: number;
  spellKind?: 'arcane' | 'divine';
  cursed?: true;
  usesLeft?: number;
  size: 'small' | 'medium';
  strengthRating?: number;
}

export const energyTypes = ['acid', 'cold', 'electricity', 'fire', 'sonic'] as const;
export const creatureTypes = [
  'aberration', 'animal', 'construct', 'dragon', 'fey', 'humanoid', 'magical beast', 'monstrous humanoid', 'ooze', 'outsider',
  'plant', 'undead', 'vermin',
] as const;

const find = (catalog: Catalog, id: string): Item | undefined => catalog.items.find((item) => item.id === id);

export function unitPrice(item: Item, strengthRating = 0) {
  if (item.id === 'composite-longbow') return item.price + strengthRating * 10000;
  if (item.id === 'composite-shortbow') return item.price + strengthRating * 7500;
  return item.price;
}

export function unitWeight(item: Item, size: 'small' | 'medium') {
  if (size === 'medium') return item.weight;
  if (item.type === 'gear') return item.smallWeight === 'quarter' ? item.weight / 4 : item.weight;
  return item.weight / 2;
}

export type CustomKind = 'melee' | 'ranged' | 'ammunition' | 'armor' | 'shield';
export function customKind(item: Item | undefined): CustomKind | undefined {
  if (!item) return undefined;
  if (item.type === 'weapon') return item.category === 'ranged' ? 'ranged' : 'melee';
  if (item.type === 'ammunition' || item.type === 'armor' || item.type === 'shield') return item.type;
  return undefined;
}
export const isCustomizable = (item: Item | undefined) => customKind(item) !== undefined;
export const isDouble = (item: Item | undefined) => item?.type === 'weapon' && item.special.includes('double');

const nonMetalWeapons = new Set([
  'club', 'quarterstaff', 'greatclub', 'sling', 'halfling-sling-staff', 'blowgun', 'bolas', 'net', 'whip', 'longbow', 'shortbow',
  'composite-longbow', 'composite-shortbow', 'heavy-crossbow', 'light-crossbow', 'hand-crossbow', 'heavy-repeating-crossbow',
  'light-repeating-crossbow',
]);
const woodenWeapons = new Set([
  'quarterstaff', 'club', 'greatclub', 'longbow', 'shortbow', 'composite-longbow', 'composite-shortbow', 'long-spear', 'short-spear',
  'spear', 'javelin', 'blowgun', 'heavy-crossbow', 'light-crossbow', 'hand-crossbow', 'heavy-repeating-crossbow',
  'light-repeating-crossbow', 'lance', 'halfling-sling-staff',
]);
const dragonhideArmor = new Set(['hide', 'banded-mail', 'half-plate', 'breastplate', 'full-plate']);
const dragonhideShields = new Set(['light-wooden-shield', 'light-steel-shield', 'heavy-wooden-shield', 'heavy-steel-shield']);

const isMetal = (item: Item) => item.type === 'weapon' ? !nonMetalWeapons.has(item.id)
  : item.type === 'ammunition' ? item.id !== 'blowgun-darts'
    : (item.type === 'armor' || item.type === 'shield') && item.material === 'steel';

/** Why a material can't be used on an item, or undefined when it fits. */
function materialProblem(material: Material, item: Item): string | undefined {
  const kind = customKind(item);
  const fits = (() => {
    switch (material.id) {
      case 'adamantine': return isMetal(item);
      case 'mithral': return isMetal(item) && kind !== 'ammunition';
      case 'cold-iron': case 'alchemical-silver': return (kind === 'melee' || kind === 'ranged' || kind === 'ammunition') && isMetal(item);
      case 'darkwood': return (item.type === 'weapon' && woodenWeapons.has(item.id)) || (item.type === 'shield' && item.material === 'wood');
      case 'dragonhide': return (item.type === 'armor' && dragonhideArmor.has(item.id)) || (item.type === 'shield' && dragonhideShields.has(item.id));
    }
  })();
  if (fits) return undefined;
  if (material.id === 'darkwood') return 'Darkwood needs a wooden item.';
  if (material.id === 'dragonhide') return 'Dragonhide needs hide, banded mail, half-plate, breastplate, full plate, or a light or heavy shield.';
  if (material.id === 'cold-iron' || material.id === 'alchemical-silver') return `${material.name} needs a metal weapon or ammunition.`;
  return `${material.name} needs a metal item.`;
}

const appliesText = (appliesTo: ItemAbility['appliesTo']) => {
  const set = new Set(appliesTo);
  if (set.has('armor') && set.has('shield')) return 'armor and shields';
  if (set.has('armor')) return 'armor';
  if (set.has('shield')) return 'shields';
  if (set.has('melee') && set.has('ranged')) return 'weapons';
  return set.has('melee') ? 'melee weapons' : 'ranged weapons';
};
const damageWords: Record<string, string> = { P: 'piercing', S: 'slashing', B: 'bludgeoning' };

/** Whether an ability may go on an item, as a message, or undefined when it fits. */
export function abilityProblem(ability: ItemAbility, item: Item): string | undefined {
  const kind = customKind(item);
  const target = kind === 'ammunition' ? 'ranged' : kind;
  if (ability.requires?.noRange && (item.type !== 'weapon' || item.category === 'ranged' || item.range !== undefined)) {
    return `${ability.name} needs a melee weapon without a range increment.`;
  }
  if (!target || !ability.appliesTo.includes(target)) return `${ability.name} only fits ${appliesText(ability.appliesTo)}.`;
  const { requires } = ability;
  if (!requires) return undefined;
  const weapon = item.type === 'weapon' ? item : undefined;
  if (requires.damageTypes) {
    const matches = weapon && requires.damageTypes.some((letter) => new RegExp(`\\b${letter}\\b`).test(weapon.damageType));
    if (!matches) return `${ability.name} needs a ${requires.damageTypes.map((letter) => damageWords[letter]).join(' or ')} weapon.`;
  }
  if (requires.thrown && !weapon?.range) return `${ability.name} needs a thrown weapon.`;
  if (requires.noRange && (!weapon || weapon.range !== undefined)) return `${ability.name} needs a melee weapon without a range increment.`;
  if (requires.notTower && item.id === 'tower-shield') return `${ability.name} needs a shield that is not a tower shield.`;
  if (requires.shieldsOnly && !(item.type === 'shield' && requires.shieldsOnly.some((word) => item.id.startsWith(`${word}-`)))) {
    return `${ability.name} needs a light or heavy shield.`;
  }
  return undefined;
}

export const materialOf = (catalog: Catalog, id: string | undefined) => catalog.materials.find((material) => material.id === id);
const abilityOf = (catalog: Catalog, id: string) => catalog.itemAbilities.find((ability) => ability.id === id);
export const abilityBonus = (ability: ItemAbility) => 'bonus' in ability.price ? ability.price.bonus : 0;
export const abilityFlatCost = (ability: ItemAbility) => 'gp' in ability.price ? ability.price.gp * 100 : 0;

/** Materials that fit an item. */
export const applicableMaterials = (catalog: Catalog, item: Item) =>
  isCustomizable(item) ? catalog.materials.filter((material) => !materialProblem(material, item)) : [];
/** Abilities that fit an item, in catalog order. */
export const applicableAbilities = (catalog: Catalog, item: Item) =>
  isCustomizable(item) ? catalog.itemAbilities.filter((ability) => !abilityProblem(ability, item)) : [];

export const isCustomized = (entry: Customization) =>
  Boolean(entry.masterwork || entry.material || entry.enhancement || entry.abilities?.length || entry.spikes
    || entry.second?.enhancement || entry.second?.abilities?.length);

/** The item is masterwork on its own, through enhancement, or through its material. */
export function isMasterwork(catalog: Catalog, entry: Customization) {
  return Boolean(entry.masterwork) || (entry.enhancement ?? 0) >= 1 || (entry.second?.enhancement ?? 0) >= 1
    || Boolean(materialOf(catalog, entry.material)?.automaticMasterwork);
}

interface End { enhancement: number; abilities: ItemAbility[] }
function endsOf(catalog: Catalog, entry: Customization, item: Item | undefined): End[] {
  const list = (ids: string[] | undefined) => (ids ?? []).flatMap((id) => abilityOf(catalog, id) ?? []);
  const ends: End[] = [{ enhancement: entry.enhancement ?? 0, abilities: list(entry.abilities) }];
  if (isDouble(item) && entry.second) ends.push({ enhancement: entry.second.enhancement ?? 0, abilities: list(entry.second.abilities) });
  return ends;
}
const totalBonus = (end: End) => end.enhancement + end.abilities.reduce((sum, ability) => sum + abilityBonus(ability), 0);

/** The first problem with a customization as a message, or undefined when it is legal. */
export function validateCustomization(catalog: Catalog, entry: CustomEntry): string | undefined {
  const item = find(catalog, entry.itemId);
  if (!item) return 'That item is not in the catalog.';
  if (item.type === 'wondrous') return validateChoice(item, entry.choices);
  if (!isCustomizable(item)) return isCustomized(entry) ? `${item.name} can't be customized.` : undefined;
  const enhancement = (value: number | undefined) => value === undefined || (Number.isInteger(value) && value >= 0 && value <= 5);
  if (!enhancement(entry.enhancement) || !enhancement(entry.second?.enhancement)) return 'The enhancement must be between +0 and +5.';
  if (entry.spikes && !(item.type === 'armor' || (item.type === 'shield' && item.id !== 'tower-shield' && item.id !== 'buckler'))) {
    return 'Spikes need armor or a light or heavy shield.';
  }
  if (entry.material) {
    const material = materialOf(catalog, entry.material);
    if (!material) return 'That material is not in the catalog.';
    const problem = materialProblem(material, item);
    if (problem) return problem;
  }
  if (entry.second && !isDouble(item)) return 'Only a double weapon has a second end.';
  const groups: [string[] | undefined, number][] = [[entry.abilities, entry.enhancement ?? 0]];
  if (entry.second) groups.push([entry.second.abilities, entry.second.enhancement ?? 0]);
  for (const [ids = [], enhanced] of groups) {
    const abilities: ItemAbility[] = [];
    for (const id of ids) {
      const ability = abilityOf(catalog, id);
      if (!ability) return `Unknown ability ${id}.`;
      if (abilities.some(({ id: other }) => other === id)) return `${ability.name} can't be applied twice.`;
      const problem = abilityProblem(ability, item);
      if (problem) return problem;
      if (ability.choice) {
        const value = entry.choices?.[id];
        const list: readonly string[] = ability.choice === 'energy' ? energyTypes : creatureTypes;
        if (!value || !list.includes(value)) return `${ability.name} needs ${ability.choice === 'energy' ? 'an energy type' : 'a creature type'}.`;
      }
      abilities.push(ability);
    }
    for (const ability of abilities) {
      const clash = abilities.find((other) => ability.excludes?.includes(other.id) || other.excludes?.includes(ability.id));
      if (clash) return `${ability.name} can't be combined with ${clash.name}.`;
    }
    if (abilities.length && enhanced < 1) return 'Special abilities need at least a +1 enhancement.';
    const total = enhanced + abilities.reduce((sum, ability) => sum + abilityBonus(ability), 0);
    if (total > 10) return `The total bonus can't exceed +10; this is +${total}.`;
  }
  return undefined;
}

function validateChoice(item: Wondrous, choices: Record<string, string> | undefined) {
  if (!item.abilityChoice) return undefined;
  const picks = (choices?.abilities ?? '').split(',').filter(Boolean);
  const valid = picks.length === item.abilityChoice.count && new Set(picks).size === picks.length
    && picks.every((pick) => item.abilityChoice!.from.includes(pick as AbilityId));
  return valid ? undefined : `Choose ${item.abilityChoice.count} different abilities.`;
}

/** Drops empty values, forced masterwork and stray choices, and orders abilities as the catalog does. */
export function normalizeCustom(catalog: Catalog, custom: Customization): Customization {
  const order = (ids: string[] | undefined) => (ids ?? []).filter((id, index, all) => all.indexOf(id) === index)
    .sort((a, b) => catalog.itemAbilities.findIndex((ability) => ability.id === a) - catalog.itemAbilities.findIndex((ability) => ability.id === b));
  const abilities = order(custom.abilities);
  const secondAbilities = order(custom.second?.abilities);
  const result: Customization = {};
  const enhancement = custom.enhancement ?? 0;
  const secondEnhancement = custom.second?.enhancement ?? 0;
  const forced = enhancement >= 1 || secondEnhancement >= 1 || Boolean(materialOf(catalog, custom.material)?.automaticMasterwork);
  if (custom.masterwork && !forced) result.masterwork = true;
  if (custom.material) result.material = custom.material;
  if (enhancement >= 1) result.enhancement = enhancement;
  if (abilities.length) result.abilities = abilities;
  if (secondEnhancement >= 1 || secondAbilities.length) {
    result.second = { ...(secondEnhancement >= 1 ? { enhancement: secondEnhancement } : {}), ...(secondAbilities.length ? { abilities: secondAbilities } : {}) };
  }
  const choices = Object.entries(custom.choices ?? {}).filter(([id, value]) =>
    value && (id === 'abilities' || abilities.includes(id) || secondAbilities.includes(id)));
  if (choices.length) result.choices = Object.fromEntries(choices);
  if (custom.spikes) result.spikes = true;
  return result;
}

export const customFields = (entry: Customization): Customization => {
  const { masterwork, material, enhancement, abilities, choices, second, spikes } = entry;
  return Object.fromEntries(Object.entries({ masterwork, material, enhancement, abilities, choices, second, spikes })
    .filter(([, value]) => value !== undefined)) as Customization;
};
export const customKey = (entry: Customization) => JSON.stringify(customFields(entry));

/** Market price in cp for one unit; ammunition is priced per piece. */
export function customPrice(catalog: Catalog, entry: CustomEntry): number {
  const item = find(catalog, entry.itemId);
  if (!item) return 0;
  if (item.type === 'spell-item') return spellItemEntryPrice(catalog, item.form, entry);
  const base = unitPrice(item, entry.strengthRating);
  const kind = customKind(item);
  if (!kind || !isCustomized(entry)) return base;
  const ammunition = kind === 'ammunition';
  const double = isDouble(item);
  const ends = endsOf(catalog, entry, item);
  const enhanced = ends.some(({ enhancement }) => enhancement >= 1);
  const material = materialOf(catalog, entry.material);
  const weight = item.weight;
  let total = base;
  if (material) {
    const armorCategory = item.type === 'armor' ? item.category : 'light';
    switch (material.id) {
      case 'adamantine':
        total += ammunition ? 6000 : kind === 'melee' || kind === 'ranged' ? 300000
          : { light: 500000, medium: 1000000, heavy: 1500000 }[armorCategory];
        break;
      case 'mithral':
        total += kind === 'shield' ? 100000 : kind === 'armor' ? { light: 100000, medium: 400000, heavy: 900000 }[armorCategory] : 50000 * weight;
        break;
      case 'darkwood': total += 1000 * weight; break;
      case 'dragonhide': total = 2 * (base + 15000); break;
      case 'cold-iron':
        total += base + (enhanced ? (ammunition ? 4000 : 200000) : 0);
        break;
      case 'alchemical-silver': {
        const light = item.type === 'weapon' && (item.category === 'light' || item.category === 'unarmed');
        total += ammunition ? 200 : light ? 2000 : double || (item.type === 'weapon' && item.hands === 2) ? 18000 : 9000;
        break;
      }
    }
  }
  if (isMasterwork(catalog, entry) && !(material && (material.masterworkPriceIncluded || material.id === 'dragonhide'))) {
    total += ammunition ? 600 : kind === 'melee' || kind === 'ranged' ? (double ? 60000 : 30000) : 15000;
  }
  const rate = kind === 'armor' || kind === 'shield' ? 100000 : 200000;
  for (const end of ends) {
    const bonus = totalBonus(end);
    total += ammunition ? Math.round(bonus * bonus * rate / 50) : bonus * bonus * rate;
    for (const ability of end.abilities) total += ammunition ? Math.round(abilityFlatCost(ability) / 50) : abilityFlatCost(ability);
  }
  if (entry.spikes) total += kind === 'armor' ? 5000 : 1000;
  return total;
}

/** Pounds for one unit, with size, material and spikes applied. */
export function entryWeight(catalog: Catalog, entry: CustomEntry): number {
  const item = find(catalog, entry.itemId);
  if (!item) return 0;
  let weight = unitWeight(item, entry.size);
  if (entry.material === 'mithral' || entry.material === 'darkwood') weight /= 2;
  if (entry.spikes) weight += (item.type === 'armor' ? 10 : 5) * (entry.size === 'small' ? 0.5 : 1);
  return weight;
}

const abilityLabel = (ability: ItemAbility, choices: Record<string, string> | undefined) => {
  const choice = choices?.[ability.id];
  const name = ability.name.toLowerCase();
  if (!choice) return name;
  return ability.choice === 'creature-type' ? `${choice} ${name}` : `${name} (${choice})`;
};

/** The entry's display name, for example `+1 flaming longsword`. */
export function customName(catalog: Catalog, entry: CustomEntry): string {
  const item = find(catalog, entry.itemId);
  if (!item) return entry.itemId;
  if (item.type === 'spell-item') return spellItemName(catalog, item.form, entry);
  if (item.type === 'wondrous') {
    const picks = (entry.choices?.abilities ?? '').split(',').filter(Boolean);
    return picks.length ? `${item.name} (${picks.map((pick) => pick[0].toUpperCase() + pick.slice(1)).join(', ')})` : item.name;
  }
  if (!isCustomizable(item) || !isCustomized(entry)) return item.name;
  const first = entry.enhancement ?? 0;
  const other = entry.second?.enhancement ?? 0;
  const differs = Boolean(entry.second) && (first !== other || (entry.abilities ?? []).join() !== (entry.second?.abilities ?? []).join());
  const enhanced = first >= 1 || other >= 1;
  const material = materialOf(catalog, entry.material);
  const ids = [...new Set([...(entry.abilities ?? []), ...(entry.second?.abilities ?? [])])];
  const abilities = catalog.itemAbilities.filter(({ id }) => ids.includes(id)).map((ability) => abilityLabel(ability, entry.choices));
  const words = [
    ...(enhanced ? [differs ? `+${first}/+${other}` : `+${Math.max(first, other)}`]
      : entry.masterwork && !material?.automaticMasterwork ? ['masterwork'] : []),
    ...abilities,
    ...(material ? [material.name.toLowerCase()] : []),
    ...(entry.spikes ? ['spiked'] : []),
    item.name[0].toLowerCase() + item.name.slice(1),
  ];
  const text = words.join(' ');
  return text.startsWith('+') ? text : text[0].toUpperCase() + text.slice(1);
}

/** Armor or shield with enhancement, masterwork and material applied; proficiency stays with the base item. */
export function effectiveGear<T extends Armor | Shield>(catalog: Catalog, item: T, entry: CustomEntry): T {
  if (!isCustomized(entry)) return item;
  const mithral = entry.material === 'mithral';
  const darkwood = entry.material === 'darkwood';
  const checkPenalty = Math.min(0, item.checkPenalty + (isMasterwork(catalog, entry) ? 1 : 0) + (mithral ? 3 : 0)
    + (darkwood && item.type === 'shield' ? 1 : 0));
  const result = {
    ...item, name: customName(catalog, entry), bonus: item.bonus + (entry.enhancement ?? 0), checkPenalty,
    spellFailure: mithral ? Math.max(0, item.spellFailure - 10) : item.spellFailure,
  };
  if (item.maxDex !== undefined && mithral && item.type === 'armor') result.maxDex = item.maxDex + 2;
  if (item.type === 'armor' && mithral) (result as Armor).category = item.category === 'heavy' ? 'medium' : 'light';
  return result;
}

const withEnergy = (effect: Effect, choice: string | undefined): Effect =>
  effect.kind === 'defense' && choice ? { ...effect, label: effect.label.replace('{energy}', choice) } : effect;

/** Effects an equipped armor or shield brings through its abilities and material. */
export function gearEffects(catalog: Catalog, item: Armor | Shield, entry: CustomEntry): Effect[] {
  if (!isCustomized(entry)) return [];
  const effects: Effect[] = [];
  for (const end of endsOf(catalog, entry, item)) {
    for (const ability of end.abilities) {
      for (const effect of ability.effects ?? []) effects.push(withEnergy(effect, entry.choices?.[ability.id]));
    }
  }
  if (entry.material === 'adamantine' && item.type === 'armor') {
    effects.push({ kind: 'defense', defense: 'dr', label: '—', value: { light: 1, medium: 2, heavy: 3 }[item.category] });
  }
  return effects;
}

export interface WeaponCustom {
  /** Enhancement bonus per end. */
  enhancement: [number, number?];
  masterwork: boolean;
  abilities: [ItemAbility[], ItemAbility[]];
  keen: boolean;
  speed: boolean;
  throwing: boolean;
  tags: string[];
  /** Extra damage dice per end, for example `1d6 fire`. */
  damage: [string[], string[]];
  critical: string[];
  silver: boolean;
}

const materialTags: Partial<Record<MaterialId, string>> = {
  adamantine: 'adamantine', 'cold-iron': 'cold iron', 'alchemical-silver': 'silver', mithral: 'mithral (silver)',
};

export function weaponCustom(catalog: Catalog, item: Weapon, entry: CustomEntry): WeaponCustom {
  const ends = endsOf(catalog, entry, item);
  const all = ends.flatMap((end) => end.abilities);
  const tags = [...(entry.material && materialTags[entry.material] ? [materialTags[entry.material]!] : []),
    ...all.flatMap(({ weapon }) => weapon?.tag ? [weapon.tag] : [])];
  return {
    enhancement: [ends[0].enhancement, ends[1]?.enhancement],
    masterwork: isMasterwork(catalog, entry),
    abilities: [ends[0].abilities, ends[1]?.abilities ?? []],
    keen: all.some(({ weapon }) => weapon?.keen),
    speed: all.some(({ weapon }) => weapon?.speed),
    throwing: all.some(({ weapon }) => weapon?.throwing) && item.range === undefined,
    tags: [...new Set(tags)],
    damage: [ends[0].abilities.flatMap(({ weapon }) => weapon?.damage ? [weapon.damage] : []),
      (ends[1]?.abilities ?? []).flatMap(({ weapon }) => weapon?.damage ? [weapon.damage] : [])],
    critical: [...new Set(all.flatMap(({ weapon }) => weapon?.critical ? [weapon.critical] : []))],
    silver: entry.material === 'alchemical-silver' && /\b[PS]\b/.test(item.damageType),
  };
}

/** Ammunition with no masterwork, material, enhancement or ability. */
export function isBasicAmmo(entry: Customization, item: { type: string }): boolean {
  return item.type === 'ammunition' && !entry.masterwork && !entry.material && !entry.enhancement
    && !(entry.abilities?.length) && !(entry.choices && Object.keys(entry.choices).length) && !entry.second && !entry.spikes;
}
