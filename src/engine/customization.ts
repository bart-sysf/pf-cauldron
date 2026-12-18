import type {
  AbilityId, Armor, Catalog, CustomKind, Effect, FixedWielder, Item, ItemAbility, ItemModification, Material, MaterialDamage, MaterialFit,
  MaterialId, MaterialPrice, Shield, Weapon, WeaponGroup, Wondrous,
} from '../catalog/types';
import { creatureTypes, weaponGroupNames } from '../catalog/types';
import { unfilteredCatalog } from '../catalog/character-catalog';
import { spellItemEntryPrice, spellItemName } from './spell-items';

/** Fields a customized weapon, armor, shield or piece of ammunition stores; all optional so plain entries stay small. */
export interface Customization {
  masterwork?: boolean;
  material?: MaterialId;
  strengthened?: boolean;
  /** 1 to 5. */
  enhancement?: number;
  /** ItemAbility IDs. */
  abilities?: string[];
  /** Ability ID to choice value; `abilities` holds the two abilities of a belt or headband, for example `str,dex`. */
  choices?: Record<string, string>;
  /** The other end of a double weapon. */
  second?: { enhancement?: number; abilities?: string[] };
  spikes?: boolean;
  /** A light or heavy shield balanced for throwing. */
  throwing?: boolean;
  /** A javelin wound with an amentum. */
  amentum?: boolean;
  /** Armor made for a Medium or Large mount. */
  barding?: 'medium' | 'large';
  /** ItemModification id: one weapon or armor modification. */
  modification?: string;
  /** The modification's chosen quality or weapon group. */
  modificationChoice?: string;
  /** An armored kilt added to light or medium armor. */
  kilt?: boolean;
}
export interface CustomEntry extends Customization {
  itemId: string;
  battered?: true;
  paid?: number;
  spellId?: string;
  casterLevel?: number;
  spellLevel?: number;
  spellKind?: 'arcane' | 'divine';
  cursed?: true;
  usesLeft?: number;
  /** Antivenom: the poison it is made for. */
  poisonId?: string;
  size: 'small' | 'medium';
  strengthRating?: number;
}

export const elementTypes = ['acid', 'cold', 'electricity', 'fire'] as const;
export const energyTypes = [...elementTypes, 'sonic'] as const;
export { creatureTypes };

const find = (catalog: Catalog, id: string): Item | undefined => catalog.items.find((item) => item.id === id);

export function unitPrice(item: Item, strengthRating = 0) {
  if (item.id === 'composite-longbow' || item.id === 'orc-hornbow') return item.price + strengthRating * 10000;
  if (item.id === 'composite-shortbow') return item.price + strengthRating * 7500;
  return item.price;
}

export function unitWeight(item: Item, size: 'small' | 'medium') {
  if (size === 'medium') return item.weight;
  if (item.type === 'gear') return item.smallWeight === 'quarter' ? item.weight / 4 : item.weight;
  return item.weight / 2;
}

export type { CustomKind } from '../catalog/types';
export function customKind(item: Item | undefined): CustomKind | undefined {
  if (!item) return undefined;
  if (item.type === 'weapon') return item.category === 'ranged' ? 'ranged' : 'melee';
  if (item.type === 'ammunition' || item.type === 'armor' || item.type === 'shield') return item.type;
  return undefined;
}
/** The fixed magic of a specific weapon, piece of ammunition, armor or shield. */
export const fixedOf = (item: Item | undefined) =>
  item?.type === 'weapon' || item?.type === 'ammunition' || item?.type === 'armor' || item?.type === 'shield' ? item.fixed : undefined;
export const isCustomizable = (item: Item | undefined) => customKind(item) !== undefined && !fixedOf(item) && !(item?.type === 'ammunition' && item.firearm?.powder);

/** Who holds or wears an item, for fixed wielder variants such as the holy avenger's paladin form. */
export interface Wielder {
  classIds: ReadonlySet<string>;
  raceId?: string;
  /** The character's alignment text, such as `Neutral Evil`. */
  alignment?: string;
  /** Evaluated proficiencies, for Armor Adept. */
  proficiencies?: ReadonlySet<string>;
}
const alignmentWords = (alignment: string | undefined) => new Set((alignment ?? '').toLowerCase().split(/\s+/).filter(Boolean));
/** The first wielder variant that matches, if any. */
export function wielderVariant(item: Item | undefined, wielder: Wielder | undefined): FixedWielder | undefined {
  const variants = fixedOf(item)?.wielder;
  if (!variants || !wielder) return undefined;
  const words = alignmentWords(wielder.alignment);
  return variants.find((variant) => (variant.class !== undefined && wielder.classIds.has(variant.class))
    || (variant.race !== undefined && variant.race === wielder.raceId)
    || (variant.alignment !== undefined && words.has(variant.alignment)));
}
/**
 * The entry with a matching wielder variant's enhancement and abilities on its first end. A temporary bonus above the printed
 * magic, such as an Arcane Pool enhancement, stays on top of the variant, up to +5.
 */
export function forWielder<T extends Customization>(item: Item | undefined, entry: T, wielder: Wielder | undefined): T {
  const variant = wielderVariant(item, wielder);
  if (!variant) return entry;
  const fixed = fixedOf(item)!;
  const extra = Math.max(0, (entry.enhancement ?? 0) - fixed.enhancement);
  const printed = new Set(fixed.abilities ?? []);
  const added = (entry.abilities ?? []).filter((id) => !printed.has(id) && !variant.abilities?.includes(id));
  const abilities = added.length ? [...variant.abilities ?? [], ...added] : variant.abilities;
  return { ...entry, enhancement: Math.min(5, variant.enhancement + extra), abilities };
}
export const isDouble = (item: Item | undefined) => item?.type === 'weapon' && item.special.includes('double');

