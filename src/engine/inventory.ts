import { maneuverNames, type Catalog, type Gear, type Item, type PriceRange, type Slot, type Spell, type Weapon } from '../catalog/types';
import { scrollKinds, spellItemBasis, spellItemPrice, wandCharges, type SpellKind } from './spell-items';
import type { CharacterChoices, Crafting, Inventory, InventoryEntry, InventoryTransaction } from './character';
import { formatCoins } from './coins';
import type { OwnedEffect } from './effects';
import {
  customKey, customName, customPrice, entryWeight, fixedOf, isBasicAmmo, isCustomizable, normalizeCustom, unitPrice, unitWeight, validateCustomization,
  type Customization,
} from './customization';
import { isExtractCaster } from './extracts';
import { animalLimits, carryingAnimal } from './mounts';

export { isBasicAmmo, unitPrice, unitWeight };

export type Outcome<T = object> = ({ ok: true; inventory: Inventory } & T) | { ok: false; message: string };
/** Values the caller supplies so the functions stay pure and tests stay deterministic. */
export interface Ids { key: string; id: string; at: string }
type Grip = NonNullable<InventoryEntry['grip']>;
export type WornSlot = Slot | 'other';
export const wornSlots: readonly WornSlot[] = ['head', 'headband', 'eyes', 'neck', 'shoulders', 'body', 'chest', 'belt', 'wrists', 'hands', 'ring', 'feet', 'other'];

const safe = (value: number) => Number.isSafeInteger(value) && value <= 1e12;
const refuse = (message: string): { ok: false; message: string } => ({ ok: false, message });
export function priceRangeProblem(price: number, { min, max }: PriceRange): string | undefined {
  if (Number.isSafeInteger(price) && price >= min && (max === undefined || price <= max)) return;
  return max === undefined ? `Enter a price of at least ${formatCoins(min)}.`
    : `Enter a price from ${formatCoins(min)} to ${formatCoins(max)}.`;
}
const find = (catalog: Catalog, id: string): Item | undefined => catalog.items.find((item) => item.id === id);
export const isContainer = (item: Item | undefined): item is Extract<Item, { type: 'gear' }> & { container: object } =>
  item?.type === 'gear' && item.container !== undefined;

export function allowedGrips(item: Weapon): Grip[] {
  if (item.wornAttack) return [];
  if (item.firearm?.buckler) return ['off'];
  if (item.category === 'two-handed') return ['two-handed'];
  if (item.category === 'one-handed') return ['main', 'off', 'two-handed'];
  if (item.category === 'ranged') return item.hands === 2 ? ['two-handed'] : ['main', 'off'];
  return ['main', 'off'];
}

/** Mundane gear that can be worn on a body slot, and weapons worn on the body. */
export const isWearable = (item: Item | undefined) => (item?.type === 'weapon' && Boolean(item.wornAttack))
  || (item?.type === 'gear' && !isContainer(item) && !['substance', 'component', 'food', 'entertainment', 'trade', 'animal', 'tack', 'transport', 'poison'].includes(item.section));

/** The one body slot a worn weapon goes on; a tail weapon uses the "other" slot. */
export function wornSlotFor(item: Item | undefined): WornSlot | undefined {
  if (item?.type !== 'weapon' || !item.wornAttack) return undefined;
  return item.wornAttack === 'tail' ? 'other' : item.wornAttack;
}

/** Drops what only means something while equipped. */
const withoutUse = ({ form: _form, grip: _grip, worn: _worn, ...rest }: InventoryEntry): InventoryEntry => rest;

function withoutContainer(entry: InventoryEntry): InventoryEntry {
  const { container: _container, ...rest } = entry;
  return rest;
}

const log = (inventory: Inventory, transaction: InventoryTransaction): Inventory =>
  ({ ...inventory, log: [...inventory.log, transaction] });
const withLog = (entries: InventoryEntry[], inventory: Inventory) => ({ ...inventory, entries });

export function startingGoldPending(inventory: Inventory | undefined) {
  return !inventory || (inventory.coins === 0 && !inventory.entries.length && inventory.log.length > 0 &&
    inventory.log.every(({ kind, witchLearning }) => kind === 'learn-witch' && witchLearning?.method === 'familiar'));
}

export function startInventory(cp: number, label: string, ids: Ids, previous?: Inventory): Outcome {
  if (!Number.isInteger(cp) || cp < 0) return refuse('Starting gold must be zero or more.');
  if (!startingGoldPending(previous)) return refuse('Starting gold was already entered.');
  const transaction: InventoryTransaction = { id: ids.id, at: ids.at, kind: 'start', label, cp };
  return { ok: true, inventory: { ...previous, coins: cp, entries: [], log: [...previous?.log ?? [], transaction] } };
}

const starterFirearms = ['blunderbuss', 'musket', 'pistol'];

export function gunsmithStarter(catalog: Catalog, choices: CharacterChoices, progression: {
  ownedFeatureIds: ReadonlySet<string>; state: { selected: ReadonlySet<string> };
}) {
  if (startingGoldPending(choices.inventory) || choices.house?.firearms === 'everywhere'
    || !progression.ownedFeatureIds.has('gunslinger-gunsmith')
    || choices.inventory?.log.some(({ kind, undone }) => kind === 'gunsmith-award' && !undone)) return undefined;
  return catalog.items.find((item): item is Weapon => item.type === 'weapon' && Boolean(item.firearm)
    && starterFirearms.includes(item.id) && progression.state.selected.has(`gunslinger-starter-${item.id}`));
}

export function claimGunsmithStarter(catalog: Catalog, choices: CharacterChoices, progression: Parameters<typeof gunsmithStarter>[2], ids: Ids): Outcome {
  const inventory = choices.inventory;
  const starter = gunsmithStarter(catalog, choices, progression);
  if (!inventory || !starter) return refuse('No battered firearm is available to claim.');
  const entry: InventoryEntry = {
    itemId: starter.id, key: ids.key, quantity: 1, location: 'carried', battered: true,
    size: catalog.races.find(({ id }) => id === choices.raceId)?.size ?? 'medium',
  };
  return { ok: true, inventory: log({ ...inventory, entries: [...inventory.entries, entry] }, {
    id: ids.id, at: ids.at, kind: 'gunsmith-award', label: `Claimed ${customName(catalog, entry)}`,
    cp: 0, key: entry.key, itemId: entry.itemId, quantity: 1,
  }) };
}

export const gunsmithUpgradeKey = (crafting?: Crafting) => crafting?.project?.kind === 'gunsmith-upgrade' ? crafting.project.key : undefined;

export function adjustGold(inventory: Inventory, cp: number, ids: Ids): Outcome {
  if (!Number.isInteger(cp) || cp === 0) return refuse('Enter an amount, for example 25 or 12 gp 5 sp.');
  if (!safe(Math.abs(cp)) || !safe(inventory.coins + cp)) return refuse('That amount is too large.');
  if (cp < 0 && inventory.coins + cp < 0 && !inventory.allowDebt) {
    return refuse(`You have ${formatCoins(inventory.coins)}; you can't spend ${formatCoins(-cp)}.`);
  }
  const label = cp > 0 ? `Added ${formatCoins(cp)}` : `Spent ${formatCoins(-cp)}`;
  return {
    ok: true,
    inventory: log({ ...inventory, coins: inventory.coins + cp }, { id: ids.id, at: ids.at, kind: 'gold', label, cp }),
  };
}

