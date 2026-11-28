import type { Catalog, TraitList } from '../catalog/types';

export const traitGrant = 'character-traits';

/** The first saved option in each list holds that list. The slot checks prerequisites and allowance. */
export function traitListHolders(catalog: Catalog, picks: readonly string[]): Map<TraitList, string> {
  const holders = new Map<TraitList, string>();
  for (const id of picks) {
    const list = catalog.choiceOptions.find((option) => option.id === id && option.groupId === traitGrant)?.traitList;
    if (list && !holders.has(list)) holders.set(list, id);
  }
  return holders;
}
