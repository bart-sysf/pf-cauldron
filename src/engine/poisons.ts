import type { AfflictionInterval, Catalog, Gear, Item, PoisonDamage, PoisonStats } from '../catalog/types';
import type { Inventory, InventoryEntry } from './character';
import { customName } from './customization';
import { acquire, sameStack, type Ids, type Outcome } from './inventory';

export const poisonUseFeatures = ['alchemist-poison-use', 'ninja-poison-use', 'drow-poison-use', 'vishkanya-poison-use'];
/** Poison use removes the risk of exposing yourself when applying or harvesting a poison. */
export const hasPoisonUse = (features: ReadonlySet<string>) => poisonUseFeatures.some((id) => features.has(id));

export type PoisonGear = Gear & { poison: PoisonStats };
export const isPoison = (item: Item | undefined): item is PoisonGear => item?.type === 'gear' && Boolean(item.poison);
const find = (catalog: Catalog, id: string) => catalog.items.find((item) => item.id === id);
const refuse = (message: string): { ok: false; message: string } => ({ ok: false, message });

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** `round`, `10 minutes`: one interval in words. */
export const intervalText = ({ count, unit }: AfflictionInterval) => count === 1 ? unit : plural(count, unit);

/** `1/round for 4 rounds`, `1/10 minutes for 6 saves`, `1/day until cured`. */
export function frequencyText(every: AfflictionInterval, saves: number | string | undefined): string {
  const head = `1/${intervalText(every)}`;
  if (saves === undefined) return `${head} until cured`;
  if (every.count !== 1) return `${head} for ${typeof saves === 'number' ? plural(saves, 'save') : `${saves} saves`}`;
  return `${head} for ${typeof saves === 'number' ? plural(saves, every.unit) : `${saves} ${every.unit}s`}`;
}

export const cureText = (cure: number | undefined) => cure ? `cure ${plural(cure, 'save')}` : 'no cure';

/** "Injury · Fort DC 14 · 1/round for 4 rounds · cure 1 save · 1d2 Str damage" */
export function poisonLine(item: Gear, dc?: number): string {
  const poison = item.poison;
  if (!poison) return '';
  return [
    capital(poison.type), `Fort DC ${dc ?? poison.dc}`, ...(poison.onset ? [`onset ${poison.onset}`] : []),
    ...(poison.every ? [frequencyText(poison.every, poison.saves)] : []), cureText(poison.cure), poison.effect,
  ].join(' · ');
}

/** The DC of a dose: a preserved dose can be higher than the item's. */
export function poisonDc(catalog: Catalog, entry: InventoryEntry): number {
  const item = find(catalog, entry.itemId);
  return entry.poisonDc ?? (isPoison(item) ? item.poison.dc : 0);
}

export const spoiled = (entry: Pick<InventoryEntry, 'harvested'>, now: string) =>
  Boolean(entry.harvested) && Date.parse(now) - Date.parse(entry.harvested!) > 24 * 3600 * 1000;

/** Unit amount labels for the damage form, such as "Str damage (1d2)" or "Hit points (2d12)". */
export function damageLabel(damage: PoisonDamage): string {
  const target = damage.target === 'hp' ? 'Hit points' : `${capital(damage.target)} ${damage.drain ? 'drain' : 'damage'}`;
  return `${target} (${damage.amount})`;
}

/** Contact and injury poisons go on a weapon. */
export const appliesToWeapon = (item: Item | undefined) => isPoison(item) && (item.poison.type === 'contact' || item.poison.type === 'injury');

/** Weapons and ammunition a poison can go on: not stored. An already poisoned one is listed and refused on apply. */
export function poisonTargets(inventory: Inventory | undefined, catalog: Catalog): InventoryEntry[] {
  return (inventory?.entries ?? []).filter((entry) => {
    const item = find(catalog, entry.itemId);
    return (item?.type === 'weapon' || item?.type === 'ammunition') && entry.location !== 'stored';
  });
}

/** Moves a changed unit back into a matching stack, or keeps it as its own entry. */
function settle(inventory: Inventory, changed: InventoryEntry): Inventory {
  const others = inventory.entries.filter((entry) => entry.key !== changed.key);
  const holders = new Set(inventory.entries.flatMap(({ container }) => container ? [container] : []));
  const twin = others.find((entry) => sameStack(entry, changed, holders));
  const entries = twin
    ? others.map((entry) => entry === twin ? { ...twin, quantity: twin.quantity + changed.quantity } : entry)
    : inventory.entries.map((entry) => entry.key === changed.key ? changed : entry);
  return { ...inventory, entries };
}

