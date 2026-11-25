import { loadCatalog } from '../src/catalog/load';
import type { Inventory, InventoryEntry } from '../src/engine/character';

const core = import.meta.glob<string>('../src/data/pf1e/core/*.yaml', { query: '?raw', import: 'default', eager: true });
const extension = import.meta.glob<string>('./fixtures/catalog/extension/*.yaml', { query: '?raw', import: 'default', eager: true });
export const extendedCatalog = loadCatalog({ ...core, ...extension });

type Spec = Omit<InventoryEntry, 'key'>;
export function inventoryOf(entries: Spec[], coins = 0): Inventory {
  return { coins, log: [], entries: entries.map((entry, index) => ({ key: `e${index}`, ...entry })) };
}
export const owned = (itemId: string, location: InventoryEntry['location'] = 'equipped', extra: Partial<Spec> = {}): Spec =>
  ({ itemId, quantity: 1, location, size: 'medium', ...extra });
