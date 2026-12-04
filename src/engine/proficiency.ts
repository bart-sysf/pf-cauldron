import type { Catalog, Weapon } from '../catalog/types';
import { staffWeaponType } from './staves';

export interface ProficiencyContext {
  raceId?: string;
  proficiencies?: ReadonlySet<string>;
  nonproficiencyReductions?: ReadonlyMap<string, number>;
}

const racialFamiliarity: Record<string, string> = {
  dwarf: 'dwarven', elf: 'elven', gnome: 'gnome', 'half-orc': 'orc', halfling: 'halfling',
};

const wristLaunchers = new Set(['wrist-launcher', 'heavy-wrist-launcher']);

/** Whether the character is proficient with a weapon: named, by category, or by racial weapon familiarity. */
export function isWeaponProficient(catalog: Catalog, weaponId: string, context: ProficiencyContext) {
  const proficiencies = context.proficiencies;
  if (weaponId === 'ray' || weaponId === 'grapple' || weaponId === 'unarmed-strike') return true;
  if (!proficiencies) return false;
  if (proficiencies.has(weaponId)) return true;
  // Hand crossbow proficiency covers the wrist launchers.
  if (wristLaunchers.has(weaponId) && isWeaponProficient(catalog, 'hand-crossbow', context)) return true;
  const item = catalog.items.find(({ id }) => id === weaponId);
  if (item?.type === 'weapon' && item.firearm && proficiencies.has('firearms')) return true;
  if (item?.type === 'weapon') {
    if (proficiencies.has(staffWeaponType(item))) return true;
    if (item.proficiency === 'simple') return proficiencies.has('simple-weapons');
    if (item.proficiency === 'martial') return proficiencies.has('martial-weapons');
    const familiar = context.raceId ? racialFamiliarity[context.raceId] : undefined;
    return Boolean(familiar && weaponId.includes(familiar) && proficiencies.has('martial-weapons'));
  }
  // Weapon profiles that are not items (shield bashes and the like) follow the feat catalog.
  const martial = catalog.feats.some(({ id }) => id === `martial-weapon-proficiency-${weaponId}`);
  const exotic = catalog.feats.some(({ id }) => id === `exotic-weapon-proficiency-${weaponId}`);
  if (martial) return proficiencies.has('martial-weapons');
  if (exotic) {
    const familiar = context.raceId ? racialFamiliarity[context.raceId] : undefined;
    return Boolean(familiar && weaponId.includes(familiar) && proficiencies.has('martial-weapons'));
  }
  return proficiencies.has('simple-weapons') && catalog.feats.some(({ id }) => id === `weapon-focus-${weaponId}`);
}

/**
 * Whether the character is proficient with an owned weapon that may carry a modification. A modified weapon counts one
 * category harder: a simple one needs martial proficiency, and a martial or exotic one needs Modified Weapon Proficiency for
 * that weapon. Weapon Adept for the modification keeps the normal category. Named proficiency with the weapon doesn't cover
 * its modified version.
 */
export function isEntryProficient(catalog: Catalog, weapon: Weapon, entry: { modification?: string }, context: ProficiencyContext) {
  const modification = entry.modification ? catalog.modifications.find(({ id }) => id === entry.modification) : undefined;
  if (!modification || modification.noShift?.includes(weapon.id)) return isWeaponProficient(catalog, weapon.id, context);
  const proficiencies = context.proficiencies;
  if (proficiencies?.has(`modified-${weapon.id}`)) return true;
  if (proficiencies?.has(`weapon-adept-${modification.id}`)) return isWeaponProficient(catalog, weapon.id, context);
  if (weapon.proficiency === 'simple') return Boolean(proficiencies?.has('martial-weapons'));
  return false;
}