/** Pays crafting materials. Refuses when coins are short, like gold spending. */
export function payCrafting(inventory: Inventory, cp: number, label: string, ids: Ids): Outcome {
  return payExpense(inventory, cp, { kind: 'craft', label, id: ids.id, at: ids.at });
}

export function payExpense(inventory: Inventory, cp: number, transaction: Omit<InventoryTransaction, 'cp'>): Outcome {
  if (!Number.isInteger(cp) || cp < 0 || !safe(cp)) return refuse('That amount is too large.');
  const problem = purchaseBalanceProblem(inventory, cp);
  if (problem) return refuse(problem);
  return { ok: true, inventory: log({ ...inventory, coins: inventory.coins - cp }, { ...transaction, cp: 0 - cp }) };
}

function purchaseBalanceProblem(inventory: Inventory, cost: number): string | undefined {
  if (cost > inventory.coins && !inventory.allowDebt) {
    return `Costs ${formatCoins(cost)}; you have ${formatCoins(inventory.coins)}.`;
  }
}

/** Keys of entries that hold other entries. They never merge, since the contents point at their key. */
const holdersOf = (entries: readonly InventoryEntry[]) => new Set(entries.flatMap(({ container }) => container ? [container] : []));

/** Units of this catalog item the character has, in every location, including inside containers. */
export function ownedCount(inventory: Inventory | undefined, itemId: string): number {
  return (inventory?.entries ?? []).reduce((total, entry) => entry.itemId === itemId ? total + entry.quantity : total, 0);
}

export function ownedSpellbookSources(catalog: Catalog, inventory: Inventory | undefined, spellId: string): string[] {
  return catalog.items.flatMap((item) =>
    item.type === 'gear' && item.spellbook?.spells.some(({ id }) => id === spellId)
      && ownedCount(inventory, item.id) > 0 ? [item.name] : [])
    .sort((a, b) => a.localeCompare(b));
}

export const sameStack = (entry: InventoryEntry, other: InventoryEntry, holders: ReadonlySet<string> = new Set()) =>
  entry.itemId === other.itemId && entry.size === other.size
  && entry.paid === other.paid
  // Entries with uses count down on their own, so they never merge.
  && entry.usesTotal === undefined && other.usesTotal === undefined
  && entry.activationState === undefined && other.activationState === undefined
  && entry.spellId === other.spellId && entry.spellLevel === other.spellLevel && entry.casterLevel === other.casterLevel && entry.spellKind === other.spellKind
  && entry.cursed === other.cursed && entry.broken === other.broken && entry.breakCause === other.breakCause
  && !entry.battered && !other.battered
  && entry.poisonId === other.poisonId && entry.harvested === other.harvested && entry.poisonDc === other.poisonDc
  && entry.poisoned?.itemId === other.poisoned?.itemId && entry.poisoned?.dc === other.poisoned?.dc
  && entry.strengthRating === other.strengthRating && entry.location === other.location && !entry.grip && !other.grip
  && entry.worn === other.worn
  && entry.container === other.container && !holders.has(entry.key) && !holders.has(other.key)
  && customKey(entry) === customKey(other);

const customNames = ['masterwork', 'material', 'strengthened', 'enhancement', 'abilities', 'choices', 'second', 'spikes', 'throwing', 'amentum', 'barding',
  'modification', 'modificationChoice', 'kilt'] as const;
const withoutCustom = (entry: InventoryEntry): InventoryEntry => {
  const copy = { ...entry };
  for (const name of customNames) delete copy[name];
  return copy;
};
/** Market price in cp for one unit of an entry. */
export const entryPrice = (catalog: Catalog, entry: InventoryEntry) => customPrice(catalog, entry);

export function merge(entries: InventoryEntry[], added: InventoryEntry, holders: ReadonlySet<string> = holdersOf(entries)): InventoryEntry[] {
  const index = entries.findIndex((entry) => sameStack(entry, added, holders));
  if (index < 0) return [...entries, added];
  return entries.map((entry, at) => at === index ? { ...entry, quantity: entry.quantity + added.quantity } : entry);
}

export interface Purchase {
  itemId: string; quantity: number; size: 'small' | 'medium'; strengthRating?: number; free?: boolean; custom?: Customization;
  price?: number;
  /** The house rule: basic ammunition costs nothing. */
  freeAmmo?: boolean;
  /** Potions, scrolls and wands: the spell, and for a wand its charges (1 to 50, default 50). */
  spell?: { spellId: string; casterLevel: number; kind?: SpellKind; charges?: number; craftedBasis?: { level: number; minCl: number } };
  /** Made by the crafter: costs nothing and is logged as crafted. */
  crafted?: true;
  /** A spell item from a failed crafting check. */
  cursed?: true;
  tableEffect?: true;
  /** Antivenom: the poison it is made for. */
  poisonId?: string;
  /** A harvested poison dose: the ISO time of the harvest. */
  harvested?: string;
}

function acquireKit(inventory: Inventory, catalog: Catalog, kit: Gear & { kit: NonNullable<Gear['kit']> },
  purchase: Purchase, ids: Ids, price: number): Outcome {
  const { quantity, size, free } = purchase;
  const cost = free ? 0 : price * quantity;
  if (!safe(cost) || !safe(quantity * kit.kit.length)) return refuse('That quantity is too large.');
  const problem = purchaseBalanceProblem(inventory, cost);
  if (problem) return refuse(problem);

  let unpacked = inventory;
  const parts: NonNullable<InventoryTransaction['parts']> = [];
  for (let copy = 0; copy < quantity; copy += 1) {
    for (const content of kit.kit) {
      const spell = content.spell && catalog.spells.find(({ id }) => id === content.spell);
      const holder = find(catalog, content.item);
      const form = holder?.type === 'spell-item' ? holder.form : 'potion';
      const basis = spell ? spellItemBasis(catalog, spell, form, content.kind) : undefined;
      if (content.spell && !basis) return refuse('A kit spell is not in the catalog.');
      const suffix = `-k${parts.length + 1}`;
      const result = acquire(unpacked, catalog, {
        itemId: content.item, quantity: content.quantity ?? 1, size, free: true,
        ...(spell && basis ? { spell: {
          spellId: spell.id, casterLevel: basis.minCl, ...(content.kind ? { kind: content.kind } : {}),
          ...(content.uses ? { charges: content.uses } : {}),
        } } : {}),
        ...(content.custom ? { custom: content.custom } : {}),
      }, { key: ids.key + suffix, id: ids.id + suffix, at: ids.at });
      if (!result.ok) return result;
      const transaction = result.inventory.log.at(-1)!;
      parts.push({ key: transaction.key!, quantity: transaction.quantity! });
      unpacked = { ...unpacked, entries: result.inventory.entries };
    }
  }
  const extras = kit.note?.split('Not included as items: ')[1]?.replace(/\.$/, '');
  const label = `${free ? 'Looted' : 'Bought'} ${quantity > 1 ? `${quantity} ` : ''}${kit.name}${extras ? `; not included as items: ${extras}` : ''}`;
  return payExpense(unpacked, cost, {
    id: ids.id, at: ids.at, itemId: kit.id, kind: free ? 'loot' : 'buy', label, quantity, parts,
  });
}

