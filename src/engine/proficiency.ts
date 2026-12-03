import type { Catalog } from '../catalog/types';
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
