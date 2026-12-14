import type { Catalog } from '../catalog/types';
import { evaluateCharacter, type AdvancementEntry, type CharacterChoices } from './character';
import { baseProgression, evaluateAdvancement } from './progression';
import { castingLevel } from './spell-progression';
import { isExtractCaster } from './extracts';

/** Evaluates a replacement for choices.advancement[index] against the character before that level. */
export function evaluateLevelEdit(catalog: Catalog, choices: CharacterChoices, index: number, draft: AdvancementEntry) {
  const before = { ...choices, advancement: choices.advancement.slice(0, index) };
  const evaluated = evaluateAdvancement(catalog, before, evaluateCharacter(catalog, before), draft);
  const advancement = choices.advancement.map((entry, at) => at === index ? draft : entry);
  return { ...evaluated, commit: evaluated.commit && { ...choices, advancement, creationStep: null } };
}

export interface LevelRow { level: number; classId: string; name: string; classLevel: number }

/** One row per advancement: the character level, the class taken and that class's level. */
export function levelRows(catalog: Catalog, choices: CharacterChoices): LevelRow[] {
  const counts = new Map<string, number>(choices.classId ? [[choices.classId, 1]] : []);
  return choices.advancement.map(({ classId }, index) => {
    const classLevel = (counts.get(classId) ?? 0) + 1;
    counts.set(classId, classLevel);
    return { level: index + 2, classId, name: catalog.classes.find(({ id }) => id === classId)?.name ?? classId, classLevel };
  });
}

export interface ClassLevelRow {
  id: string; name: string; level: number;
  /** Character levels taken in this class, such as `1–4, 7`. */
  levels: string;
  bab: number; fort: number; ref: number; will: number;
  /** Caster level from this class alone, or null for a class that doesn't cast at this level. */
  casterLevel: number | null;
}

/** Casting levels each spellcasting prestige class adds, as the replay assigns them. */
function castingAdvances(catalog: Catalog, choices: CharacterChoices) {
  const advances = new Map<string, number>();
  const targets = new Map<string, string[]>();
  const held: string[] = choices.classId ? [choices.classId] : [];
  for (const { classId, castingClassId } of choices.advancement) {
    const entry = catalog.classes.find(({ id }) => id === classId);
    if (entry?.advancesSpellcasting) {
      if (!targets.has(classId)) {
        targets.set(classId, held.filter((id) => !isExtractCaster(id)
          && catalog.classes.find((candidate) => candidate.id === id)?.progression?.casting));
      }
      const options = targets.get(classId)!;
      const chosen = options.find((id) => id === castingClassId) ?? (options.length === 1 ? options[0] : undefined);
      if (chosen) advances.set(chosen, (advances.get(chosen) ?? 0) + 1);
    }
    if (!held.includes(classId)) held.push(classId);
  }
  return advances;
}

/** One row per class, in the order the classes were first taken, with its own base attack and base saves. */
export function classLevelRows(catalog: Catalog, choices: CharacterChoices): ClassLevelRow[] {
  const advances = castingAdvances(catalog, choices);
  const taken = new Map<string, number[]>();
  [choices.classId, ...choices.advancement.map(({ classId }) => classId)].forEach((classId, index) => {
    if (classId) taken.set(classId, [...taken.get(classId) ?? [], index + 1]);
  });
  return [...taken].map(([id, characterLevels]) => {
    const entry = catalog.classes.find((candidate) => candidate.id === id);
    const level = characterLevels.length;
    const casting = entry?.progression?.casting;
    const runs: string[] = [];
    for (let at = 0; at < level;) {
      let end = at;
      while (characterLevels[end + 1] === characterLevels[end] + 1) end++;
      runs.push(end > at ? `${characterLevels[at]}–${characterLevels[end]}` : String(characterLevels[at]));
      at = end + 1;
    }
    return {
      id, name: entry?.name ?? id, level, levels: runs.join(', '),
      ...(entry ? baseProgression(entry, level) : { bab: 0, fort: 0, ref: 0, will: 0 }),
      casterLevel: casting && castingLevel(level, advances.get(id) ?? 0) >= casting.firstLevel
        ? castingLevel(level, advances.get(id) ?? 0) - casting.casterLevelOffset : null,
    };
  });
}