/** The customization fields a specific item stores on its entry. */
function fixedFields(fixed: NonNullable<ReturnType<typeof fixedOf>>): Customization {
  const fields: Customization = {
    enhancement: fixed.enhancement || undefined, abilities: fixed.abilities, choices: fixed.choices, material: fixed.material,
    ...('second' in fixed ? { second: fixed.second } : {}), ...('spikes' in fixed && fixed.spikes ? { spikes: true } : {}),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Customization;
}

export function acquire(inventory: Inventory, catalog: Catalog, purchase: Purchase, ids: Ids): Outcome {
  const item = find(catalog, purchase.itemId);
  if (!item) return refuse('That item is not in the catalog.');
  if (!Number.isInteger(purchase.quantity) || purchase.quantity < 1) return refuse('Enter a quantity of at least 1.');
  if ((item.uses || item.activationResources || item.singleUnit) && purchase.quantity !== 1) {
    return refuse(`${item.name} is bought one at a time.`);
  }
  if (item.lootOnly && !purchase.free && !purchase.crafted) return refuse(`${item.name} has no market price. Loot it instead.`);
  const antivenom = item.type === 'gear' && item.antivenom;
  const poisonFor = antivenom ? find(catalog, purchase.poisonId ?? '') : undefined;
  if (antivenom && (poisonFor?.type !== 'gear' || !poisonFor.poison)) return refuse('Choose the poison this antivenom is for.');
  let paid: number | undefined;
  if (item.type === 'gear') {
    if (item.priceRange) {
      paid = purchase.price ?? item.priceRange.min;
      const problem = priceRangeProblem(paid, item.priceRange);
      if (problem) return refuse(problem);
    }
    if (item.kit) return acquireKit(inventory, catalog, { ...item, kit: item.kit }, purchase, ids, paid ?? item.price);
  }
  const fixed = fixedOf(item);
  const rated = item.id === 'composite-longbow' || item.id === 'composite-shortbow';
  const strengthRating = rated ? purchase.strengthRating ?? 0 : fixed && 'strengthRating' in fixed ? fixed.strengthRating : undefined;
  if (fixed && purchase.custom) return refuse('Its magic is fixed.');
  const custom = fixed ? fixedFields(fixed) : normalizeCustom(catalog, purchase.custom ?? {});
  let spellFields: Pick<InventoryEntry, 'spellId' | 'spellLevel' | 'casterLevel' | 'spellKind' | 'cursed'> = {};
  let charges: number | undefined;
  if (item.type === 'spell-item') {
    const spell = purchase.spell && catalog.spells.find(({ id }) => id === purchase.spell!.spellId);
    if (!purchase.spell || !spell) return refuse('Choose a spell.');
    const kinds = item.form === 'scroll' ? scrollKinds(spell) : [];
    const kind = item.form === 'scroll' ? purchase.spell.kind ?? (kinds.length === 1 ? kinds[0] : undefined) : undefined;
    const craftedBasis = purchase.crafted ? purchase.spell.craftedBasis : undefined;
    if (item.form === 'scroll' && (!kind || (!craftedBasis && !kinds.includes(kind)))) return refuse('Choose arcane or divine.');
    const basis = craftedBasis ?? spellItemBasis(catalog, spell, item.form, kind);
    if (!basis) return refuse(`${spell.name} can't be made into a ${item.form}.`);
    const casterLevel = purchase.spell.casterLevel;
    if (!Number.isInteger(casterLevel) || casterLevel < basis.minCl || casterLevel > 20) {
      return refuse(`Choose a caster level from ${basis.minCl} to 20.`);
    }
    charges = item.form === 'wand' ? purchase.spell.charges ?? wandCharges : undefined;
    if (charges !== undefined && (!Number.isInteger(charges) || charges < 1 || charges > wandCharges)) return refuse('Choose from 1 to 50 charges.');
    if (item.form === 'wand' && purchase.quantity !== 1) return refuse('Wands are bought one at a time.');
    spellFields = { spellId: spell.id, casterLevel, ...(craftedBasis ? { spellLevel: craftedBasis.level } : {}), ...(kind ? { spellKind: kind } : {}), ...(purchase.cursed ? { cursed: true as const } : {}) };
  }
  const wanted = { itemId: item.id, size: purchase.size, strengthRating, ...spellFields,
    ...(item.type === 'wondrous' ? { choices: purchase.custom?.choices } : custom) };
  const problem = fixed ? undefined : validateCustomization(catalog, { ...wanted, strengthened: purchase.custom?.strengthened });
  if (problem) return refuse(problem);
  const unit = item.type === 'spell-item' && item.form === 'wand' && spellFields.spellId
    ? spellItemPrice('wand', spellFields.spellLevel ?? spellItemBasis(catalog, catalog.spells.find(({ id }) => id === spellFields.spellId)!, 'wand')!.level,
      spellFields.casterLevel!, charges)
    : customPrice(catalog, { ...wanted, paid, ...(poisonFor ? { poisonId: poisonFor.id } : {}) });
  const cost = purchase.free || purchase.crafted || (purchase.freeAmmo && isBasicAmmo(wanted, item)) ? 0 : unit * purchase.quantity;
  const held = inventory.entries.filter((entry) => entry.itemId === item.id).reduce((sum, entry) => sum + entry.quantity, 0);
  if (!safe(purchase.quantity + held) || !safe(cost)) return refuse('That quantity is too large.');
  const balanceProblem = purchaseBalanceProblem(inventory, cost);
  if (balanceProblem) return refuse(balanceProblem);
  const added: InventoryEntry = {
    key: ids.key, itemId: item.id, quantity: purchase.quantity, location: 'carried', size: purchase.size,
    ...(paid === undefined ? {} : { paid }),
    ...(strengthRating === undefined ? {} : { strengthRating }),
    ...(item.type === 'wondrous' ? (purchase.custom?.choices ? { choices: purchase.custom.choices } : {}) : custom),
    ...spellFields,
    ...(item.type === 'spell-item' && item.form === 'wand' ? { usesLeft: charges!, usesTotal: wandCharges }
      : item.uses ? { usesLeft: item.uses.count, usesTotal: item.uses.count } : {}),
    // A copy with its own resources never joins a stack.
    ...(item.activationResources || item.singleUnit ? { activationState: {} } : {}),
    ...(poisonFor ? { poisonId: poisonFor.id } : {}),
    ...(purchase.harvested && item.type === 'gear' && item.poison ? { harvested: purchase.harvested } : {}),
  };
  const entries = merge(inventory.entries, added);
  const target = entries.find((entry) => entry.key === added.key)
    ?? entries.find((entry) => sameStack(entry, added, holdersOf(inventory.entries)))!;
  const verb = purchase.crafted ? 'Crafted' : added.harvested ? 'Harvested' : purchase.free ? 'Looted' : 'Bought';
  const label = `${verb} ${purchase.quantity > 1 ? `${purchase.quantity} ` : ''}${customName(catalog, added)}`;
  return {
    ok: true,
    inventory: log(withLog(entries, { ...inventory, coins: inventory.coins - cost }), {
      id: ids.id, at: ids.at, kind: purchase.crafted ? 'crafted' : purchase.free ? 'loot' : 'buy', label, cp: 0 - cost,
      key: target.key, itemId: item.id, quantity: purchase.quantity,
      ...(purchase.tableEffect ? { tableEffect: true as const } : {}),
    }),
  };
}

interface RemoveOptions { freeAmmo?: boolean; scrapGp?: number; crafting?: Crafting }

function remove(inventory: Inventory, catalog: Catalog, key: string, quantity: number, kind: 'sell' | 'discard', ids: Ids,
  options: RemoveOptions = {}): Outcome {
  if (key === gunsmithUpgradeKey(options.crafting)) return refuse('Finish or cancel this firearm’s restoration first.');
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > entry.quantity) return refuse(`Choose a quantity from 1 to ${entry.quantity}.`);
  const contents = inventory.entries.filter((candidate) => candidate.container === key);
  if (contents.length && quantity < entry.quantity) {
    return refuse(`Take everything out of the ${item.name} before ${kind === 'sell' ? 'selling' : 'discarding'} part of the stack.`);
  }
  if (kind === 'sell' && item.lootOnly) return refuse(`${item.name} has no market price, so it can't be sold.`);
  const percent = options.freeAmmo && isBasicAmmo(entry, item) ? 0 : item.tradeGood ? 100 : inventory.sellPercent ?? 50;
  const scrap = options.scrapGp;
  if (kind === 'sell' && entry.battered && (quantity !== 1 || scrap === undefined || !Number.isInteger(scrap) || scrap < 4 || scrap > 40)) {
    return refuse('Enter the 4d10 gp scrap roll (4 to 40).');
  }
  const value = entry.battered ? (scrap ?? 0) * 100 : entry.usesTotal === undefined ? Math.floor(entryPrice(catalog, entry) * quantity * percent / 100)
    : Math.floor(entryPrice(catalog, entry) * quantity * (entry.usesLeft ?? 0) * percent / (entry.usesTotal * 100));
  const loosened = inventory.entries.map((candidate) => candidate.container === key ? withoutContainer(candidate) : candidate);
  const entries = quantity === entry.quantity
    ? loosened.filter((candidate) => candidate.key !== key)
    : loosened.map((candidate) => candidate.key === key ? { ...candidate, quantity: candidate.quantity - quantity } : candidate);
  const name = `${quantity > 1 ? `${quantity} ` : ''}${customName(catalog, entry)}`;
  const gained = kind === 'sell' ? value : 0;
  return {
    ok: true,
    inventory: log(withLog(entries, { ...inventory, coins: inventory.coins + gained }), {
      id: ids.id, at: ids.at, kind, cp: gained, key, itemId: item.id, quantity,
      label: kind === 'sell' ? `Sold ${name} for ${formatCoins(value)}` : `Discarded ${name}`,
      entry: { ...entry, quantity }, ...(contents.length ? { released: contents.map(({ key: held }) => held) } : {}),
    }),
  };
}
export const sell = (inventory: Inventory, catalog: Catalog, key: string, quantity: number, ids: Ids, options: RemoveOptions = {}) =>
  remove(inventory, catalog, key, quantity, 'sell', ids, options);
