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
  if (current.startingSkills.budget === null && changes.some(([, rank]) => rank === 1)) return null;
  const skillRanks = mergeRanks(choices.skillRanks, pending);
  const preview = evaluateCharacter(catalog, { ...choices, skillRanks });
  const { budget, spent } = preview.startingSkills;
  if (budget !== null && spent > budget && spent >= current.startingSkills.spent) return null;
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

/** The new favorites after hearting or un-hearting a skill. Ranks never change. */
export function toggleFavoriteSkill(choices: Pick<CharacterChoices, 'favoriteSkills'>, skillId: string): string[] {
  const favorites = choices.favoriteSkills ?? [];
  return favorites.includes(skillId) ? favorites.filter((id) => id !== skillId) : [...favorites, skillId];
}

/**
 * Splits favorites, in the order they were favorited, into ungrouped skills and families. Only a family with two or more
 * favorites keeps its label; a single favorite from a family joins the ungrouped skills with its full name.
 */
export function groupFavorites<T extends { id: string; name: string }>(skills: T[], favorites: readonly string[]) {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const chosen = favorites.flatMap((id) => byId.get(id) ?? []);
  const grouped = groupSkills(chosen);
  const families = grouped.families.filter(({ skills: members }) => members.length >= 2);
  const kept = new Set(families.flatMap(({ skills: members }) => members.map(({ id }) => id)));
  return { general: chosen.filter(({ id }) => !kept.has(id)), families };
}

interface FamilyRow { id: string; rank: number; total: number | null; unavailable: boolean }
/**
 * Craft and Perform list only skills with a rank or a heart, plus one summary row for the rest when they are usable
 * untrained. Knowledge and Profession are not compressed: every skill usable untrained is listed.
 */
export function compressFamily<T extends FamilyRow>(skills: T[], favorites: readonly string[], family: SkillFamily) {
  const usable = skills.filter(({ unavailable }) => !unavailable);
  if (family !== 'craft' && family !== 'perform') return { rows: usable, other: undefined };
  const rows = skills.filter(({ rank, id }) => rank > 0 || favorites.includes(id));
  const rest = skills.filter(({ rank, id, unavailable, total }) => rank === 0 && !favorites.includes(id) && !unavailable && total !== null);
  if (!rest.length) return { rows, other: undefined };
  const totals = rest.map(({ total }) => total!);
  const lowest = Math.min(...totals);
  return {
    rows,
    other: {
      name: `Other ${family === 'craft' ? 'Craft' : 'Perform'} (untrained)`, total: lowest, from: totals.some((total) => total !== lowest),
    },
  };
}

/** The count a family heading shows: `21 skills`, or `10 skills, 2 ranked` when some have ranks. */
export function familyCount(skills: { rank: number }[]): string {
  const ranked = skills.filter(({ rank }) => rank > 0).length;
  return `${skills.length} skill${skills.length === 1 ? '' : 's'}${ranked ? `, ${ranked} ranked` : ''}`;
}
