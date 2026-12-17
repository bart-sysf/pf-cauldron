import { standardGroups, type Catalog, type ChoiceOption, type Effect } from '../catalog/types';
import type { CharacterChoices } from './character';
import { effectDescription } from './choices';
import type { FeatureView, SourcedEffect } from './features';
import { favoredClasses } from './progression';

export const favoredGroupName = 'Favored class benefits';

const forRace = (option: ChoiceOption, raceId: string, classId: string) =>
  option.prerequisites.every((rule) => rule.kind === 'race' ? rule.id === raceId : rule.kind === 'class' ? rule.id === classId : true);

/** FCOs for a race and the class that takes the level, in name order. */
export function favoredOptions(catalog: Catalog, raceId: string, classId: string): ChoiceOption[] {
  if (!raceId || !classId) return [];
  return catalog.choiceOptions
    .filter((option) => option.favored && option.groupId === standardGroups.favored && forRace(option, raceId, classId))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Option id -> pick count, from the level-1 pick and the favored benefit of every later favored level. */
export function favoredPicks(catalog: Catalog, choices: CharacterChoices): Map<string, number> {
  const counts = new Map<string, number>();
  const favored = favoredClasses(choices);
  const add = (id: string, classId: string) => {
    if (!favored.includes(classId)) return;
    if (!favoredOptions(catalog, choices.raceId, classId).some((option) => option.id === id)) return;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  if (choices.classId) {
    const picks = Object.hasOwn(choices.picks, standardGroups.favored) ? choices.picks[standardGroups.favored] : [];
    for (const id of picks) add(id, choices.classId);
  }
  for (const { classId, favoredBenefit } of choices.advancement) if (favoredBenefit) add(favoredBenefit, classId);
  return counts;
}

export function steps(option: ChoiceOption, count: number) {
  return Math.min(option.favored?.max ?? Infinity, Math.floor(count / (option.favored?.perPicks ?? 1)));
}

export function scaled(effect: Effect, factor: number): Effect {
  if (effect.kind === 'stat-modifier' || effect.kind === 'skill-modifier' || effect.kind === 'spell-modifier') {
    return { ...effect, value: (effect.value as number) * factor };
  }
  if (effect.kind === 'feature-modifier') return { ...effect, uses: (effect.uses as number) * factor };
  if (effect.kind === 'defense' && typeof effect.value === 'number') return { ...effect, value: effect.value * factor };
  return effect;
}

/** Each effect multiplied by the whole steps earned; none while no step is reached. */
export function favoredEffects(catalog: Catalog, choices: CharacterChoices): SourcedEffect[] {
  const result: SourcedEffect[] = [];
  for (const [id, count] of favoredPicks(catalog, choices)) {
    const option = catalog.choiceOptions.find((candidate) => candidate.id === id);
    const factor = option ? steps(option, count) : 0;
    if (!option || !factor) continue;
    for (const effect of option.effects) result.push({ effect: scaled(effect, factor), source: option.name });
  }
  return result;
}

/** One Features list entry per favored class option with at least one pick. */
export function favoredViews(catalog: Catalog, choices: CharacterChoices,
  oracle?: { curseRewards: number; learnedRewards: number; weapons: ReadonlyMap<string, number> }): FeatureView[] {
  const views: FeatureView[] = [];
  for (const [id, picked] of favoredPicks(catalog, choices)) {
    if (oracle && (id === 'apg-favored-dwarf-oracle' || id === 'apg-favored-gnome-oracle')) continue;
    const count = id === 'apg-favored-human-oracle' ? oracle?.learnedRewards ?? picked : picked;
    if (!count) continue;
    const option = catalog.choiceOptions.find((candidate) => candidate.id === id);
    if (!option) continue;
    const factor = steps(option, count);
    const bonuses = factor
      ? option.effects.map((effect) => effectDescription(scaled(effect, factor), 'skill' in effect
        ? catalog.skills.find(({ id: skill }) => skill === effect.skill)?.name : undefined, catalog)).join('; ')
      : '';
    const needed = option.favored?.perPicks ?? 1;
    const parts = [
      `Picked ${count} ${count === 1 ? 'time' : 'times'}.`,
      option.effects.length ? (factor ? `${bonuses}.` : `No bonus until ${needed} picks.`)
        : !factor && catalog.ruleChoices.some(({ source }) => source.kind === 'favored' && source.id === id) ? `No bonus until ${needed} picks.` : '',
      option.note ?? '',
    ].filter(Boolean);
    views.push({ id, name: option.name, group: favoredGroupName, adjustments: [], values: [], summary: parts.join(' ') });
  }
  if (oracle?.curseRewards) {
    const whole = Math.floor(oracle.curseRewards / 2);
    const pending = oracle.curseRewards % 2 ? ' A half step is pending.' : '';
    views.push({
      id: 'apg-favored-gnome-oracle', name: 'Oracle curse', group: favoredGroupName, adjustments: [], values: [],
      summary: `+${whole} effective curse level from ${oracle.curseRewards} favored class picks.${pending}`,
    });
  }
  for (const [id, count] of oracle?.weapons ?? []) {
    const weapon = catalog.items.find((item) => item.id === id);
    if (!weapon) continue;
    views.push({
      id: `apg-favored-dwarf-oracle-${id}`, name: weapon.name, group: favoredGroupName, adjustments: [], values: [],
      summary: count >= 4 ? 'Four picks grant proficiency.' : `${count} of 4 picks. Reduce the nonproficiency penalty by ${count}.`,
    });
  }
  return views.sort((a, b) => a.name.localeCompare(b.name));
}
