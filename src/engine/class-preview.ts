import type { Catalog, CharacterClass } from '../catalog/types';
import { isWeaponProficient } from './proficiency';
import { skillFamilies } from './skill-allocation';

export interface NewClassPreview {
  name: string;
  hitDie: number;
  skillRanks: number;
  attack: 'Full' | 'Three-quarters' | 'Half';
  /** In Fortitude, Reflex, Will order, or `None`. */
  goodSaves: string;
  features: string[];
  /** Proficiencies the class adds to what the character already has. */
  proficiencies: string[];
  /** Class skills the character does not have yet; a whole family is one entry. */
  classSkills: string[];
}

const attackNames = { fast: 'Full', medium: 'Three-quarters', slow: 'Half' } as const;
const saveNames = [['fort', 'Fortitude (CON)'], ['ref', 'Reflex (DEX)'], ['will', 'Will (WIS)']] as const;
export const proficiencyLabels: Record<string, string> = {
  'simple-weapons': 'Simple weapons', 'martial-weapons': 'Martial weapons', 'light-armor': 'Light armor', 'medium-armor': 'Medium armor',
  'heavy-armor': 'Heavy armor', shields: 'Shields', 'tower-shields': 'Tower shields',
};

/** What the first level of a class adds to a character who does not have it yet. */
export function newClassPreview(catalog: Catalog, entry: CharacterClass, base: {
  proficiencies: ReadonlySet<string>; progression: { classSkills: ReadonlySet<string> }; race?: { id: string };
}): NewClassPreview {
  const owned = (id: string) => base.proficiencies.has(id)
    || isWeaponProficient(catalog, id, { raceId: base.race?.id, proficiencies: base.proficiencies });
  const proficiencies = (entry.proficiencies ?? []).filter((id) => !owned(id)).map((id) => proficiencyLabels[id]
    ?? catalog.items.find((item) => item.id === id)?.name ?? id.replaceAll('-', ' ').replace(/^./, (char) => char.toUpperCase()));
  const skillName = (id: string) => catalog.skills.find((skill) => skill.id === id)?.name ?? id;
  const fresh = entry.classSkills.filter((id) => !base.progression.classSkills.has(id));
  const classSkills: string[] = [];
  const grouped = new Set<string>();
  for (const { id: family, heading } of skillFamilies) {
    const members = catalog.skills.filter(({ id }) => id.startsWith(`${family}-`));
    const added = fresh.filter((id) => id.startsWith(`${family}-`));
    if (!added.length) continue;
    for (const id of added) grouped.add(id);
    if (members.length && members.every(({ id }) => added.includes(id))) classSkills.push(`${heading} (all)`);
    else classSkills.push(...added.map(skillName));
  }
  classSkills.push(...fresh.filter((id) => !grouped.has(id)).map(skillName));
  const goodSaves = entry.progression?.goodSaves ?? [];
  return {
    name: entry.name, hitDie: entry.hitDie, skillRanks: entry.skillRanks,
    attack: attackNames[entry.progression?.bab ?? 'slow'],
    goodSaves: saveNames.filter(([id]) => goodSaves.includes(id)).map(([, name]) => name).join(', ') || 'None',
    features: entry.progression?.levels[0]?.features ?? entry.features,
    proficiencies, classSkills: classSkills.sort((a, b) => a.localeCompare(b)),
  };
}
