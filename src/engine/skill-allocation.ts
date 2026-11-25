import type { Catalog } from '../catalog/types';
import { evaluateCharacter, type CharacterChoices } from './character';

type PendingRanks = Record<string, 0 | 1>;

function mergeRanks(ranks: CharacterChoices['skillRanks'], pending: PendingRanks) {
  return Object.fromEntries([
    ...Object.entries(ranks).filter(([id]) => !Object.hasOwn(pending, id)),
    ...Object.entries(pending).filter(([, rank]) => rank === 1),
  ]);
}

export function applySkillAllocation(catalog: Catalog, choices: CharacterChoices, pending: PendingRanks) {
  const changes = Object.entries(pending);
  if (!changes.length) return null;
  const known = new Set(catalog.skills.map(({ id }) => id));
  for (const [id, rank] of changes) {
    const currentRank = Object.hasOwn(choices.skillRanks, id) ? choices.skillRanks[id] : 0;
    if (rank === 0 && currentRank !== 0) continue;
    if (rank === 1 && currentRank === 0 && known.has(id)) continue;
    return null;
  }
  const current = evaluateCharacter(catalog, choices);
  if (current.skillBudget === null && changes.some(([, rank]) => rank === 1)) return null;
  const skillRanks = mergeRanks(choices.skillRanks, pending);
  const preview = evaluateCharacter(catalog, { ...choices, skillRanks });
  if (preview.skillBudget !== null && preview.spentRanks > preview.skillBudget && preview.spentRanks >= current.spentRanks) return null;
  return skillRanks;
}

/** New skillRanks after buying (rank 0 → 1) or refunding (rank > 0 → removed) one skill, or null if not allowed. */
export function toggleSkillRank(catalog: Catalog, choices: CharacterChoices, id: string): Record<string, number> | null {
  const current = Object.hasOwn(choices.skillRanks, id) ? choices.skillRanks[id] : 0;
  return applySkillAllocation(catalog, choices, { [id]: current > 0 ? 0 : 1 });
}

export type SkillFamily = 'craft' | 'knowledge' | 'perform' | 'profession';
export const skillFamilies: { id: SkillFamily; heading: string }[] = [
  { id: 'craft', heading: 'Craft' }, { id: 'knowledge', heading: 'Knowledge' },
  { id: 'perform', heading: 'Perform' }, { id: 'profession', heading: 'Profession' },
];
/** Splits skills into ungrouped skills plus the four families; family labels drop the prefix. */
export function groupSkills<T extends { id: string; name: string }>(skills: T[]) {
  const family = (id: string) => skillFamilies.find((entry) => id.startsWith(`${entry.id}-`))?.id;
  const label = (name: string) => /\(([^)]+)\)$/.exec(name)?.[1].replace(/^./, (c) => c.toUpperCase()) ?? name;
  return {
    general: skills.filter(({ id }) => !family(id)),
    families: skillFamilies.map(({ id, heading }) => ({
      id, heading, skills: skills.filter((skill) => family(skill.id) === id).map((skill) => ({ ...skill, label: label(skill.name) })),
    })).filter(({ skills }) => skills.length),
  };
}