/** Spends one dose and coats one unit of a weapon or ammunition with it. */
export function applyPoison(inventory: Inventory, catalog: Catalog, poisonKey: string, weaponKey: string, ids: Ids, now: string): Outcome {
  const dose = inventory.entries.find(({ key }) => key === poisonKey);
  const target = inventory.entries.find(({ key }) => key === weaponKey);
  const poison = dose && find(catalog, dose.itemId);
  const weapon = target && find(catalog, target.itemId);
  if (!dose || !target || !poison || !weapon) return refuse('That item is no longer in your inventory.');
  if (!appliesToWeapon(poison)) return refuse('Only contact and injury poisons go on a weapon.');
  if (weapon.type !== 'weapon' && weapon.type !== 'ammunition') return refuse('Choose a weapon or ammunition.');
  if (target.location === 'stored') return refuse(`Take ${customName(catalog, target)} out of storage first.`);
  if (target.poisoned) return refuse(`Wipe the old poison off ${customName(catalog, target)} first.`);
  if (spoiled(dose, now)) return refuse('This harvested poison has spoiled.');
  const poisoned = { itemId: poison.id, dc: poisonDc(catalog, dose) };
  const entries = inventory.entries.flatMap((entry): InventoryEntry[] => {
    if (entry === dose) return dose.quantity === 1 ? [] : [{ ...dose, quantity: dose.quantity - 1 }];
    if (entry !== target) return [entry];
    return target.quantity === 1 ? [{ ...target, poisoned }] : [{ ...target, quantity: target.quantity - 1 }];
  });
  if (target.quantity > 1) entries.push({ ...target, key: ids.key, quantity: 1, poisoned });
  return {
    ok: true,
    inventory: {
      ...inventory, entries,
      log: [...inventory.log, {
        id: ids.id, at: ids.at, kind: 'use', label: `Applied ${customName(catalog, dose)} to ${customName(catalog, target)}`, cp: 0,
        key: dose.key, itemId: poison.id, quantity: 1, entry: dose, tableEffect: true,
      }],
    },
  };
}

/** Removes the poison from a weapon after a hit or when wiped off; the unit rejoins its stack. */
export function clearPoison(inventory: Inventory, weaponKey: string): Outcome {
  const target = inventory.entries.find(({ key }) => key === weaponKey);
  if (!target?.poisoned) return refuse('That weapon is not poisoned.');
  const { poisoned: _poisoned, ...clean } = target;
  return { ok: true, inventory: settle(inventory, clean) };
}

export type HarvestMethod = 'dead' | 'hazard' | 'living';
/** Survival DC 15 + CR for a dead creature or a hazard; Handle Animal DC 10 + Hit Dice + Wis modifier to milk a living one. */
export function harvestDc(method: HarvestMethod, input: { cr?: number; hd?: number; wis?: number }): number {
  return method === 'living' ? 10 + (input.hd ?? 0) + (input.wis ?? 0) : 15 + (input.cr ?? 0);
}

export function harvestResult(input: { method: HarvestMethod; dc: number; total: number; con?: number; extra?: number; poisonUse: boolean }):
  { ok: true; doses: number } | { ok: false; exposed: boolean } {
  const { method, dc, total, con = 0, extra = 0, poisonUse } = input;
  if (total < dc) {
    const badly = dc - total >= 5;
    return { ok: false, exposed: method === 'living' ? badly : method === 'dead' && badly && !poisonUse };
  }
  if (method === 'living') return { ok: true, doses: 1 };
  const base = method === 'dead' ? Math.min(1 + Math.floor((total - dc) / 5), Math.max(1, con)) : 1;
  return { ok: true, doses: base + extra };
}

/** Adds harvested doses as loot, marked with the harvest time. */
export function harvest(inventory: Inventory, catalog: Catalog, itemId: string, doses: number, ids: Ids): Outcome {
  const item = find(catalog, itemId);
  if (!isPoison(item)) return refuse('Choose a poison.');
  if (!Number.isInteger(doses) || doses < 1) return refuse('Enter at least 1 dose.');
  return acquire(inventory, catalog, { itemId, quantity: doses, size: 'medium', free: true, harvested: ids.at }, ids);
}

/** A Craft (alchemy) check that keeps a harvested dose potent; Natural Poison Harvester raises its DC by 2. */
export function preservePoison(inventory: Inventory, catalog: Catalog, key: string, total: number, naturalHarvester: boolean, now: string): Outcome {
  const entry = inventory.entries.find((candidate) => candidate.key === key);
  if (!entry) return refuse('That item is no longer in your inventory.');
  if (!entry.harvested) return refuse('Only a harvested poison needs preserving.');
  if (spoiled(entry, now)) return refuse('This harvested poison has spoiled.');
  const dc = poisonDc(catalog, entry);
  if (!Number.isInteger(total) || total < dc) return refuse('The poison stays unpreserved.');
  const { harvested: _harvested, ...preserved } = entry;
  return { ok: true, inventory: settle(inventory, naturalHarvester ? { ...preserved, poisonDc: dc + 2 } : preserved) };
}

const harvestTime = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** "Harvested 3 Dec 2026, 14:05: potent for 24 hours. Preserve: Craft (alchemy) DC 18.", or "Spoiled". */
export function harvestNote(catalog: Catalog, entry: InventoryEntry, now: string): string | undefined {
  if (!entry.harvested) return undefined;
  if (spoiled(entry, now)) return 'Spoiled';
  return `Harvested ${harvestTime(entry.harvested)}: potent for 24 hours. Preserve: Craft (alchemy) DC ${poisonDc(catalog, entry)}.`;
}

/** "Poisoned: Medium spider venom (Fort DC 14, 1d2 Str damage)" for a coated weapon. */
export function poisonedText(catalog: Catalog, entry: InventoryEntry): string | undefined {
  if (!entry.poisoned) return undefined;
  const item = find(catalog, entry.poisoned.itemId);
  const name = item?.name ?? 'Unknown poison';
  return `Poisoned: ${name} (Fort DC ${entry.poisoned.dc}${isPoison(item) ? `, ${item.poison.effect}` : ''})`;
}
