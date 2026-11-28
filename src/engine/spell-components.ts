import type { Catalog, ComponentUse, Item } from '../catalog/types';
import type { Inventory, InventoryEntry, InventoryTransaction } from './character';
import { merge, type Ids } from './inventory';
import { divineClasses } from './spell-items';

export interface Need { kind: 'material' | 'focus' | 'divine-focus'; itemIds: string[]; quantity: number }
export interface Ask { per?: { label: string; min: number }; variants?: string[] }
export interface Choice { count?: number; variant?: number }
export interface Used { itemId: string; quantity: number }

/** Any one of these counts as the divine focus. */
export const divineFoci: Record<string, string[]> = {
  cleric: ['wooden-holy-symbol', 'silver-holy-symbol', 'holy-symbol-500'],
  paladin: ['wooden-holy-symbol', 'silver-holy-symbol', 'holy-symbol-500'],
  druid: ['holly-and-mistletoe'],
  ranger: ['holly-and-mistletoe'],
};

const itemName = (catalog: Catalog, itemId: string) => catalog.items.find(({ id }) => id === itemId)?.name ?? itemId;

/** The material and focus lists that apply to this class, before quantities. */
function lists(catalog: Catalog, spellId: string, classId: string, variant = 0) {
  const components = catalog.spells.find(({ id }) => id === spellId)?.components;
  if (!components) return undefined;
  const divine = divineClasses.includes(classId);
  const materials = divine && components.df === 'instead-of-material' ? [] : (components.variants?.[variant]?.materials ?? components.materials ?? []);
  const foci = divine && components.df === 'instead-of-focus' ? [] : (components.foci ?? []);
  return { components, divine, materials, foci, variants: divine && components.df === 'instead-of-material' ? undefined : components.variants };
}

export function componentAsk(catalog: Catalog, spellId: string, classId: string): Ask | undefined {
  const found = lists(catalog, spellId, classId);
  if (!found) return undefined;
  const everyUse = [...found.materials, ...found.foci, ...(found.variants?.flatMap(({ materials }) => materials) ?? [])];
  const per = everyUse.find((use) => use.per)?.per;
  const ask: Ask = {
    ...(per ? { per: { label: per.label, min: per.min } } : {}),
    ...(found.variants ? { variants: found.variants.map(({ label }) => label) } : {}),
  };
  return per || found.variants ? ask : undefined;
}

export function componentNeeds(catalog: Catalog, spellId: string, classId: string, choice: Choice = {}): { needs: Need[]; note?: string } {
  const found = lists(catalog, spellId, classId, choice.variant);
  if (!found) return { needs: [] };
  const { components, divine } = found;
  const first = [...found.materials, ...found.foci].find((use) => use.per)?.per
    ?? found.variants?.flatMap(({ materials }) => materials).find((use) => use.per)?.per;
  const count = choice.count ?? Math.max(first?.min ?? 1, 1);
  const quantity = (use: ComponentUse) => (use.quantity ?? 1) + (use.per ? use.per.quantity * count : 0);
  const needs: Need[] = [
    ...found.materials.map((use): Need => ({ kind: 'material', itemIds: [use.item], quantity: quantity(use) })),
    ...found.foci.map((use): Need => ({ kind: 'focus', itemIds: [use.item], quantity: quantity(use) })),
  ].filter((need) => need.quantity > 0);
  if (divine && components.df && divineFoci[classId]) needs.push({ kind: 'divine-focus', itemIds: divineFoci[classId]!, quantity: 1 });
  return { needs, ...(components.note ? { note: components.note } : {}) };
}

/** Units of an item that are equipped or carried, including inside containers. */
export function carried(inventory: Inventory | undefined, itemId: string): number {
  return (inventory?.entries ?? []).reduce((sum, entry) =>
    entry.itemId === itemId && entry.location !== 'stored' ? sum + entry.quantity : sum, 0);
}

export function missingNeeds(inventory: Inventory | undefined, needs: Need[]): { need: Need; have: number }[] {
  return needs.flatMap((need) => {
    const have = need.itemIds.reduce((sum, itemId) => sum + carried(inventory, itemId), 0);
    return have < need.quantity ? [{ need, have }] : [];
  });
}

