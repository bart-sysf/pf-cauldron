import type { Archetype, ArchetypeTouch, Catalog, ChoiceOption } from '../catalog/types';
import type { CharacterChoices } from './character';
import { proficiencyLabels } from './class-preview';
import { firstPrerequisite } from './prerequisites';

export interface ArchetypePick { option: ChoiceOption & { archetype: Archetype }; classId: string; eligible: boolean }

function chosenClassFeatures(catalog: Catalog, classId: string, picks: Record<string, string[]>) {
  const selected = catalog.choiceGrants.flatMap((grant) => {
    if (grant.trigger?.kind !== 'class-level' || grant.trigger.classId !== classId
      || !grant.trigger.levels.includes(1) || grant.id === `${classId}-archetype`) return [];
    const count = grant.allowance.kind === 'fixed' ? grant.allowance.count : 0;
    return (picks[`${grant.id}:${classId}:1`] ?? []).slice(0, count).flatMap((id) => {
      const option = catalog.choiceOptions.find((entry) => entry.id === id && entry.grantId === grant.id);
      return option ? [{ id, prerequisites: [...grant.prerequisites ?? [], ...option.prerequisites] }] : [];
    });
  });
  const features = new Set<string>();
  const context = { classId, classLevels: new Map([[classId, 1]]), level: 1, features };
  for (let size = -1; size !== features.size;) {
    size = features.size;
    for (const { id, prerequisites } of selected) {
      if (!firstPrerequisite(catalog, prerequisites, context)) features.add(id);
    }
  }
  return features;
}

export function archetypePicks(catalog: Catalog, choices: Partial<Pick<CharacterChoices, 'picks' | 'advancement'>>): ArchetypePick[] {
  const result: ArchetypePick[] = [];
  for (const picks of [choices.picks, ...(choices.advancement ?? []).map((entry) => entry.picks)]) {
    for (const [key, ids] of Object.entries(picks ?? {})) {
      const match = /^([a-z0-9-]+)-archetype:\1:1$/.exec(key);
      if (!match) continue;
      const [, classId] = match;
      for (const id of ids) {
        const option = catalog.choiceOptions.find((entry) => entry.id === id);
        if (option?.archetype?.classId === classId) {
          const eligible = !option.prerequisites.length || !firstPrerequisite(catalog, option.prerequisites, {
            classId, features: chosenClassFeatures(catalog, classId, picks!),
          });
          result.push({ classId, option: { ...option, archetype: option.archetype }, eligible });
        }
      }
    }
  }
  return result;
}

const touches = (archetype: Archetype) => [...archetype.replaces ?? [], ...archetype.alters ?? []];

export function sharedFeature(a: Archetype, b: Archetype): string | undefined {
  if (a.classId !== b.classId) return undefined;
  const other = touches(b);
  return touches(a).find(({ featureId, levels }) => other.some((touch) => touch.featureId === featureId
    && (!levels || !touch.levels || touch.levels.some((level) => levels.includes(level)))))?.featureId;
}

export function effectiveArchetypes(picks: ArchetypePick[]): ArchetypePick[] {
  const applied: ArchetypePick[] = [];
  for (const pick of picks) {
    if (pick.eligible && !applied.some(({ option }) => sharedFeature(pick.option.archetype, option.archetype))) applied.push(pick);
  }
  return applied;
}

export function classFeatureName(catalog: Catalog, classId: string, featureId: string): string {
  const feature = catalog.features.find(({ source }) => source.kind === 'class' && source.classId === classId
    && 'featureId' in source && source.featureId === featureId);
  if (feature) return feature.name;
  const rows = catalog.classes.find(({ id }) => id === classId)?.progression?.levels ?? [];
  const row = rows.find(({ featureIds }) => featureIds?.includes(featureId));
  return row?.features[row.featureIds!.indexOf(featureId)] ?? featureId;
}

export function archetypeSummary(catalog: Catalog, archetype: Archetype): string[] {
  const result: string[] = [];
  const names = (entries: ArchetypeTouch[]) => entries.map(({ featureId, levels }) => {
    const name = classFeatureName(catalog, archetype.classId, featureId);
    return levels ? `${name} (level${levels.length > 1 ? 's' : ''} ${levels.join(', ')})` : name;
  }).join(', ');
  if (archetype.replaces) result.push(`Replaces ${names(archetype.replaces)}`);
  if (archetype.alters) result.push(`Alters ${names(archetype.alters)}`);
  if (archetype.removesBloodlineSpellAt) {
    result.push(`Removes the bloodline spell at ${archetype.removesBloodlineSpellAt.join(', ')}`);
  }
  const changes = (change: { add?: string[]; remove?: string[] } | undefined, name: (id: string) => string) => [
    change?.add && `adds ${change.add.map(name).join(', ')}`,
    change?.remove && `loses ${change.remove.map(name).join(', ')}`,
  ].filter(Boolean).join('; ');
  const skills = changes(archetype.classSkills, (id) => catalog.skills.find((skill) => skill.id === id)?.name ?? id);
  const proficiencies = changes(archetype.proficiencies, (id) =>
    proficiencyLabels[id] ?? catalog.items.find((item) => item.id === id)?.name ?? id);
  if (skills) result.push(`Class skills: ${skills}`);
  if (proficiencies) result.push(`Proficiencies: ${proficiencies}`);
  if (archetype.skillRanks !== undefined) result.push(`Skill ranks: ${archetype.skillRanks} + Int modifier`);
  return result;
}

export function delayTable(table: [number, number][], replaced: ReadonlySet<number>): [number, number][] {
  const step = table[0]?.[1] ?? 0;
  const arithmetic = table.every(([, value], index) => value === step * (index + 1));
  const kept = table.filter(([level]) => !replaced.has(level));
  return arithmetic ? kept.map(([level], index) => [level, step * (index + 1)]) : kept;
}