function hasComposition(item: Item, made: NonNullable<MaterialFit['made']>) {
  return 'made' in item && item.made.some((part) => made.includes(part));
}

function damageLetters(weapon: Weapon): string[] {
  return weapon.damageType.match(/\b[PSB]\b/g) ?? [];
}

function ruleFits(rule: MaterialFit, item: Item): boolean {
  const kind = customKind(item);
  if (!kind || !rule.kinds.includes(kind)) return false;
  if (rule.items && !rule.items.includes(item.id)) return false;
  if (rule.made && !hasComposition(item, rule.made)) return false;
  if (rule.categories && (!(item.type === 'weapon' || item.type === 'armor') || !rule.categories.includes(item.category))) return false;
  const weapon = item.type === 'weapon' ? item : undefined;
  const letters = weapon ? damageLetters(weapon) : [];
  const { damage, damageOnly, groups, notGroups } = rule;
  if (damage && !damage.some((letter) => letters.includes(letter))) return false;
  if (damageOnly && (!letters.length || !letters.every((letter) => damageOnly.some((allowed) => allowed === letter)))) return false;
  if (groups && !groups.some((group) => weapon?.groups.includes(group))) return false;
  if (notGroups && (!weapon || notGroups.some((group) => weapon.groups.includes(group)))) return false;
  return true;
}

function materialProblem(material: Material, item: Item, strengthened = false): string | undefined {
  if (strengthened && !material.strengthened) return `${material.name} can't be magically strengthened.`;
  if (material.fits.some((rule) => ruleFits(rule, item))) return undefined;
  if (material.strengthened?.fits?.some((rule) => ruleFits(rule, item))) {
    return strengthened ? undefined : `${material.name} needs magical strengthening for this item.`;
  }
  return material.fitsText;
}

const appliesText = (appliesTo: ItemAbility['appliesTo']) => {
  const set = new Set(appliesTo);
  const types: string[] = [];
  if (set.has('armor')) types.push('armor');
  if (set.has('shield')) types.push('shields');
  if (set.has('melee') && set.has('ranged')) types.push('weapons');
  else if (set.has('melee')) types.push('melee weapons');
  else if (set.has('ranged')) types.push('ranged weapons');
  if (set.has('ammunition')) types.push('ammunition');
  return types.join(' and ');
};
const damageWords = { P: 'piercing', S: 'slashing', B: 'bludgeoning' };
const lightWeapon = (weapon: Weapon) => weapon.category === 'light' || weapon.category === 'unarmed';

/** Whether an ability may go on an item, as a message, or undefined when it fits. */
export function abilityProblem(catalog: Catalog, ability: ItemAbility, item: Item): string | undefined {
  const target = customKind(item);
  const { name, requires } = ability;
  const weapon = item.type === 'weapon' ? item : undefined;
  const thrown = weapon && weapon.range !== undefined && !weapon.ammo;
  if (requires?.noRange && (target !== 'melee' || weapon?.range !== undefined)) {
    return `${name} needs a melee weapon without a range increment.`;
  }
  if (!(requires?.thrown && thrown) && (!target || !ability.appliesTo.includes(target))) {
    return `${name} only fits ${appliesText(ability.appliesTo)}.`;
  }
  if (!requires) return undefined;
  if (requires.damageTypes) {
    const letters = weapon ? damageLetters(weapon) : [];
    if (!requires.damageTypes.some((letter) => letters.includes(letter))) {
      return `${name} needs a ${requires.damageTypes.map((letter) => damageWords[letter]).join(' or ')} weapon.`;
    }
  }
  if (requires.thrown && !thrown) return `${name} needs a thrown weapon.`;
  if (requires.rangedThrown && target !== 'melee' && !thrown) return `${name} needs a melee or thrown weapon.`;
  if (requires.nonlethal && !weapon?.special.includes('nonlethal')) return `${name} needs a weapon that deals nonlethal damage.`;
  if (requires.notLight && (!weapon || lightWeapon(weapon))) return `${name} needs a melee weapon that isn't light.`;
  if (requires.finesse && !(weapon && (weapon.finesse || lightWeapon(weapon)))) return `${name} needs a weapon usable with Weapon Finesse.`;
  if (requires.projectile && !weapon?.ammo) return `${name} needs a weapon that fires ammunition.`;
  if (requires.firearm && !weapon?.firearm) return `${name} needs a firearm.`;
  if (requires.cartridge && !(item.type === 'ammunition' && item.firearm?.cartridge)) return `${name} needs an alchemical or metal cartridge.`;
  if (requires.notFirearm && weapon?.firearm) return `${name} can't go on a firearm.`;
  if (requires.items && !requires.items.includes(item.id)) {
    const names = requires.items.map((id) => find(catalog, id)?.name.toLowerCase() ?? id);
    return `${name} needs a ${names.join(' or ')}.`;
  }
  if (requires.groups && !requires.groups.some((group) => weapon?.groups.includes(group))) {
    return `${name} needs a weapon from the ${requires.groups.map((group) => weaponGroupNames[group]).join(' or ')} group.`;
  }
  if (requires.armorCategories && item.type === 'armor' && !requires.armorCategories.includes(item.category)) {
    return `${name} needs ${requires.armorCategories.join(' or ')} armor.`;
  }
  if (requires.notBuckler && item.type === 'shield' && item.id === 'buckler') {
    return `${name} needs a shield that is not a buckler.`;
  }
  if (requires.made && !hasComposition(item, requires.made)) return `${name} needs metal armor or a metal shield.`;
  if (requires.notTower && item.id === 'tower-shield') return `${name} needs a shield that is not a tower shield.`;
  if (requires.shieldsOnly && !(item.type === 'shield' && requires.shieldsOnly.some((word) => item.id.startsWith(`${word}-`)))) {
    return `${name} needs a light or heavy shield.`;
  }
  return undefined;
}