export function needName(catalog: Catalog, need: Need, quantity = need.quantity): string {
  if (need.kind === 'divine-focus') return need.itemIds[0] === 'holly-and-mistletoe' ? 'holly and mistletoe' : 'a holy symbol';
  const name = itemName(catalog, need.itemIds[0]!);
  return quantity > 1 ? `${quantity} ${name}` : name;
}

const join = (parts: string[]) => parts.join(', ');
const missingPart = (catalog: Catalog, { need, have }: { need: Need; have: number }) =>
  have > 0 && need.kind !== 'divine-focus' ? `${need.quantity - have} of ${needName(catalog, need)}` : needName(catalog, need);

/** `Gold dust (25 gp), 2 of 3 Onyx gem (25 gp)`: what a cast is missing. */
export const missingList = (catalog: Catalog, missing: { need: Need; have: number }[]) => join(missing.map((entry) => missingPart(catalog, entry)));

/** The materials only, as a list: `Gold dust (25 gp), 2 Onyx gem (25 gp)`. */
export const materialList = (catalog: Catalog, used: Used[]) =>
  join(used.map(({ itemId, quantity }) => quantity > 1 ? `${quantity} ${itemName(catalog, itemId)}` : itemName(catalog, itemId)));

function describeUse(catalog: Catalog, use: ComponentUse) {
  const name = itemName(catalog, use.item);
  const base = use.quantity ?? 1;
  const prefix = base > 1 ? `${base} ${name}` : name;
  if (!use.per) return prefix;
  return base > 0 ? `${prefix} plus ${use.per.quantity} per ${use.per.label}` : `${name} per ${use.per.label}`;
}

/** The line under a spell. Spells that ask for a count or variant report nothing missing: the sheet checks. */
export function componentLine(catalog: Catalog, spellId: string, classId: string, inventory: Inventory | undefined): { text: string; missing: boolean } | undefined {
  const found = lists(catalog, spellId, classId);
  if (!found) return undefined;
  const ask = componentAsk(catalog, spellId, classId);
  const { needs } = componentNeeds(catalog, spellId, classId);
  if (!needs.length && !ask) return undefined;
  if (!ask) {
    const missing = missingNeeds(inventory, needs);
    if (missing.length) return { text: `Missing ${missingList(catalog, missing)}`, missing: true };
  }
  const material = found.variants ? found.variants.map(({ materials }) => join(materials.map((use) => describeUse(catalog, use)))).join(' or ')
    : join(found.materials.map((use) => describeUse(catalog, use)));
  const focus = join(found.foci.map((use) => describeUse(catalog, use)));
  const divine = needs.find((need) => need.kind === 'divine-focus');
  const parts = [
    ...(material ? [`Uses ${material}`] : []),
    ...(focus ? [`Needs ${focus}`] : []),
    ...(divine ? [`Needs ${needName(catalog, divine)}`] : []),
  ];
  return { text: parts.join(' · '), missing: false };
}

/** The warning a spell slot shows: the componentLine text when something it needs is not carried, otherwise undefined. */
export function slotWarning(catalog: Catalog, spellId: string, classId: string, inventory: Inventory | undefined): string | undefined {
  const line = componentLine(catalog, spellId, classId, inventory);
  return line?.missing ? line.text : undefined;
}

const unitLabel = (catalog: Catalog, verb: string, itemId: string, quantity: number, preposition: string, name: string) =>
  `${verb} ${quantity > 1 ? `${quantity} ` : ''}${itemName(catalog, itemId)} ${preposition} ${name}`;
const entryLog = (label: string, itemId: string, quantity: number, ids: Ids): InventoryTransaction =>
  ({ id: ids.id, at: ids.at, kind: 'component', label, cp: 0, itemId, quantity });

/** Takes the materials that are carried, up to the need, in entry order. Never fails. */
export function consumeComponents(inventory: Inventory | undefined, catalog: Catalog, needs: Need[], forName: string, ids: () => Ids):
  { inventory: Inventory | undefined; used: Used[] } {
  if (!inventory) return { inventory, used: [] };
  let entries = inventory.entries;
  const log: InventoryTransaction[] = [];
  const used: Used[] = [];
  for (const need of needs) {
    if (need.kind !== 'material') continue;
    const itemId = need.itemIds[0]!;
    let left = need.quantity;
    let total = 0;
    for (const entry of entries.filter((candidate) => candidate.itemId === itemId && candidate.location !== 'stored')) {
      if (left <= 0) break;
      const take = Math.min(left, entry.quantity);
      left -= take;
      total += take;
      entries = take === entry.quantity ? entries.filter((candidate) => candidate !== entry)
        : entries.map((candidate) => candidate === entry ? { ...entry, quantity: entry.quantity - take } : candidate);
      log.push(entryLog(unitLabel(catalog, 'Used', itemId, take, 'for', forName), itemId, take, ids()));
    }
    if (total > 0) used.push({ itemId, quantity: total });
  }
  return { inventory: { ...inventory, entries, log: [...inventory.log, ...log] }, used };
}