export const discard = (inventory: Inventory, catalog: Catalog, key: string, quantity: number, ids: Ids, options: RemoveOptions = {}) =>
  remove(inventory, catalog, key, quantity, 'discard', ids, options);

/** Removes an entry whose item is not in the catalog (for example a turned-off source). Undo puts it back. */
export function removeEntry(inventory: Inventory, key: string, label: string, now: string, id: string): Inventory {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry) return inventory;
  const released = inventory.entries.filter((candidate) => candidate.container === key).map(({ key: held }) => held);
  const entries = inventory.entries.filter((candidate) => candidate.key !== key)
    .map((candidate) => candidate.container === key ? withoutContainer(candidate) : candidate);
  return log({ ...inventory, entries }, {
    id, at: now, kind: 'discard', label: `Removed ${label}`, cp: 0, key, entry, ...(released.length ? { released } : {}),
  });
}

const isConsumable = (item: Item) => item.type === 'ammunition' || item.consumable === true;

/** Spends one unit of a consumable, or one use of an item with uses. An entry with uses stays at 0. */
export function use(inventory: Inventory, catalog: Catalog, key: string, ids: Ids, options: { anyUnit?: true } = {}): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  let entries: InventoryEntry[];
  let label: string;
  if (entry.usesTotal !== undefined) {
    const left = entry.usesLeft ?? 0;
    if (left < 1) return refuse('No uses left.');
    entries = inventory.entries.map((candidate) => candidate === entry ? { ...entry, usesLeft: left - 1 } : candidate);
    label = `Used ${customName(catalog, entry)} (${left - 1} of ${entry.usesTotal} left)`;
  } else if (isConsumable(item) || options.anyUnit) {
    entries = entry.quantity === 1 ? inventory.entries.filter((candidate) => candidate !== entry)
      : inventory.entries.map((candidate) => candidate === entry ? { ...entry, quantity: entry.quantity - 1 } : candidate);
    label = `Used 1 ${customName(catalog, entry)}`;
  } else return refuse('This item has no uses to spend.');
  return {
    ok: true,
    inventory: log(withLog(entries, inventory), {
      id: ids.id, at: ids.at, kind: 'use', label, cp: 0, key, itemId: item.id, quantity: 1, entry,
    }),
  };
}

/** Sets or clears the broken condition of a firearm; one unit of a stack is split off. Writes no log entry. */
export function setBroken(inventory: Inventory, catalog: Catalog, key: string, broken: boolean, ids: Ids, cause?: InventoryEntry['breakCause']): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || item?.type !== 'weapon' || !item.firearm) return refuse('Only firearms can be broken.');
  if (Boolean(entry.broken) === broken && (!cause || cause === entry.breakCause)) return { ok: true, inventory };
  const flagged = (value: InventoryEntry): InventoryEntry => {
    const { broken: _flag, breakCause: _cause, ...rest } = value;
    return broken ? { ...rest, broken: true, ...(cause ? { breakCause: cause } : {}) } : rest;
  };
  const split = entry.quantity > 1;
  const changed = split ? flagged({ ...entry, key: ids.key, quantity: 1 }) : flagged(entry);
  const others = inventory.entries.filter((candidate) => candidate !== entry);
  const holders = holdersOf(inventory.entries);
  const twin = others.find((candidate) => sameStack(candidate, changed, holders));
  if (twin) {
    const entries = inventory.entries.flatMap((candidate): InventoryEntry[] => {
      if (candidate === twin) return [{ ...twin, quantity: twin.quantity + 1 }];
      if (candidate === entry) return split ? [{ ...entry, quantity: entry.quantity - 1 }] : [];
      return [candidate];
    });
    return { ok: true, inventory: { ...inventory, entries } };
  }
  const entries = inventory.entries.flatMap((candidate): InventoryEntry[] => {
    if (candidate !== entry) return [candidate];
    return split ? [{ ...entry, quantity: entry.quantity - 1 }, changed] : [changed];
  });
  return { ok: true, inventory: { ...inventory, entries } };
}

/** Sets the remaining and total uses of an entry that has uses. Writes no log entry. */
export function setUses(inventory: Inventory, key: string, left: number, total: number): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry || entry.usesTotal === undefined) return refuse('This item has no uses to set.');
  if (!Number.isInteger(total) || total < 1 || total > 100) return refuse('Total uses must be a whole number from 1 to 100.');
  if (!Number.isInteger(left) || left < 0 || left > total) return refuse(`Uses left must be a whole number from 0 to ${total}.`);
  return { ok: true, inventory: { ...inventory, entries: inventory.entries.map((candidate) => candidate === entry ? { ...entry, usesLeft: left, usesTotal: total } : candidate) } };
}