export const materialOf = (catalog: Catalog, id: string | undefined) => catalog.materials.find((material) => material.id === id);
const abilityOf = (catalog: Catalog, id: string) => catalog.itemAbilities.find((ability) => ability.id === id);
export const abilityBonus = (ability: ItemAbility) => 'bonus' in ability.price ? ability.price.bonus : 0;
export const abilityFlatCost = (ability: ItemAbility) => 'gp' in ability.price ? ability.price.gp * 100 : 0;

/** Materials that fit an item. */
export const applicableMaterials = (catalog: Catalog, item: Item) =>
  isCustomizable(item) ? catalog.materials.filter((material) => !materialProblem(material, item, Boolean(material.strengthened))) : [];
/** Abilities that fit an item, in catalog order. */
export const applicableAbilities = (catalog: Catalog, item: Item) =>
  isCustomizable(item) ? catalog.itemAbilities.filter((ability) => !abilityProblem(catalog, ability, item)) : [];

export const modificationOf = (catalog: Catalog, id: string | undefined): ItemModification | undefined =>
  id === undefined ? undefined : catalog.modifications.find((modification) => modification.id === id);
/** The qualities a tactically adapted weapon can gain. */
export const tacticalQualities = ['blocking', 'brace', 'disarm', 'distracting', 'nonlethal', 'performance', 'trip'] as const;
const rangedGroups: WeaponGroup[] = ['bows', 'crossbows', 'thrown', 'firearms'];
const meleeGroups: WeaponGroup[] = ['axes', 'heavy-blades', 'light-blades', 'close', 'double', 'flails', 'hammers', 'monk', 'pole-arms', 'spears'];
/** The weapon groups a versatile design weapon can join: melee groups for a melee weapon, the ranged groups otherwise. */
export const versatileGroups = (item: Item | undefined): WeaponGroup[] => item?.type === 'weapon' && item.category === 'ranged' ? rangedGroups : meleeGroups;
/** The values a modification's choice can take on an item. */
export const modificationChoices = (modification: ItemModification | undefined, item: Item | undefined): readonly string[] =>
  modification?.choice === 'quality' ? tacticalQualities : modification?.choice === 'group' ? versatileGroups(item) : [];
const choiceLabel = (modification: ItemModification, value: string) =>
  modification.choice === 'group' ? (weaponGroupNames[value as WeaponGroup] ?? value).toLowerCase() : value;

/** Whether a modification may go on an item, as a message, or undefined when it fits. `choice` is checked unless it is `false`. */
export function modificationProblem(catalog: Catalog, modification: ItemModification, item: Item, choice: string | undefined | false): string | undefined {
  const { name, requires } = modification;
  const kind = customKind(item);
  if (!kind || kind === 'shield' || !modification.appliesTo.includes(kind)) return `${name} only fits ${appliesText(modification.appliesTo)}.`;
  const weapon = item.type === 'weapon' ? item : undefined;
  // Ammunition deals the damage type of the weapons that fire it.
  const letters = weapon ? damageLetters(weapon) : item.type === 'ammunition' ? catalog.items.flatMap((launcher) => launcher.type === 'weapon'
    && launcher.ammo !== undefined && (launcher.ammo === item.id || launcher.ammo === item.countsAs) ? damageLetters(launcher) : []) : [];
  if (requires?.damageTypes && (weapon || letters.length) && !requires.damageTypes.some((letter) => letters.includes(letter))) {
    return `${name} needs a ${requires.damageTypes.map((letter) => damageWords[letter]).join(' or ')} weapon.`;
  }
  if (requires?.notProjectile && weapon?.ammo) return `${name} can't go on a projectile weapon; modify its ammunition instead.`;
  if (requires?.bludgeoningMelee && !(weapon && kind === 'melee' && damageLetters(weapon).includes('B'))) {
    return `${name} needs a bludgeoning melee weapon.`;
  }
  if (choice === false || !modification.choice) return undefined;
  if (modification.choice === 'quality') {
    return choice && (tacticalQualities as readonly string[]).includes(choice) ? undefined : `Choose a quality for ${name}.`;
  }
  if (!choice || !(choice in weaponGroupNames)) return `Choose a weapon group for ${name}.`;
  if (!versatileGroups(item).includes(choice as WeaponGroup)) {
    return kind === 'melee' ? 'Melee weapons join a melee group.' : 'Ranged weapons join bows, crossbows, thrown or firearms.';
  }
  return undefined;
}
/** Modifications that fit an item, in catalog order, before any choice is made. */
export const applicableModifications = (catalog: Catalog, item: Item) =>
  isCustomizable(item) ? catalog.modifications.filter((modification) => !modificationProblem(catalog, modification, item, false)) : [];
const adept = (wielder: Wielder | undefined, modification: ItemModification) => Boolean(wielder?.proficiencies?.has(`armor-adept-${modification.id}`));