/** Puts used materials back as carried entries, merging into a stack that matches. */
export function returnComponents(inventory: Inventory | undefined, catalog: Catalog, used: Used[], fromName: string, ids: () => Ids): Inventory | undefined {
  if (!inventory || !used.length) return inventory;
  let entries = inventory.entries;
  const log: InventoryTransaction[] = [];
  for (const { itemId, quantity } of used) {
    const at = ids();
    const added: InventoryEntry = { key: at.key, itemId, quantity, location: 'carried', size: 'medium' };
    entries = merge(entries, added);
    log.push(entryLog(unitLabel(catalog, 'Returned', itemId, quantity, 'from', fromName), itemId, quantity, at));
  }
  return { ...inventory, entries, log: [...inventory.log, ...log] };
}

export interface ComponentStatus { kind: Need['kind']; label: string; detail: string; needed: number; have: number; ok: boolean }

/** What the spell needs, with how much of it the character carries. Spells that ask for a count show the smallest cast. */
export function componentStatus(catalog: Catalog, spellId: string, classId: string, inventory: Inventory | undefined): ComponentStatus[] {
  const found = lists(catalog, spellId, classId);
  if (!found) return [];
  const uses = [...found.materials, ...found.foci, ...(found.variants?.flatMap(({ materials }) => materials) ?? [])];
  const row = (need: Need, prefix = ''): ComponentStatus => {
    const have = need.itemIds.reduce((sum, itemId) => sum + carried(inventory, itemId), 0);
    const ok = have >= need.quantity;
    const divineFocus = need.kind === 'divine-focus';
    const per = uses.find((use) => use.item === need.itemIds[0])?.per;
    const state = ok ? (divineFocus ? 'Carried' : `${have} carried`) : have === 0 ? 'Not carried' : `${have} of ${need.quantity} carried`;
    const label = divineFocus ? (need.itemIds[0] === 'holly-and-mistletoe' ? 'Holly and mistletoe' : 'Holy symbol') : itemName(catalog, need.itemIds[0]!);
    return {
      kind: need.kind, label: prefix + label, detail: `${per && !divineFocus ? `${per.quantity} per ${per.label} · ` : ''}${state}`,
      needed: need.quantity, have, ok,
    };
  };
  if (!found.variants) return componentNeeds(catalog, spellId, classId).needs.map((need) => row(need));
  const rest = componentNeeds(catalog, spellId, classId).needs.filter(({ kind }) => kind !== 'material');
  return [
    ...found.variants.flatMap(({ label }, variant) => componentNeeds(catalog, spellId, classId, { variant }).needs
      .filter(({ kind }) => kind === 'material').map((need) => row(need, `${label}: `))),
    ...rest.map((need) => row(need)),
  ];
}

const craftRate = { potion: 1, scroll: 1, wand: 50 } as const;

/** What a potion, scroll or wand takes from carried components, and the coins for the rest. */
export function craftComponents(catalog: Catalog, inventory: Inventory | undefined, form: 'potion' | 'scroll' | 'wand', classId: string, spellId: string):
  { fromInventory: Used[]; coinCp: number } {
  const found = lists(catalog, spellId, classId);
  if (!found) return { fromInventory: [], coinCp: 0 };
  const needs = new Map<string, number>();
  for (const use of found.materials) {
    const quantity = (use.quantity ?? 1) * craftRate[form];
    if (quantity > 0) needs.set(use.item, (needs.get(use.item) ?? 0) + quantity);
  }
  const fromInventory: Used[] = [];
  let coinCp = 0;
  for (const [itemId, need] of needs) {
    const have = Math.min(carried(inventory, itemId), need);
    if (have > 0) fromInventory.push({ itemId, quantity: have });
    coinCp += (need - have) * ((catalog.items.find(({ id }) => id === itemId) as Item | undefined)?.price ?? 0);
  }
  return { fromInventory, coinCp };
}
