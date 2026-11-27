import { turnedOffMessage } from '../catalog/character-catalog';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices } from './character';
import type { CharacterIssue } from './choices';

/** Inventory entries whose item is no longer in the character's catalog. */
export function inventoryIssues(catalog: Catalog, choices: Pick<CharacterChoices, 'inventory'>): CharacterIssue[] {
  const known = new Set(catalog.items.map(({ id }) => id));
  return (choices.inventory?.entries ?? []).filter(({ itemId }) => !known.has(itemId)).map(({ key, itemId }) => ({
    field: `inventory:${key}`,
    message: turnedOffMessage(catalog, ['items'], itemId, 'Remove it from the inventory')
      ?? 'This item is no longer in the catalog or its homebrew source. Remove it from the inventory.',
  }));
}