export const isCustomized = (entry: Customization) =>
  Boolean(entry.masterwork || entry.material || entry.strengthened || entry.enhancement || entry.abilities?.length || entry.spikes
    || entry.throwing || entry.amentum || entry.barding || entry.second?.enhancement || entry.second?.abilities?.length
    || entry.modification || entry.kilt);

const materialForcesMasterwork = (material: Material | undefined) => Boolean(material && material.masterwork !== 'none');

const includesMasterwork = (catalog: Catalog, entry: Customization) => {
  const id = (entry as Partial<CustomEntry>).itemId;
  const item = id === undefined ? undefined : find(catalog, id);
  return item?.type === 'armor' && Boolean(item.masterworkIncluded);
};
/** The item is masterwork on its own, through enhancement, through its material, or always (leaf armor). */
export function isMasterwork(catalog: Catalog, entry: Customization) {
  return Boolean(entry.masterwork) || (entry.enhancement ?? 0) >= 1 || (entry.second?.enhancement ?? 0) >= 1
    || materialForcesMasterwork(materialOf(catalog, entry.material)) || includesMasterwork(catalog, entry);
}

export interface End { enhancement: number; abilities: ItemAbility[] }
/** Where an item's abilities are looked up: a specific item keeps its printed abilities even when their source is turned off. */
export const abilitySource = (catalog: Catalog, item: Item | undefined) => fixedOf(item) ? unfilteredCatalog(catalog) : catalog;
export function endsOf(catalog: Catalog, entry: Customization, item: Item | undefined): End[] {
  const source = abilitySource(catalog, item);
  const list = (ids: string[] | undefined) => (ids ?? []).flatMap((id) => abilityOf(source, id) ?? []);
  const ends: End[] = [{ enhancement: entry.enhancement ?? 0, abilities: list(entry.abilities) }];
  if (isDouble(item) && entry.second) ends.push({ enhancement: entry.second.enhancement ?? 0, abilities: list(entry.second.abilities) });
  return ends;
}
const totalBonus = (end: End) => end.enhancement + end.abilities.reduce((sum, ability) => sum + abilityBonus(ability), 0);

/**
 * The first problem with a customization as a message, or undefined when it is legal. `temporary` checks a short-lived bonus
 * on top of a specific item's printed magic, such as an Arcane Pool enhancement, which a specific item allows.
 */