/** Saves the skill or maneuver chosen for an item with `pick` that has none yet, and merges the entry with an equal stack. */
export function setPick(inventory: Inventory, catalog: Catalog, key: string, value: string): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry) return refuse('That item is no longer in your inventory.');
  const item = find(catalog, entry.itemId);
  if (!item?.pick) return refuse(`${item?.name ?? 'That item'} has nothing to choose.`);
  const pool = item.pick.kind === 'skill' ? catalog.skills.map(({ id }) => id) : Object.keys(maneuverNames);
  if (!pool.includes(value)) return refuse(item.pick.kind === 'skill' ? 'Choose a skill.' : 'Choose a maneuver.');
  if (entry.choices?.pick) return refuse('The choice is already made.');
  const updated: InventoryEntry = { ...entry, choices: { ...entry.choices, pick: value } };
  const others = inventory.entries.filter((candidate) => candidate !== entry);
  return { ok: true, inventory: { ...inventory, entries: merge(others, updated) } };
}

export const handsUsed = (entry: InventoryEntry, item: Item | undefined) => {
  if (!item || entry.location !== 'equipped') return { main: false, off: false };
  if (item.type === 'weapon' || (item.type === 'gear' && entry.form)) {
    return entry.grip === 'two-handed' ? { main: true, off: true } : { main: entry.grip === 'main', off: entry.grip === 'off' };
  }
  if (item.type === 'shield' && !item.handsFree) return { main: false, off: true };
  return { main: false, off: false };
};

function takeOne(entries: InventoryEntry[], key: string, existingKeys: Set<string>) {
  const entry = entries.find((candidate) => candidate.key === key)!;
  if (entry.quantity === 1) return { entries, target: entry };
  let counter = 1;
  while (existingKeys.has(`${key}~${counter}`)) counter += 1;
  const split: InventoryEntry = { ...entry, key: `${key}~${counter}`, quantity: 1 };
  return {
    entries: [...entries.map((candidate) => candidate.key === key ? { ...candidate, quantity: candidate.quantity - 1 } : candidate), split],
    target: split,
  };
}

/** Puts armor, a shield, a weapon or a magic item in use, moving anything it conflicts with back to carried. */
export function equip(inventory: Inventory, catalog: Catalog, key: string, grip?: Grip): Outcome<{ moved: string[] }> {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  if (entry.barding) return refuse('Barding is worn by a mount. Put it on the animal instead.');
  if (item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'shield' && item.type !== 'wondrous' && !isContainer(item) && !isHoldableGear(item)) {
    return refuse(`${item.name} can't be equipped.`);
  }
  if (item.type === 'weapon') {
    if (item.wornAttack) return refuse(`${item.name} is worn, not held.`);
    if (!grip || !allowedGrips(item).includes(grip)) return refuse(`${item.name} can't be held that way.`);
  }
  const { entries: split, target } = takeOne(inventory.entries, key, new Set(inventory.entries.map((candidate) => candidate.key)));
  const wanted = handsUsed({ ...target, location: 'equipped', grip }, item);
  // A full slot gives up its oldest item; rings fill two places.
  const displaced = new Set<string>();
  if (item.type === 'wondrous') {
    const capacity = item.slot === 'ring' ? 2 : 1;
    const sameSlot = split.filter((candidate) => candidate.key !== target.key && candidate.location === 'equipped'
      && (() => { const other = find(catalog, candidate.itemId); return other?.type === 'wondrous' && other.slot === item.slot; })());
    for (const candidate of sameSlot.slice(0, Math.max(0, sameSlot.length - (capacity - 1)))) displaced.add(candidate.key);
  }
  const moved: string[] = [];
  const entries = split.map((candidate) => {
    if (candidate.key === target.key) return { ...withoutContainer(candidate), location: 'equipped' as const, ...(item.type === 'weapon' ? { grip } : {}) };
    if (candidate.location !== 'equipped') return candidate;
    const other = find(catalog, candidate.itemId);
    const hands = handsUsed(candidate, other);
    const conflict = (item.type === 'armor' && other?.type === 'armor')
      || (item.type === 'shield' && other?.type === 'shield')
      || (wanted.main && hands.main) || (wanted.off && hands.off) || displaced.has(candidate.key);
    if (!conflict) return candidate;
    moved.push(customName(catalog, candidate));
    return { ...withoutUse(candidate), location: 'carried' as const };
  });
  // Moved items merge back into matching carried stacks.
  const holders = holdersOf(inventory.entries);
  const merged = entries.reduce<InventoryEntry[]>((all, candidate) => candidate.location === 'carried' && !candidate.grip
    ? merge(all, candidate, holders) : [...all, candidate], []);
  return { ok: true, inventory: { ...inventory, entries: merged }, moved };
}

/** Wears one unit of mundane gear on a body slot. It displaces nothing and writes no log entry. */
export function wear(inventory: Inventory, catalog: Catalog, key: string, slot: WornSlot): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  if (!isWearable(item)) return refuse(`${item.name} can't be worn.`);
  if (!wornSlots.includes(slot)) return refuse('Choose where to wear it.');
  const weaponSlot = wornSlotFor(item);
  if (weaponSlot && slot !== weaponSlot && item.type === 'weapon') return refuse(`Wear ${item.name} on the ${item.wornAttack}.`);
  const { entries: split, target } = takeOne(inventory.entries, key, new Set(inventory.entries.map((candidate) => candidate.key)));
  const holders = holdersOf(inventory.entries);
  const moved: InventoryEntry = { ...withoutContainer(target), location: 'equipped', worn: slot };
  const rest = split.filter((candidate) => candidate.key !== target.key);
  return { ok: true, inventory: { ...inventory, entries: merge(rest, moved, holders) } };
}

export interface CustomizeOptions { free?: boolean; crafting?: Crafting }

/** Changes the customization of an owned item and charges the price difference; a downgrade is free and refunds nothing. */
export function customize(inventory: Inventory, catalog: Catalog, key: string, custom: Customization, options: CustomizeOptions, ids: Ids): Outcome {
  if (key === gunsmithUpgradeKey(options.crafting)) return refuse('Finish or cancel this firearm’s restoration first.');
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  if (!isCustomizable(item)) return refuse(`${item.name} can't be customized.`);
  const next = normalizeCustom(catalog, custom);
  const problem = validateCustomization(catalog, {
    itemId: item.id, size: entry.size, strengthRating: entry.strengthRating, ...next, strengthened: custom.strengthened,
  });
  if (problem) return refuse(problem);
  const wholeStack = item.type === 'ammunition';
  const quantity = wholeStack ? entry.quantity : 1;
  const changed: InventoryEntry = { ...withoutCustom(entry), ...next };
  const cost = options.free ? 0 : Math.max(0, customPrice(catalog, changed) - customPrice(catalog, entry)) * quantity;
  if (!safe(cost)) return refuse('That amount is too large.');
  if (cost > inventory.coins && !inventory.allowDebt) return refuse(`Costs ${formatCoins(cost)}; you have ${formatCoins(inventory.coins)}.`);
  const { entries: split, target } = wholeStack ? { entries: inventory.entries, target: entry }
    : takeOne(inventory.entries, key, new Set(inventory.entries.map((candidate) => candidate.key)));
  const entries = split.map((candidate) => candidate.key === target.key ? { ...withoutCustom(candidate), ...next } : candidate);
  const label = `Upgraded ${customName(catalog, entry)} to ${customName(catalog, changed)}${options.free ? ' (looted)' : ''}`;
  return {
    ok: true,
    inventory: log(withLog(entries, { ...inventory, coins: inventory.coins - cost }), {
      id: ids.id, at: ids.at, kind: 'upgrade', label, cp: 0 - cost, key: target.key, itemId: item.id, quantity,
      entry: { ...entry, key: target.key, quantity },
    }),
  };
}

