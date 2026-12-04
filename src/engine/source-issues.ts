import { turnedOffMessage } from '../catalog/character-catalog';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices } from './character';
import type { CharacterIssue } from './choices';
import { fixedOf } from './customization';

/** The first catalog issue for each inventory entry, including its customizations. */
export function inventoryIssues(catalog: Catalog, choices: Pick<CharacterChoices, 'inventory'>): CharacterIssue[] {
  const items = new Set(catalog.items.map(({ id }) => id));
  const materials = new Set(catalog.materials.map(({ id }) => id));
  const abilities = new Set(catalog.itemAbilities.map(({ id }) => id));
  const modifications = new Set(catalog.modifications.map(({ id }) => id));
  return (choices.inventory?.entries ?? []).flatMap(({ key, itemId, material, abilities: first, second, modification }) => {
    const field = `inventory:${key}`;
    // A specific item's printed material and abilities can't be removed, so they stay with the item.
    if (items.has(itemId) && fixedOf(catalog.items.find(({ id }) => id === itemId))) return [];
    if (!items.has(itemId)) return [{
      field,
      message: turnedOffMessage(catalog, ['items'], itemId, 'Remove it from the inventory')
        ?? 'This item is no longer in the catalog or its homebrew source. Remove it from the inventory.',
    }];
    if (material && !materials.has(material)) return [{
      field,
      message: turnedOffMessage(catalog, ['item-materials'], material, 'Change its material')
        ?? 'This material is no longer in the catalog. Change its material.',
    }];
    if (modification && !modifications.has(modification)) return [{
      field,
      message: turnedOffMessage(catalog, ['item-modifications'], modification, 'Remove the modification')
        ?? 'This modification is no longer in the catalog. Remove the modification.',
    }];
    const ability = [...(first ?? []), ...(second?.abilities ?? [])].find((id) => !abilities.has(id));
    return ability ? [{
      field,
      message: turnedOffMessage(catalog, ['item-abilities'], ability, 'Remove the ability')
        ?? 'This ability is no longer in the catalog. Remove the ability.',
    }] : [];
  });
}
