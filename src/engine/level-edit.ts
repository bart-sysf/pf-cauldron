import type { Catalog } from '../catalog/types';
import { evaluateCharacter, type AdvancementEntry, type CharacterChoices } from './character';
import { evaluateAdvancement } from './progression';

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