export function setLocation(inventory: Inventory, key: string, location: 'carried' | 'stored'): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry) return refuse('That item is no longer in your inventory.');
  const base = withoutUse(entry);
  // Stored gear is not in a container, and a stored container empties out.
  const moved: InventoryEntry = location === 'stored' ? withoutContainer({ ...base, location }) : { ...base, location };
  const released = inventory.entries.map((candidate) =>
    location === 'stored' && candidate.container === key ? withoutContainer(candidate) : candidate);
  const holders = holdersOf(released);
  const twin = released.find((candidate) => candidate.key !== key && sameStack(candidate, moved, holders));
  const entries = twin
    ? released.filter((candidate) => candidate.key !== key)
      .map((candidate) => candidate === twin ? { ...candidate, quantity: candidate.quantity + moved.quantity } : candidate)
    : released.map((candidate) => candidate.key === key ? moved : candidate);
  return { ok: true, inventory: { ...inventory, entries } };
}

/** Where an equippable entry can go. `slot` is a magic item's slot; `wear` is a body slot for mundane gear. */
export type EquipLocation =
  | { kind: 'grip'; grip: Grip }
  | { kind: 'slot'; slot: Slot }
  | { kind: 'wear'; slot: WornSlot }
  | { kind: 'armor' }
  | { kind: 'shield' }
  | { kind: 'hold' }
  | { kind: 'container' };

export function handsTaken(inventory: Inventory | undefined, catalog: Catalog, exceptKey?: string) {
  const taken = { main: false, off: false };
  for (const entry of inventory?.entries ?? []) {
    if (entry.key === exceptKey) continue;
    const used = handsUsed(entry, find(catalog, entry.itemId));
    taken.main ||= used.main;
    taken.off ||= used.off;
  }
  return taken;
}

/** The one place a single click puts an item, or undefined when the player has to choose. */
export function suggestedLocation(entry: InventoryEntry, item: Item, inventory: Inventory, catalog: Catalog): EquipLocation | undefined {
  const weaponSlot = wornSlotFor(item);
  if (weaponSlot) return { kind: 'wear', slot: weaponSlot };
  if (item.type === 'weapon') {
    const grips = allowedGrips(item);
    if (grips.length === 1 && grips[0] === 'two-handed') return { kind: 'grip', grip: 'two-handed' };
    const taken = handsTaken(inventory, catalog, entry.key);
    if (!taken.main || !grips.includes('off')) return { kind: 'grip', grip: 'main' };
    if (!taken.off) return { kind: 'grip', grip: 'off' };
    return { kind: 'grip', grip: 'main' };
  }
  if (item.type === 'wondrous') return { kind: 'slot', slot: item.slot };
  if (item.type === 'armor') return { kind: 'armor' };
  if (item.type === 'shield') return { kind: 'shield' };
  if (isContainer(item)) return { kind: 'container' };
  if (isWearable(item) && item.type === 'gear' && item.wear) return { kind: 'wear', slot: item.wear };
  return undefined;
}

/** Entries equipped in a body slot: magic items in that slot and mundane gear worn there, oldest first. */
export function slotOccupants(inventory: Inventory, catalog: Catalog, slot: WornSlot): InventoryEntry[] {
  return inventory.entries.filter((entry) => {
    if (entry.location !== 'equipped') return false;
    const item = find(catalog, entry.itemId);
    return item?.type === 'wondrous' ? item.slot === slot : entry.worn === slot;
  });
}

/** Display name of what equipping at a location would move back to Carried, or undefined when nothing moves. */
export function swapTarget(location: EquipLocation, inventory: Inventory, catalog: Catalog, exceptKey = ''): string | undefined {
  const equipped = inventory.entries.filter((entry) => entry.location === 'equipped' && entry.key !== exceptKey);
  const named = (entries: InventoryEntry[]) => entries.length ? entries.map((entry) => customName(catalog, entry)).join(' and ') : undefined;
  if (location.kind === 'slot') {
    const same = equipped.filter((entry) => { const other = find(catalog, entry.itemId); return other?.type === 'wondrous' && other.slot === location.slot; });
    const capacity = location.slot === 'ring' ? 2 : 1;
    return same.length >= capacity ? named(same.slice(0, same.length - capacity + 1)) : undefined;
  }
  if (location.kind === 'armor') return named(equipped.filter((entry) => find(catalog, entry.itemId)?.type === 'armor'));
  if (location.kind === 'shield') return named(equipped.filter((entry) => find(catalog, entry.itemId)?.type === 'shield'));
  if (location.kind === 'grip') {
    const wanted = location.grip === 'two-handed' ? { main: true, off: true } : { main: location.grip === 'main', off: location.grip === 'off' };
    return named(equipped.filter((entry) => {
      const used = handsUsed(entry, find(catalog, entry.itemId));
      return (wanted.main && used.main) || (wanted.off && used.off);
    }));
  }
  return undefined;
}

/** Equips or wears an entry at a location through `equip` and `wear`. */
export function equipAt(inventory: Inventory, catalog: Catalog, key: string, location: EquipLocation): Outcome<{ moved: string[] }> {
  if (location.kind === 'wear') {
    const outcome = wear(inventory, catalog, key, location.slot);
    return outcome.ok ? { ...outcome, moved: [] } : outcome;
  }
  return equip(inventory, catalog, key, location.kind === 'grip' ? location.grip : undefined);
}

export const isHoldableGear = (item: Item) => item.type === 'gear' && Boolean(item.holdable || item.heldEffects?.length
  || item.weaponForms?.length || item.activations?.some(({ placement }) => placement === 'held'));
export const unequip = (inventory: Inventory, key: string) => setLocation(inventory, key, 'carried');

const poundsText = (pounds: number) => String(Math.round(pounds * 100) / 100);

