import type { AbilityId } from '../catalog/types';
import { abilities } from './character';

type Score = { score: number | null };
interface AbilityResult {
  abilities: Record<AbilityId, Score>;
  currentAbilities: Record<AbilityId, Score>;
  abilityEffects: Record<AbilityId, { source: string }[]>;
}

/**
 * The line under each current score that differs from the built one: `<built> <delta> <sources>`, such as `18 +4 Rage`.
 * The dashboard shows it; the table compares against its own baseline instead.
 */
export function abilityLines(result: AbilityResult): Partial<Record<AbilityId, string>> {
  const lines: Partial<Record<AbilityId, string>> = {};
  for (const id of abilities) {
    const built = result.abilities[id].score;
    const now = result.currentAbilities[id].score;
    if (built === null || now === null || built === now) continue;
    const delta = now - built;
    const sources = [...new Set(result.abilityEffects[id].map(({ source }) => source))].join(', ');
    lines[id] = [built, `${delta > 0 ? '+' : ''}${delta}`, sources].filter((part) => part !== '').join(' ');
  }
  return lines;
}
