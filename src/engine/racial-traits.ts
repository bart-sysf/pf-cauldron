import type { Catalog, ChoiceOption, Race } from '../catalog/types';

export const alternateTraitGroup = 'alternate-racial-traits';

export interface AlternateTraits {
  /** Effective alternate trait option ids in slot order. */
  optionIds: string[];
  /** Replaced race feature id -> name of the option that replaces it. */
  replaced: Map<string, string>;
  /** Option id -> conflict message for picks that are not effective. */
  conflicts: Map<string, string>;
}

const optionsByCatalog = new WeakMap<Catalog, Map<string, ChoiceOption>>();
const resultsByPicks = new WeakMap<object, { catalog: Catalog; raceId: string; result: AlternateTraits }>();

/** Reads the picks of every alternate racial trait grant that belongs to the character's race. */
export function alternateTraits(catalog: Catalog, raceId: string, picks: Record<string, string[]>): AlternateTraits {
  const cached = resultsByPicks.get(picks);
  if (cached?.catalog === catalog && cached.raceId === raceId) return cached.result;
  const result = readTraits(catalog, raceId, picks);
  resultsByPicks.set(picks, { catalog, raceId, result });
  return result;
}

function readTraits(catalog: Catalog, raceId: string, picks: Record<string, string[]>): AlternateTraits {
  const result: AlternateTraits = { optionIds: [], replaced: new Map(), conflicts: new Map() };
  if (!raceId) return result;
  let options = optionsByCatalog.get(catalog);
  if (!options) {
    options = new Map(catalog.choiceOptions.map((option) => [option.id, option]));
    optionsByCatalog.set(catalog, options);
  }
  const featureName = (id: string) => catalog.features.find((feature) => feature.id === id)?.name ?? id;
  const accepted = new Map<string, string>();
  // Options with requiresTrait read in a second round, after the options they require.
  const rounds: { option: ChoiceOption; optionId: string }[][] = [[], []];
  for (const grant of catalog.choiceGrants) {
    if (grant.groupId !== alternateTraitGroup || grant.owner?.kind !== 'race' || grant.owner.id !== raceId) continue;
    for (const optionId of Object.hasOwn(picks, grant.id) ? picks[grant.id] : []) {
      const option = options.get(optionId);
      if (!option || (option.grantId && option.grantId !== grant.id) || !option.replaces) continue;
      rounds[option.requiresTrait ? 1 : 0].push({ option, optionId });
    }
  }
  const accept = (option: ChoiceOption, optionId: string) => {
    const clash = option.replaces!.find((id) => result.replaced.has(id));
    if (clash) {
      result.conflicts.set(optionId, `${result.replaced.get(clash)} and ${option.name} both replace ${featureName(clash)}. Clear one.`);
      return;
    }
    if (accepted.has(optionId)) return;
    accepted.set(optionId, option.name);
    result.optionIds.push(optionId);
    for (const id of option.replaces!) result.replaced.set(id, option.name);
  };
  for (const { option, optionId } of rounds[0]) accept(option, optionId);
  for (const { option, optionId } of rounds[1]) {
    const requirement = option.requiresTrait!;
    if (!requirement.ids.some((id) => accepted.has(id))) {
      result.conflicts.set(optionId, `${option.name} requires ${requirement.label}. Pick one first.`);
      continue;
    }
    accept(option, optionId);
  }
  return result;
}

/** Race effects minus those whose `trait` is replaced. */
export function raceEffects(race: Race | undefined, replaced: ReadonlyMap<string, string>): Race['effects'] {
  return (race?.effects ?? []).filter((effect) => !('trait' in effect && effect.trait && replaced.has(effect.trait)));
}

/** `race.favoredClassCount` unless `race.favoredClassTrait` is replaced; 1 when unset. */
export function favoredClassLimit(race: Race | undefined, replaced: ReadonlyMap<string, string>): number {
  if (race?.favoredClassTrait && replaced.has(race.favoredClassTrait)) return 1;
  return race?.favoredClassCount ?? 1;
}

/** `race.features` names minus the replaced traits. */
export function raceTraitNames(catalog: Catalog, race: Race, replaced: ReadonlyMap<string, string>): string[] {
  const hidden = new Set([...replaced.keys()].map((id) => catalog.features.find((feature) => feature.id === id)?.name.toLowerCase())
    .filter((name): name is string => name !== undefined));
  return race.features.filter((name) => !hidden.has(name.toLowerCase()));
}

/** A race's creature type line, such as `Outsider (native)` or `Humanoid (elf, human)`. */
export function raceTypeText(race: Pick<Race, 'type' | 'subtypes'>) {
  const type = race.type[0]!.toUpperCase() + race.type.slice(1);
  return race.subtypes.length ? `${type} (${race.subtypes.join(', ')})` : type;
}