/** Moves a carried entry into an equipped container, splitting the stack when only some units go. */
export function putIn(inventory: Inventory, catalog: Catalog, key: string, containerKey: string, quantity?: number): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  const holder = inventory.entries.find((candidate) => candidate.key === containerKey);
  const item = entry && find(catalog, entry.itemId);
  const holderItem = holder && find(catalog, holder.itemId);
  if (!entry || !item) return refuse('That item is no longer in your inventory.');
  if (!holder || !isContainer(holderItem) || holder.location !== 'equipped') return refuse('Choose an equipped container.');
  if (isContainer(item)) return refuse("A container can't go inside another container.");
  if (entry.location !== 'carried') return refuse('Only carried items can go in a container.');
  const animal = carryingAnimal(holderItem);
  // A mount wears one barding, so a stack of barding goes on one at a time.
  const count = quantity ?? (animal && entry.barding ? 1 : entry.quantity);
  if (!Number.isInteger(count) || count < 1 || count > entry.quantity) return refuse(`Choose a quantity from 1 to ${entry.quantity}.`);
  const contents = inventory.entries.filter((candidate) => candidate.container === containerKey);
  if (animal && entry.barding) {
    if (count > 1) return refuse(`${holderItem.name} wears one barding.`);
    const size = entry.barding === 'large' ? 'Large' : 'Medium';
    if (animal.size !== entry.barding) return refuse(`${customName(catalog, entry)} fits a ${size} mount.`);
    if (contents.some((candidate) => candidate.barding)) return refuse(`${holderItem.name} already wears barding.`);
  }
  const held = contents.reduce((sum, candidate) => sum + entryWeight(catalog, candidate) * candidate.quantity, 0);
  const total = held + entryWeight(catalog, entry) * count;
  if (animal) {
    const { heavy } = animalLimits(animal);
    if (total > heavy) return refuse(`${holderItem.name} can carry up to ${heavy} lb.; this would make ${poundsText(total)} lb.`);
  }
  const capacity = holderItem.container.pounds;
  if (capacity !== undefined && total > capacity) {
    return refuse(`${holderItem.name} hold up to ${capacity} lb; this would make ${poundsText(total)} lb.`);
  }
  const keys = new Set(inventory.entries.map((candidate) => candidate.key));
  let counter = 1;
  while (keys.has(`${key}~${counter}`)) counter += 1;
  const whole = count === entry.quantity;
  const moved: InventoryEntry = { ...entry, key: whole ? key : `${key}~${counter}`, quantity: count, container: containerKey };
  const rest = whole ? inventory.entries.filter((candidate) => candidate.key !== key)
    : inventory.entries.map((candidate) => candidate.key === key ? { ...candidate, quantity: candidate.quantity - count } : candidate);
  return { ok: true, inventory: { ...inventory, entries: merge(rest, moved, holdersOf(inventory.entries)) } };
}

export function takeOut(inventory: Inventory, key: string): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry?.container) return refuse('That item is not in a container.');
  const rest = inventory.entries.filter((candidate) => candidate.key !== key);
  return { ok: true, inventory: { ...inventory, entries: merge(rest, withoutContainer(entry), holdersOf(inventory.entries)) } };
}

export function setAllowDebt(inventory: Inventory, allowDebt: boolean): Outcome {
  return { ok: true, inventory: { ...inventory, allowDebt } };
}

export function setSellPercent(inventory: Inventory, percent: number): Outcome {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return refuse('Enter a whole percentage from 0 to 100.');
  return { ok: true, inventory: { ...inventory, sellPercent: percent } };
}


export type ScribeSource = NonNullable<InventoryTransaction['source']>;
/** Cost in cp of writing a spell of this level into a spellbook: 5 gp for a cantrip, otherwise 10 gp × level². */
export const scribeCost = (spellLevel: number) => spellLevel === 0 ? 500 : spellLevel * spellLevel * 1000;
const scribeLabels: Record<ScribeSource, string> = { scroll: 'from a scroll', spellbook: 'from another spellbook', other: 'by research' };

export type SpellbookClass = 'wizard' | 'magus' | 'alchemist' | 'investigator';
type BookLevels = { spellLevels?: Record<string, number> };

/** Writes a spell into the chosen spellbook. The book is derived from the log. */
export function scribe(inventory: Inventory, catalog: Catalog, spellId: string, source: ScribeSource,
  options: { free?: boolean; book?: ReadonlySet<string>; casting?: BookLevels; abilityScore?: number | null;
    accessConfirmed?: boolean; studySucceeded?: boolean; wizardBook?: boolean },
  ids: Ids, owner: SpellbookClass = 'wizard'): Outcome {
  const spell = catalog.spells.find(({ id }) => id === spellId);
  const level = spell?.levels[owner];
  if (!spell || level === undefined) return refuse(`That spell is not on the ${owner} list.`);
  if (isExtractCaster(owner)) {
    if (source !== 'spellbook' || !options.accessConfirmed || !options.studySucceeded || options.free) {
      return refuse('Confirm access to a book and a successful study check before copying a formula. A failed check can be retried in one week.');
    }
    if (options.wizardBook && spell.levels.wizard === undefined) return refuse('That formula is not in a Wizard spellbook.');
  }
  const book = options.book ?? spellbookIds({ inventory }, catalog, undefined, owner);
  if (book.has(spellId)) return refuse('That spell is already in your spellbook.');
  if ((owner === 'magus' || isExtractCaster(owner)) && options.abilityScore !== undefined && (options.abilityScore ?? 0) < 10 + level) {
    return refuse(`Needs Intelligence ${10 + level} to add that spell.`);
  }
  const pages = pageProblem(catalog, book, spellId, owner, options.casting);
  if (pages) return refuse(pages);
  const cost = options.free ? 0 : scribeCost(level);
  if (cost > inventory.coins && !inventory.allowDebt) return refuse(`Costs ${formatCoins(cost)}; you have ${formatCoins(inventory.coins)}.`);
  return {
    ok: true,
    inventory: log({ ...inventory, coins: inventory.coins - cost }, {
      id: ids.id, at: ids.at, kind: 'scribe', label: `Scribed ${spell.name} ${scribeLabels[source]}`, cp: 0 - cost, spellId, source,
      ...(owner !== 'wizard' ? { spellbookClass: owner } : {}),
    }),
  };
}

export const spellbookCapacity = 100;
/** Granted (starting cantrips), learned and scribed spells of one class. */
export function spellbookIds(choices: Pick<CharacterChoices, 'inventory'>, catalog: Catalog,
  casting: { granted: Spell[]; learned: Spell[] } | undefined, owner: SpellbookClass | 'witch' = 'wizard'): Set<string> {
  const known = new Set(catalog.spells.filter(({ levels }) => levels[owner] !== undefined).map(({ id }) => id));
  const ids = new Set<string>();
  for (const spell of [...casting?.granted ?? [], ...casting?.learned ?? []]) ids.add(spell.id);
  for (const transaction of choices.inventory?.log ?? []) {
    if (owner === 'witch' && transaction.kind === 'learn-witch' && !transaction.undone
      && transaction.witchLearning?.learned && known.has(transaction.witchLearning.spellId)) {
      ids.add(transaction.witchLearning.spellId);
    }
    if (transaction.kind === 'scribe' && (transaction.spellbookClass ?? 'wizard') === owner
      && !transaction.undone && transaction.spellId && known.has(transaction.spellId)) ids.add(transaction.spellId);
  }
  return ids;
}
/** One page per spell level, a cantrip takes one page. */
export const spellPages = (catalog: Catalog, spellId: string, owner: SpellbookClass = 'wizard', casting?: BookLevels) =>
  Math.max(1, casting?.spellLevels?.[spellId] ?? catalog.spells.find(({ id }) => id === spellId)?.levels[owner] ?? 1);
export const spellbookPages = (catalog: Catalog, ids: Iterable<string>, owner: SpellbookClass = 'wizard', casting?: BookLevels) =>
  [...ids].reduce((sum, id) => sum + spellPages(catalog, id, owner, casting), 0);
/** A refusal when the spell doesn't fit the pages that are left. */
export function pageProblem(catalog: Catalog, ids: Iterable<string>, spellId: string, owner: SpellbookClass = 'wizard',
  casting?: BookLevels): string | undefined {
  if (isExtractCaster(owner)) return undefined;
  const left = Math.max(0, spellbookCapacity - spellbookPages(catalog, ids, owner, casting));
  const needs = spellPages(catalog, spellId, owner, casting);
  if (needs <= left) return undefined;
  const name = catalog.spells.find(({ id }) => id === spellId)?.name ?? 'That spell';
  return `Your spellbook has room for ${left} more page${left === 1 ? '' : 's'}; ${name} needs ${needs}.`;
}

