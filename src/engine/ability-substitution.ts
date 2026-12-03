import type { AbilityId } from '../catalog/types';

export interface Substitute {
  ability: AbilityId;
  from: readonly AbilityId[];
  best: boolean;
  source: string;
}

export interface AbilityChoice {
  ability: AbilityId;
  modifier: number | null;
  source?: string;
}

export const abilityAbbr = (ability: AbilityId) => ability[0]!.toUpperCase() + ability.slice(1);

/** Select a replacement using a stat's own units, such as scaled weapon damage. */
export function chooseAbilityValue(ordinary: AbilityChoice,
  substitutes: readonly (Substitute & { modifier: number | null; replacePriority?: number })[]): AbilityChoice {
  type Candidate = AbilityChoice & { modifier: number; source: string };
  let replace: Candidate | undefined;
  let best: Candidate | undefined;
  let highestPriority = -Infinity;
  for (const { ability, from, modifier, replacePriority, source, best: optional } of substitutes) {
    if (modifier === null || !from.includes(ordinary.ability)) continue;
    const priority = replacePriority ?? modifier;
    if (optional) {
      if (!best || modifier > best.modifier) best = { ability, modifier, source };
    } else if (priority > highestPriority) {
      replace = { ability, modifier, source };
      highestPriority = priority;
    }
  }
  const current = replace ?? ordinary;
  return best && current.modifier !== null && best.modifier > current.modifier ? best : current;
}

export function chooseAbility(ordinary: AbilityId, substitutes: readonly Substitute[],
  modifiers: Record<AbilityId, number | null>): AbilityChoice {
  return chooseAbilityValue({ ability: ordinary, modifier: modifiers[ordinary] },
    substitutes.map((substitute) => ({ ...substitute, modifier: modifiers[substitute.ability] })));
}
