import type { Catalog, Item, ItemActivation, Weapon } from '../catalog/types';
import type { evaluateCharacter } from './character';
import { castingModifier, spellLevelFor } from './spell-progression';
import { isExtractCaster } from './extracts';

type Result = ReturnType<typeof evaluateCharacter>;

export function casterClasses(result: Result) {
  return result.progression.classHistory.flatMap(({ id, casting }) => isExtractCaster(id) || !casting ? [] : [{
    id, casting, casterLevel: casting.casterLevel, modifier: castingModifier(result.currentAbilities, casting),
  }]);
}

export function staffCasting(catalog: Catalog, casters: ReturnType<typeof casterClasses>, power: NonNullable<ItemActivation['spell']>) {
  const spell = catalog.spells.find(({ id }) => id === power.id);
  const best = spell && casters.filter(({ id, casting }) => spellLevelFor(spell, id, casting) !== undefined)
    .sort((a, b) => b.casterLevel - a.casterLevel || b.modifier - a.modifier)[0];
  return {
    casterLevel: Math.max(power.casterLevel, best?.casterLevel ?? 0), listed: Boolean(best),
    ...(best ? { dc: 10 + power.level + best.modifier } : {}),
  };
}

export const rechargeLevel = (item: Item) => Math.max(0, ...(item.activations ?? []).map(({ spell }) => spell?.level ?? 0));

/** Fixed weapon staves use quarterstaff feats while keeping their own inventory IDs. */
export const staffWeaponType = (weapon: Weapon) =>
  weapon.fixed && weapon.special.includes('double') && weapon.activations?.some(({ spell }) => spell) ? 'quarterstaff' : weapon.id;
