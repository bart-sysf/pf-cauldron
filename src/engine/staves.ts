import type { Catalog, Item, ItemActivation, Weapon } from '../catalog/types';
import type { evaluateCharacter } from './character';
import { castingModifier, spellLevelFor } from './spell-progression';
import { isExtractCaster } from './extracts';
import { casterLevelFor, spellNumbers } from './spell-modifiers';

type Result = ReturnType<typeof evaluateCharacter>;

export function casterClasses(result: Result) {
  const { classHistory, spellModifiers } = result.progression;
  return classHistory.flatMap(({ id, casting }) => isExtractCaster(id) || !casting ? [] : [{
    id, casting, casterLevel: casting.casterLevel, modifier: castingModifier(result.currentAbilities, casting), spellModifiers,
  }]);
}

export function staffCasting(catalog: Catalog, casters: ReturnType<typeof casterClasses>, power: NonNullable<ItemActivation['spell']>) {
  const spell = catalog.spells.find(({ id }) => id === power.id);
  const best = spell && casters.filter(({ id, casting }) => spellLevelFor(spell, id, casting) !== undefined)
    .sort((a, b) => casterLevelFor(b.spellModifiers, b.id, b.casterLevel) - casterLevelFor(a.spellModifiers, a.id, a.casterLevel) || b.modifier - a.modifier)[0];
  const bonus = best ? spellNumbers(best.spellModifiers, best.id, spell) : { dc: 0, casterLevel: 0 };
  return {
    casterLevel: Math.max(power.casterLevel, best ? best.casterLevel + bonus.casterLevel : 0), listed: Boolean(best),
    ...(best ? { dc: 10 + power.level + best.modifier + bonus.dc } : {}),
  };
}

export const rechargeLevel = (item: Item) => Math.max(0, ...(item.activations ?? []).map(({ spell }) => spell?.level ?? 0));

/** Fixed weapon staves use quarterstaff feats while keeping their own inventory IDs. */
export const staffWeaponType = (weapon: Weapon) =>
  weapon.fixed && weapon.special.includes('double') && weapon.activations?.some(({ spell }) => spell) ? 'quarterstaff' : weapon.id;
