import { loadCatalog } from '../src/catalog/load';
import type { Inventory, InventoryEntry } from '../src/engine/character';
import type { HomebrewSource } from '../src/engine/homebrew';

const core = import.meta.glob<string>('../src/data/pf1e/core/*.yaml', { query: '?raw', import: 'default', eager: true });
const extension = import.meta.glob<string>('./fixtures/catalog/extension/*.yaml', { query: '?raw', import: 'default', eager: true });
export const extendedCatalog = loadCatalog({ ...core, ...extension });

type Spec = Omit<InventoryEntry, 'key'>;
export function inventoryOf(entries: Spec[], coins = 0): Inventory {
  return { coins, log: [], entries: entries.map((entry, index) => ({ key: `e${index}`, ...entry })) };
}
export const owned = (itemId: string, location: InventoryEntry['location'] = 'equipped', extra: Partial<Spec> = {}): Spec =>
  ({ itemId, quantity: 1, location, size: 'medium', ...extra });

export const temple: HomebrewSource = {
  id: 'hb-sarenrae01', name: 'Temple of Sarenrae', updatedAt: '2026-11-27T12:00:00.000Z',
  entries: [
    { id: 'hb-sunblessed', kind: 'boon', name: 'Sun-blessed', description: 'Chosen by the dawnflower.', usesPerDay: 3,
      effects: [{ kind: 'extra-choice', grant: 'cleric-domain', count: 1 }] },
    { id: 'hb-dawnamulet', kind: 'item', name: 'Amulet of the Dawn', description: '', slot: 'neck', price: 0, weight: 0,
      effects: [{ kind: 'stat-modifier', stat: 'will', value: 1, bonusType: 'luck' }] },
    { id: 'hb-lantern001', kind: 'item', name: 'Dawn Lantern', description: 'Never goes out.', slot: 'none', price: 500, weight: 2,
      effects: [] },
  ],
};
