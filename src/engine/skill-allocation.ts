import type { Catalog } from '../catalog/types';
import { evaluateCharacter, type CharacterChoices } from './character';

export type PendingRanks = Record<string, 0 | 1>;

function mergeRanks(ranks: CharacterChoices['skillRanks'], pending: PendingRanks) {
  return Object.fromEntries([
    ...Object.entries(ranks).filter(([id]) => !Object.hasOwn(pending, id)),
    ...Object.entries(pending).filter(([, rank]) => rank === 1),
  ]);
}

export function previewSkillAllocation(catalog: Catalog, choices: CharacterChoices, pending: PendingRanks) {
  return evaluateCharacter(catalog, { ...choices, skillRanks: mergeRanks(choices.skillRanks, pending) });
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