export function validateCustomization(catalog: Catalog, entry: CustomEntry, { temporary = false } = {}): string | undefined {
  const item = find(catalog, entry.itemId);
  if (!item) return 'That item is not in the catalog.';
  if (item.type === 'wondrous') return validateChoice(item, entry.choices);
  if (!isCustomizable(item) && !(temporary && fixedOf(item))) return isCustomized(entry) ? `${item.name} can't be customized.` : undefined;
  const source = abilitySource(catalog, item);
  const enhancement = (value: number | undefined) => value === undefined || (Number.isInteger(value) && value >= 0 && value <= 5);
  if (!enhancement(entry.enhancement) || !enhancement(entry.second?.enhancement)) return 'The enhancement must be between +0 and +5.';
  if (entry.spikes && !(item.type === 'armor' || (item.type === 'shield' && item.id !== 'tower-shield' && item.id !== 'buckler'))) {
    return 'Spikes need armor or a light or heavy shield.';
  }
  if (entry.throwing && !(item.type === 'shield' && item.bash)) return 'Only a light or heavy shield can be a throwing shield.';
  if (entry.amentum && item.id !== 'javelin') return 'An amentum fits a javelin.';
  if (entry.barding && item.type !== 'armor') return 'Only armor can be made as barding.';
  if (entry.barding && entry.spikes) return "Barding can't have armor spikes.";
  if (entry.barding && (entry.modification || entry.kilt)) return "Barding can't take a modification or an armored kilt.";
  if (entry.modification) {
    const modification = modificationOf(catalog, entry.modification);
    if (!modification) return 'That modification is not in the catalog.';
    const problem = modificationProblem(catalog, modification, item, entry.modificationChoice);
    if (problem) return problem;
  }
  if (entry.kilt && !(item.type === 'armor' && item.category !== 'heavy')) return 'An armored kilt only adds to light or medium armor.';
  if (entry.material) {
    const material = materialOf(catalog, entry.material);
    if (!material) return 'That material is not in the catalog.';
    const problem = materialProblem(material, item, entry.strengthened);
    if (problem) return problem;
    if (item.type === 'armor' && item.keepsCategory && material.armor?.lighter) return `${item.name} can't be made lighter.`;
  } else if (entry.strengthened) {
    return 'Choose a material to magically strengthen.';
  }
  if (entry.spikes && item.type === 'armor' && item.builtInSpikes) return `${item.name} already has spikes.`;
  if (entry.spikes && item.type === 'shield' && item.bash?.weapon) return `${item.name} can't take shield spikes.`;
  if (entry.second && !isDouble(item)) return 'Only a double weapon has a second end.';
  const groups: [string[] | undefined, number][] = [[entry.abilities, entry.enhancement ?? 0]];
  if (entry.second) groups.push([entry.second.abilities, entry.second.enhancement ?? 0]);
  for (const [ids = [], enhanced] of groups) {
    const abilities: ItemAbility[] = [];
    for (const id of ids) {
      const ability = abilityOf(source, id);
      if (!ability) return `Unknown ability ${id}.`;
      if (abilities.some(({ id: other }) => other === id)) return `${ability.name} can't be applied twice.`;
      const problem = abilityProblem(catalog, ability, item);
      if (problem) return problem;
      if (ability.choice) {
        const value = entry.choices?.[id];
        const creature = ability.choice === 'creature-type';
        const list: readonly string[] = creature ? creatureTypes : ability.choice === 'element' ? elementTypes : energyTypes;
        if (!value || !list.includes(value)) return `${ability.name} needs ${creature ? 'a creature type' : 'an energy type'}.`;
      }
      abilities.push(ability);
    }
    for (const ability of abilities) {
      const clash = abilities.find((other) => ability.excludes?.includes(other.id));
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
  if (valid) return undefined;
  return item.abilityChoice.count === 1 ? 'Choose an ability.' : 'Choose 2 different abilities.';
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
  const material = materialOf(catalog, custom.material);
  const forced = enhancement >= 1 || secondEnhancement >= 1 || materialForcesMasterwork(material);
  if (custom.masterwork && !forced) result.masterwork = true;
  if (custom.material) result.material = custom.material;
  if (custom.strengthened && material?.strengthened) result.strengthened = true;
  if (enhancement >= 1) result.enhancement = enhancement;
  if (abilities.length) result.abilities = abilities;
  if (secondEnhancement >= 1 || secondAbilities.length) {
    result.second = { ...(secondEnhancement >= 1 ? { enhancement: secondEnhancement } : {}), ...(secondAbilities.length ? { abilities: secondAbilities } : {}) };
  }
  const choices = Object.entries(custom.choices ?? {}).filter(([id, value]) =>
    value && (id === 'abilities' || id === 'pick' || abilities.includes(id) || secondAbilities.includes(id)));
  if (choices.length) result.choices = Object.fromEntries(choices);
  if (custom.spikes) result.spikes = true;
  if (custom.throwing) result.throwing = true;
  if (custom.amentum) result.amentum = true;
  if (custom.barding === 'medium' || custom.barding === 'large') result.barding = custom.barding;
  const modification = modificationOf(catalog, custom.modification);
  if (custom.modification) result.modification = custom.modification;
  if (custom.modificationChoice && modification?.choice) result.modificationChoice = custom.modificationChoice;
  if (custom.kilt) result.kilt = true;
  return result;
}

export const customFields = (entry: Customization): Customization => {
  const {
    masterwork, material, strengthened, enhancement, abilities, choices, second, spikes, throwing, amentum, barding, modification, modificationChoice, kilt,
  } = entry;
  return Object.fromEntries(Object.entries({
    masterwork, material, strengthened, enhancement, abilities, choices, second, spikes, throwing, amentum, barding, modification, modificationChoice, kilt,
  }).filter(([, value]) => value !== undefined)) as Customization;
};
export const customKey = (entry: Customization) => JSON.stringify(customFields(entry));

/** Material surcharge in cp, before rounding; the base price is accounted for separately. */
function materialCost(price: MaterialPrice | undefined, item: Item, base: number, enhanced: boolean) {
  if (!price || !('made' in item)) return 0;
  const kind = item.type === 'armor' ? item.category : item.type;
  const flat = price.byHands && item.type === 'weapon'
    ? price.byHands[lightWeapon(item) ? 'light' : isDouble(item) || item.hands === 2 ? 'two' : 'one']
    : price[kind] ?? (price.perPound ?? 0) * item.weight;
  const extra = enhanced ? price.enhanced?.[kind === 'ammunition' ? 'ammunition' : 'weapon'] ?? 0 : 0;
  return base * ((price.times ?? 1) - 1) + flat + extra;
}

/** Market price in cp for one unit; ammunition is priced per piece. */
export function customPrice(catalog: Catalog, entry: CustomEntry): number {
  const item = find(catalog, entry.itemId);
  if (!item) return 0;
  if (item.type === 'gear' && item.priceRange && entry.paid !== undefined) return entry.paid;
  if (item.type === 'spell-item') return spellItemEntryPrice(catalog, item.form, entry);
  if (item.type === 'gear' && item.antivenom) return Math.floor((find(catalog, entry.poisonId ?? '')?.price ?? 0) / 2);
  const base = unitPrice(item, entry.strengthRating);
  const kind = customKind(item);
  if (!kind || !isCustomizable(item) || !isCustomized(entry)) return base;
  const ammunition = kind === 'ammunition';
  const double = isDouble(item);
  const ends = endsOf(catalog, entry, item);
  const enhanced = ends.some(({ enhancement }) => enhancement >= 1);
  const material = materialOf(catalog, entry.material);
  const surcharge = materialCost(material?.price, item, base, enhanced)
    + (entry.strengthened ? materialCost(material?.strengthened?.price, item, base, enhanced) : 0);
  let total = base + Math.round(surcharge);
  if (isMasterwork(catalog, entry) && material?.masterwork !== 'included' && !(item.type === 'armor' && item.masterworkIncluded)) {
    const masterwork = ammunition ? 600 : item.type === 'weapon' ? (double ? 60000 : 30000) : 15000;
    total += masterwork * (material?.price?.masterworkTimes ?? 1);
  }
  const rate = kind === 'armor' || kind === 'shield' ? 100000 : 200000;
  for (const end of ends) {
    const bonus = totalBonus(end);
    total += ammunition ? Math.round(bonus * bonus * rate / 50) : bonus * bonus * rate;
    for (const ability of end.abilities) total += ammunition ? Math.round(abilityFlatCost(ability) / 50) : abilityFlatCost(ability);
  }
  if (entry.spikes) total += kind === 'armor' ? 5000 : 1000;
  if (entry.throwing) total += 5000;
  const modification = modificationOf(catalog, entry.modification);
  if (modification) {
    // A magic item (enhancement or any ability) pays half again; ammunition is modified in sets of 50.
    const magic = ends.some(({ enhancement, abilities }) => enhancement >= 1 || abilities.length > 0);
    const cost = modification.price * (modification.noShift?.includes(item.id) ? 2 : 1) * (magic ? 1.5 : 1);
    total += Math.round(ammunition ? cost / 50 : cost);
    // Razored armor counts as armor spikes, so spikes already on it aren't paid twice.
    if (modification.armor?.spikes && entry.spikes) total -= 5000;
  }
  if (entry.kilt) total += 2000;
  // Barding costs the armor's base price twice (Medium mount) or four times (Large); other costs don't scale.
  if (entry.barding) total += base * (entry.barding === 'large' ? 3 : 1);
  return total;
}

/** Pounds for one unit, with size, material and spikes applied. */
export function entryWeight(catalog: Catalog, entry: CustomEntry): number {
  const item = find(catalog, entry.itemId);
  if (!item) return 0;
  // A specific item's printed weight already includes its material.
  let weight = unitWeight(item, entry.barding ? 'medium' : entry.size) * (fixedOf(item) ? 1 : materialOf(catalog, entry.material)?.weight ?? 1);
  if (fixedOf(item)) return weight;
  // Barding weighs the Medium armor's weight for a Medium mount and twice that for a Large one, whoever buys it.
  if (entry.barding) return weight * (entry.barding === 'large' ? 2 : 1);
  const scale = entry.size === 'small' ? 0.5 : 1;
  const modification = modificationOf(catalog, entry.modification);
  if (entry.spikes && !modification?.armor?.spikes) weight += (item.type === 'armor' ? 10 : 5) * scale;
  // Ammunition is modified in sets of 50, so one piece carries a fiftieth of the weight.
  if (modification) weight += (item.type === 'ammunition' ? modification.weight / 50 : modification.weight) * scale;
  if (entry.kilt) weight += 10 * scale;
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
  if (entry.battered) return `Battered ${item.name.toLowerCase()}`;
  if (item.type === 'spell-item') return spellItemName(catalog, item.form, entry);
  if (item.type === 'gear' && item.antivenom) {
    const poison = find(catalog, entry.poisonId ?? '');
    return poison ? `${item.name} (${poison.name})` : item.name;
  }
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
  const modification = modificationOf(catalog, entry.modification);
  const words = [
    ...(enhanced ? [differs ? `+${first}/+${other}` : `+${Math.max(first, other)}`]
      : entry.masterwork && !materialForcesMasterwork(material) ? ['masterwork'] : []),
    ...abilities,
    ...(modification ? [`${modification.name.toLowerCase()}${entry.modificationChoice ? ` (${choiceLabel(modification, entry.modificationChoice)})` : ''}`] : []),
    ...(material ? [`${entry.strengthened && material.strengthened ? 'strengthened ' : ''}${material.label ?? material.name.toLowerCase()}`] : []),
    ...(entry.spikes ? ['spiked'] : []),
    ...(entry.throwing ? ['throwing'] : []),
    item.name[0].toLowerCase() + item.name.slice(1),
    ...(entry.amentum ? ['with amentum'] : []),
    ...(entry.kilt ? ['with armored kilt'] : []),
    ...(entry.barding ? [`barding (${entry.barding === 'large' ? 'Large' : 'Medium'})`] : []),
  ];
  const text = words.join(' ');
  return text.startsWith('+') ? text : text[0].toUpperCase() + text.slice(1);
}

/** Armor or shield with enhancement, masterwork and material applied; proficiency stays with the base item. */
export function effectiveGear<T extends Armor | Shield>(catalog: Catalog, item: T, stored: CustomEntry, wielder?: Wielder): T {
  const result = customizedGear(catalog, item, stored, wielder);
  if (item.type !== 'shield') return result;
  const type = item.handsFree ? 'buckler' : item.proficiency === 'tower-shields' ? 'tower' : item.bash?.category === 'light' || item.bonus === 1 ? 'light' : 'heavy';
  return { ...result, baseBonus: item.bonus, shieldType: type };
}

function customizedGear<T extends Armor | Shield>(catalog: Catalog, item: T, stored: CustomEntry, wielder?: Wielder): T {
  const entry = forWielder(item, stored, wielder);
  const overrides = item.fixed?.overrides;
  if (!isCustomized(entry)) {
    const plain = overrides ? withOverrides(item, overrides) : item;
    return item.type === 'armor' && item.noteOnCard && item.note ? { ...plain, notes: [item.note] } : plain;
  }
  const material = materialOf(catalog, entry.material);
  const changes = material?.[item.type];
  const armor = item.type === 'armor' ? material?.armor : undefined;
  const penalty = entry.strengthened && material?.strengthened ? undefined : material?.penalty;
  const checkPenalty = Math.min(0, item.checkPenalty + (isMasterwork(catalog, entry) && !changes?.masterworkIncluded ? 1 : 0)
    + (changes?.checkPenalty ?? 0) + (armor?.checkPenaltyItems?.[item.id] ?? 0) + (penalty?.checkPenalty ?? 0));
  const result = {
    ...item, name: customName(catalog, entry),
    bonus: Math.max(0, item.bonus + (entry.enhancement ?? 0) + (penalty?.bonus ?? 0)),
    checkPenalty,
    spellFailure: Math.max(armor?.spellFailureMin ?? 0, item.spellFailure + (changes?.spellFailure ?? 0)),
  };
  if (item.maxDex !== undefined && armor?.maxDex !== undefined) result.maxDex = item.maxDex + armor.maxDex;
  if (item.type === 'armor' && armor?.lighter && !item.keepsCategory) (result as Armor).category = item.category === 'heavy' ? 'medium' : 'light';
  if (item.type === 'armor') modifyArmor(catalog, result as Armor, item, entry, wielder);
  if (item.fixed) result.name = fixedGearName(catalog, item, wielder);
  return overrides ? withOverrides(result, overrides) : result;
}

const heavier = (category: Armor['category']): Armor['category'] => category === 'light' ? 'medium' : 'heavy';
/** Applies an armor modification, its drawback unless the wearer has Armor Adept for it, and an armored kilt. */
function modifyArmor(catalog: Catalog, result: Armor, item: Armor, entry: CustomEntry, wielder: Wielder | undefined) {
  const modification = modificationOf(catalog, entry.modification);
  const notes: string[] = item.noteOnCard && item.note ? [item.note] : [];
  if (modification) {
    const change = modification.armor ?? {};
    const drawback = adept(wielder, modification) ? undefined : modification.drawback;
    result.bonus = Math.max(0, result.bonus + (change.bonus ?? 0) + (drawback?.bonus ?? 0));
    if (result.maxDex !== undefined) result.maxDex = Math.max(0, result.maxDex + (change.maxDex ?? 0));
    result.checkPenalty = Math.min(0, result.checkPenalty + (change.checkPenalty ?? 0) + (drawback?.checkPenalty ?? 0));
    if (drawback?.heavier) result.category = heavier(result.category);
    if (drawback?.speed) result.speedPenalty = drawback.speed;
    if (change.note) notes.push(change.note);
    if (drawback?.note) notes.push(drawback.note);
  }
  if (entry.kilt) {
    result.bonus += 1;
    result.category = heavier(result.category);
  }
  // Heavy double-plated armor, also through an armored kilt, needs Armor Adept to count as worn with proficiency.
  if (modification?.drawback?.heavier && !adept(wielder, modification) && result.category === 'heavy') {
    result.needsAdept = `Armor Adept (${modification.name.toLowerCase()})`;
  }
  if (notes.length) result.notes = notes;
}

/** A specific armor's name, with the magic a matching wielder variant gives, such as `Mail of malevolence (+2 unrighteous)`. */
function fixedGearName(catalog: Catalog, item: Armor | Shield, wielder: Wielder | undefined) {
  const variant = wielderVariant(item, wielder);
  if (!variant) return item.name;
  const abilities = (variant.abilities ?? []).flatMap((id) => abilityOf(unfilteredCatalog(catalog), id)?.name.toLowerCase() ?? []);
  return `${item.name} (${[`+${variant.enhancement}`, ...abilities].join(' ')})`;
}

/** Printed statistics of a specific armor or shield, applied after material and enhancement. */
function withOverrides<T extends Armor | Shield>(item: T, overrides: NonNullable<Armor['fixed']>['overrides'] & object): T {
  const result = { ...item };
  if (overrides.checkPenalty !== undefined) result.checkPenalty = overrides.checkPenalty;
  if (overrides.spellFailure !== undefined) result.spellFailure = overrides.spellFailure;
  if (overrides.maxDex === null) delete result.maxDex;
  else if (overrides.maxDex !== undefined) result.maxDex = overrides.maxDex;
  if (overrides.category && result.type === 'armor') (result as Armor).category = overrides.category;
  return result;
}

/** Fills `{energy}` and `{type}` in a defense label and in any `vs` with the copy's choice. */
function withChoice(effect: Effect, choice: string | undefined): Effect {
  if (!choice) return effect;
  const fill = (text: string) => text.replaceAll('{energy}', choice).replaceAll('{type}', choice);
  let result = effect;
  if (result.kind === 'defense') result = { ...result, label: fill(result.label) };
  if ('vs' in result && typeof result.vs === 'string') result = { ...result, vs: fill(result.vs) } as Effect;
  return result;
}

/** Replaces an `enhancement` amount with base + enhancement × multiplier, then min and max. */
export function withEnhancement(effect: Effect, enhancement: number): Effect {
  const amount = 'value' in effect ? effect.value : undefined;
  if (typeof amount !== 'object' || amount === null || !('enhancement' in amount) || !amount.enhancement) return effect;
  let total = (amount.base ?? 0) + enhancement * (amount.enhancement.multiplier ?? 1);
  if (amount.min !== undefined) total = Math.max(amount.min, total);
  if (amount.max !== undefined) total = Math.min(amount.max, total);
  return { ...effect, value: total } as Effect;
}

/** Effects of a worn item, including its abilities and material. */
export function gearEffects(catalog: Catalog, item: Armor | Shield, stored: CustomEntry & { mode?: string }, wielder?: Wielder): Effect[] {
  const entry = forWielder(item, stored, wielder);
  const effects: Effect[] = [...(item.effects ?? [])];
  const mode = item.modes?.find(({ id }) => id === entry.mode) ?? item.modes?.[0];
  effects.push(...(mode?.effects ?? []));
  for (const end of endsOf(catalog, entry, item)) {
    for (const ability of end.abilities) {
      for (const effect of ability.effects ?? []) {
        effects.push(withEnhancement(withChoice(effect, entry.choices?.[ability.id]), end.enhancement));
      }
    }
  }
  const material = materialOf(catalog, entry.material);
  effects.push(...(material?.[item.type]?.effects ?? []));
  const modification = item.type === 'armor' ? modificationOf(catalog, entry.modification) : undefined;
  if (modification && !adept(wielder, modification)) effects.push(...(modification.drawback?.effects ?? []));
  const dr = material?.armor?.dr;
  if (item.type === 'armor' && dr) {
    effects.push({ kind: 'defense', defense: 'dr', label: dr, value: { light: 1, medium: 2, heavy: 3 }[item.category] });
  }
  return effects;
}

/** The effects of a weapon's properties, which count while the weapon is in hand. */
export function weaponPropertyEffects(catalog: Catalog, item: Weapon, stored: CustomEntry, wielder?: Wielder): Effect[] {
  const entry = forWielder(item, stored, wielder);
  return endsOf(catalog, entry, item).flatMap((end) => end.abilities.flatMap((ability) =>
    (ability.effects ?? []).map((effect) => withEnhancement(withChoice(effect, entry.choices?.[ability.id]), end.enhancement))));
}

export interface WeaponCustom {
  /** Enhancement bonus per end. */
  enhancement: [number, number?];
  masterwork: boolean;
  abilities: [ItemAbility[], ItemAbility[]];
  keen: boolean;
  speed: boolean;
  throwing: boolean;
  /** Thrown range increment in feet that a wielder variant gives a melee weapon, such as the dwarven thrower's 30 ft. */
  range?: number;
  tags: string[];
  /** Extra damage dice per end, for example `1d6 fire`. */
  damage: [string[], string[]];
  critical: string[];
  materialDamage?: MaterialDamage;
  notes: string[];
  adaptive: boolean;
  /** Change to a firearm's misfire value: 0, -1 or -4. */
  misfire: number;
  /** The weapon's groups, plus a versatile design group. */
  groups: WeaponGroup[];
  /** The weapon's special qualities, plus a tactically adapted quality. */
  special: string[];
  /** Razor-sharp: +1 damage for 3 + base attack bonus attacks a day. */
  razor?: true;
  /** Dual-balanced: lower two-weapon penalties beside another dual-balanced weapon. */
  dualBalanced?: true;
}

export function weaponCustom(catalog: Catalog, item: Weapon, stored: CustomEntry, wielder?: Wielder): WeaponCustom {
  const entry = forWielder(item, stored, wielder);
  const range = item.range === undefined ? wielderVariant(item, wielder)?.range : undefined;
  const ends = endsOf(catalog, entry, item);
  const all = ends.flatMap((end) => end.abilities);
  const material = materialOf(catalog, entry.material);
  const strengthened = entry.strengthened && material?.strengthened;
  const damage = material?.weapon?.damage;
  const letters = damageLetters(item);
  const materialDamage = damage && (!damage.damageTypes || damage.damageTypes.some((letter) => letters.includes(letter)))
    ? damage
    : strengthened ? undefined : material?.penalty?.damage;
  const tag = material?.weapon?.tag;
  const tags = [...(tag ? [tag] : []), ...all.flatMap(({ weapon }) => weapon?.tag ? [weapon.tag] : [])];
  const note = material?.weapon?.note;
  const modification = modificationOf(catalog, entry.modification);
  const choice = modification?.choice ? entry.modificationChoice : undefined;
  const multiplier = item.critical?.multiplier ?? 2;
  const modificationNote = modification?.weapon?.note?.replace('{multiplier}', String(multiplier));
  const modificationCritical = modification?.weapon?.critical === 'multiplier'
    ? `${modification.name}: +${multiplier} damage on a confirmed critical (not multiplied)` : undefined;
  return {
    enhancement: [ends[0].enhancement, ends[1]?.enhancement],
    masterwork: isMasterwork(catalog, entry),
    abilities: [ends[0].abilities, ends[1]?.abilities ?? []],
    keen: all.some(({ weapon }) => weapon?.keen),
    speed: all.some(({ weapon }) => weapon?.speed),
    throwing: (all.some(({ weapon }) => weapon?.throwing) || range !== undefined) && item.range === undefined,
    ...(range !== undefined ? { range } : {}),
    tags: [...new Set(tags)],
    damage: [ends[0].abilities.flatMap(({ weapon }) => weapon?.damage ? [weapon.damage] : []),
      (ends[1]?.abilities ?? []).flatMap(({ weapon }) => weapon?.damage ? [weapon.damage] : [])],
    critical: [...new Set([...all.flatMap(({ weapon }) => weapon?.critical ? [weapon.critical] : []), ...(modificationCritical ? [modificationCritical] : [])])],
    materialDamage,
    notes: [...(note ? [note] : []), ...(material?.fragile && !strengthened ? ['fragile'] : []), ...(item.fixed?.notes ?? []),
      ...(modificationNote ? [modificationNote] : [])],
    adaptive: all.some(({ weapon }) => weapon?.adaptive),
    misfire: all.reduce((sum, { weapon }) => sum + (weapon?.misfire ?? 0), 0),
    groups: choice && modification?.choice === 'group' && !item.groups.includes(choice as WeaponGroup) ? [...item.groups, choice as WeaponGroup] : item.groups,
    special: choice && modification?.choice === 'quality' && !item.special.includes(choice) ? [...item.special, choice] : item.special,
    ...(modification?.weapon?.razor ? { razor: true as const } : {}),
    ...(modification?.weapon?.dualBalanced ? { dualBalanced: true as const } : {}),
  };
}

/** Plain ammunition eligible for the free ammunition house rule. */
export function isBasicAmmo(entry: Customization, item: Item): boolean {
  return item.type === 'ammunition' && !item.firearm && !item.notFree && !isCustomized(entry)
    && !Object.keys(entry.choices ?? {}).length && !entry.second;
}