/** The log is stored oldest first. Reverses the newest transaction that is not already undone. */
export function undoLast(inventory: Inventory, catalog: Catalog): Outcome {
  const index = inventory.log.findLastIndex((transaction) => !transaction.undone);
  if (index < 0) return refuse('There is nothing to undo.');
  const transaction = inventory.log[index];
  if (transaction.kind === 'start') return refuse("Starting gold can't be undone. Use the gold field to correct it.");
  if (transaction.kind === 'craft' || transaction.kind === 'crafted') return refuse('Undo crafting on the Craft page.');
  if (transaction.kind === 'component') return refuse('Undo spell components on the At the table page.');
  if (transaction.tableEffect) return refuse(transaction.kind === 'use' ? 'Undo this item use immediately on the At the table page.'
    : 'Undo this action immediately on the At the table page.');
  const coins = inventory.coins - transaction.cp;
  if (coins < 0 && !inventory.allowDebt) return refuse(`Undoing this would leave you with ${formatCoins(coins)}.`);
  let entries = inventory.entries;
  if (transaction.kind === 'buy' || transaction.kind === 'loot' || transaction.kind === 'gunsmith-award') {
    const quantities = new Map<string, number>();
    for (const { key, quantity } of transaction.parts ?? [{ key: transaction.key ?? '', quantity: transaction.quantity ?? 0 }]) {
      quantities.set(key, (quantities.get(key) ?? 0) + quantity);
    }
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));
    for (const [key, quantity] of quantities) {
      const entry = byKey.get(key);
      if (!entry || entry.quantity < quantity) return refuse('The purchased items are no longer in your inventory.');
    }
    entries = entries.flatMap((entry) => {
      const quantity = quantities.get(entry.key);
      if (quantity === undefined) return [entry];
      return entry.quantity === quantity ? [] : [{ ...entry, quantity: entry.quantity - quantity }];
    });
    const remaining = new Set(entries.map(({ key }) => key));
    entries = entries.map((entry) => entry.container && !remaining.has(entry.container) ? withoutContainer(entry) : entry);
  } else if (transaction.kind === 'upgrade') {
    const previous = transaction.entry;
    const current = entries.find((candidate) => candidate.key === transaction.key);
    if (!previous || !current || current.quantity !== previous.quantity) return refuse('The upgraded item is no longer in your inventory.');
    const restored = { ...withoutCustom(current), ...Object.fromEntries(customNames.flatMap((name) => previous[name] === undefined ? [] : [[name, previous[name]]])) };
    const twin = entries.find((candidate) => candidate.key !== current.key && sameStack(candidate, restored, holdersOf(entries)));
    entries = twin
      ? entries.filter((candidate) => candidate.key !== current.key)
        .map((candidate) => candidate === twin ? { ...candidate, quantity: candidate.quantity + current.quantity } : candidate)
      : entries.map((candidate) => candidate.key === current.key ? restored : candidate);
  } else if (transaction.kind === 'learn-witch' && transaction.witchLearning?.method === 'scroll') {
    const snapshot = transaction.entry;
    if (!snapshot || transaction.quantity !== 1) return refuse('This scroll can no longer be restored.');
    const existing = entries.find(({ key }) => key === snapshot.key);
    if (existing && (!sameStack(existing, snapshot, holdersOf(entries)) || existing.location !== 'carried')) {
      return refuse('The scroll stack has changed.');
    }
    if (snapshot.container && !entries.some(({ key, location }) => key === snapshot.container && location === 'equipped')) {
      return refuse('The scroll’s container is no longer equipped.');
    }
    entries = existing
      ? entries.map((entry) => entry === existing ? { ...entry, quantity: entry.quantity + 1 } : entry)
      : merge(entries, { ...snapshot, quantity: 1 });
  } else if (transaction.kind === 'use') {
    const before = transaction.entry;
    if (!before) return refuse('This entry can no longer be undone.');
    const existing = entries.find((candidate) => candidate.key === before.key);
    entries = existing ? entries.map((candidate) => candidate === existing ? before : candidate)
      : merge(entries, { ...withoutUse(before), location: 'carried' });
  } else if (transaction.kind === 'sell' || transaction.kind === 'discard') {
    const restored = transaction.entry;
    if (!restored) return refuse('This entry can no longer be undone.');
    const existing = entries.find((candidate) => candidate.key === restored.key);
    const rest = withoutUse(restored);
    if (transaction.released?.length && !existing) {
      // A container comes back with its contents, as it was before the sale.
      entries = [...entries.map((candidate) => transaction.released!.includes(candidate.key) && candidate.location === 'carried'
        ? { ...candidate, container: restored.key } : candidate), { ...rest, location: 'carried' as const }];
    } else if (!existing) {
      entries = merge(entries, { ...rest, location: 'carried' });
    } else if (existing.location === 'equipped' || restored.location === 'equipped') {
      entries = merge(entries, { ...rest, location: 'carried' });
    } else {
      entries = entries.map((candidate) => candidate === existing ? { ...candidate, quantity: candidate.quantity + restored.quantity } : candidate);
    }
  }
  const marked = inventory.log.map((entry, at) => at === index ? { ...entry, undone: true } : entry);
  return { ok: true, inventory: { ...inventory, coins, entries, log: marked } };
}

export const startingWealth: Record<string, number> = {
  alchemist: 3, barbarian: 3, bard: 3, cleric: 4, druid: 2, fighter: 5, gunslinger: 5, investigator: 3, magus: 4, monk: 1, ninja: 4, oracle: 3, paladin: 5, ranger: 5, rogue: 4, shaman: 3, sorcerer: 2, witch: 3, wizard: 2,
};
export function startingGold(catalog: Catalog, classId: string) {
  const dice = startingWealth[classId];
  if (dice === undefined || !catalog.classes.some(({ id }) => id === classId)) return undefined;
  return { dice, averageCp: Math.round(dice * 3.5 * 10) * 100 };
}
export function startingWealthAdjustment(owned: readonly OwnedEffect[]) {
  let bonusCp = 0;
  let fixedCp: number | undefined;
  const sources = new Set<string>();
  for (const { effect, source } of owned) {
    if (effect.kind !== 'starting-wealth') continue;
    const cp = effect.gp * 100;
    if (effect.fixed) fixedCp = Math.max(fixedCp ?? 0, cp);
    else bonusCp += cp;
    sources.add(source);
  }
  return { bonusCp, fixedCp, sources: [...sources] };
}

export function rollStartingGold(dice: number, random: () => number = Math.random) {
  let total = 0;
  for (let index = 0; index < dice; index += 1) total += Math.floor(random() * 6) + 1;
  return total * 10 * 100;
}

const levelWealth = [0, 0, 1000, 3000, 6000, 10500, 16000, 23500, 33000, 46000, 62000, 82000, 108000, 140000, 185000, 240000,
  315000, 410000, 530000, 685000, 880000];
/** Reference wealth for a character level in copper pieces; level 1 has no table value. */
export function wealthByLevel(level: number) {
  return (levelWealth[Math.min(20, Math.max(1, level))] ?? 0) * 100;
}
