import { abilityNames, alignmentNames, type AbilityId, type Catalog, type StatId } from '../catalog/types';
import { changePicks, makeChoiceEvaluator, type CharacterIssue, type ChoiceCommand } from './choices';
import { abilityIds, evaluateAbilityGeneration, type AbilityGeneration } from './ability-generation';

export { abilityNames };
export const alignments = ['', ...alignmentNames] as const;
export const characterSteps = ['information', 'abilities', 'class', 'skills', 'languages', 'feats'] as const;
export type CharacterStep = typeof characterSteps[number];
export type { EvaluatedChoiceGroup } from './choices';

export const abilities = abilityIds;
export const level = 1;
export const rulesetVersion = 'pf1e:level-1:2';

export interface CharacterChoices {
  name: string;
  alignment: string;
  deityId?: string;
  hair: string;
  height: string;
  age: string;
  eyes: string;
  weight: string;
  generation: AbilityGeneration;
  creationStep: CharacterStep | null;
  raceId: string;
  classId: string;
  baseScores: Record<AbilityId, number | null>;
  skillRanks: Record<string, number>;
  picks: Record<string, string[]>;
}

export function createCharacter(): CharacterChoices {
  return {
    name: '',
    alignment: '',
    deityId: '',
    hair: '',
    height: '',
    age: '',
    eyes: '',
    weight: '',
    generation: { method: 'point-buy', budget: 15 },
    creationStep: 'information',
    raceId: '',
    classId: '',
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    skillRanks: {},
    picks: {},
  };
}

interface AbilityResult {
  base: number | null;
  adjustment: number;
  score: number | null;
  modifier: number | null;
}

export function evaluateCharacter(catalog: Catalog, choices: CharacterChoices) {
  const generation = evaluateAbilityGeneration(choices);
  const issues: CharacterIssue[] = [...generation.issues];
  function issue(field: string, message: string) {
    issues.push({ field, message });
  }

  const race = catalog.races.find(({ id }) => id === choices.raceId);
  const characterClass = catalog.classes.find(({ id }) => id === choices.classId);
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  const alignmentRestriction = deity ? `${deity.name} accepts these alignments: ${deity.allowedAlignments.join(', ')}.` : '';
  const alignmentOptions = alignments.map((alignment) => ({
    alignment,
    reason: alignment && deity && !deity.allowedAlignments.includes(alignment) ? alignmentRestriction : undefined,
  }));
  if (choices.deityId && !deity) issue('deity', 'Choose a deity from the current catalog or clear this choice.');
  if (deity && !deity.allowedAlignments.some((alignment) => alignment === choices.alignment)) {
    issue('alignment', choices.alignment ? alignmentRestriction : 'Choose an alignment allowed by your deity.');
  }
  if (!choices.name.trim()) issue('name', 'Enter a character name.');
  if (!race) issue('race', choices.raceId ? 'Choose a race from the current catalog.' : 'Choose a race.');
  if (!characterClass) issue('class', choices.classId ? 'Choose a class from the current catalog.' : 'Choose a class.');

  const choiceEvaluator = makeChoiceEvaluator(catalog, choices.picks, { race, characterClass });
  const automaticEffects = [...(race?.effects ?? []), ...(characterClass?.effects ?? [])];
  const adjustments = [...automaticEffects, ...choiceEvaluator.adjustments].filter(
    (effect) => effect.kind === 'ability-adjustment',
  );
  const scores = {} as Record<AbilityId, AbilityResult>;
  for (const ability of abilities) {
    const base = choices.baseScores[ability];
    const adjustment = adjustments.reduce((sum, effect) => effect.ability === ability ? sum + effect.value : sum, 0);
    const score = base !== null && generation.validAbilities.has(ability) ? base + adjustment : null;
    scores[ability] = { base, adjustment, score, modifier: score === null ? null : Math.floor((score - 10) / 2) };
  }

  const evaluated = choiceEvaluator.finish(scores);
  const modifiers: Record<StatId, number> = { hp: 0, initiative: 0, ac: 0, fort: 0, ref: 0, will: 0 };
  let additionalRanks = 0;
  for (const effect of [...automaticEffects, ...evaluated.effects]) {
    if (effect.kind === 'stat-modifier') modifiers[effect.stat] += effect.value;
    if (effect.kind === 'skill-ranks') additionalRanks += effect.value;
  }

  const intelligence = scores.int.modifier;
  const skillBudget = characterClass && intelligence !== null
    ? Math.max(1, characterClass.skillRanks + intelligence) + additionalRanks
    : null;
  const spentRanks = Object.values(choices.skillRanks).reduce(
    (sum, rank) => sum + (Number.isInteger(rank) && rank > 0 ? rank : 0), 0,
  );
  if (skillBudget !== null && spentRanks !== skillBudget) {
    const remaining = skillBudget - spentRanks;
    issue('skills', remaining > 0
      ? `Assign ${remaining} more skill ${remaining === 1 ? 'rank' : 'ranks'}.`
      : `Remove ${-remaining} skill ${remaining === -1 ? 'rank' : 'ranks'} to stay within your budget.`);
  }
  const knownSkills = new Set(catalog.skills.map(({ id }) => id));
  const inactiveSkills = Object.entries(choices.skillRanks).filter(([id, rank]) => !knownSkills.has(id) && rank !== 0);
  for (const [id] of inactiveSkills) issue(`skill:${id}`, `Remove the rank in unavailable skill ${id}.`);

  const skills = catalog.skills.map((skill) => {
    const rank = Object.hasOwn(choices.skillRanks, skill.id) ? choices.skillRanks[skill.id] : 0;
    if (rank !== 0 && rank !== 1) issue(`skill:${skill.id}`, 'At level 1, use zero or one rank.');
    const validRank = rank === 1 && skillBudget !== null && spentRanks <= skillBudget ? 1 : 0;
    const classSkill = characterClass?.classSkills.includes(skill.id) ?? false;
    const ability = scores[skill.ability].modifier;
    const unavailable = skill.trainedOnly && !validRank;
    const total = ability === null || unavailable ? null : ability + validRank + (classSkill && validRank ? 3 : 0);
    return { ...skill, rank, classSkill, unavailable, total };
  });

  const dexterity = scores.dex.modifier;
  const constitution = scores.con.modifier;
  const wisdom = scores.wis.modifier;
  const stats = {
    hp: characterClass && constitution !== null
      ? Math.max(1, characterClass.hitDie + constitution) + modifiers.hp
      : null,
    initiative: dexterity === null ? null : dexterity + modifiers.initiative,
    bab: characterClass?.bab ?? null,
    fort: characterClass && constitution !== null ? characterClass.fort + constitution + modifiers.fort : null,
    ref: characterClass && dexterity !== null ? characterClass.ref + dexterity + modifiers.ref : null,
    will: characterClass && wisdom !== null ? characterClass.will + wisdom + modifiers.will : null,
    ac: dexterity === null ? null : 10 + dexterity + modifiers.ac,
  };

  issues.push(...evaluated.issues);
  return {
    complete: issues.length === 0,
    generation,
    issues,
    race,
    characterClass,
    deity,
    alignmentOptions,
    alignmentRestriction,
    abilities: scores,
    stats,
    skillBudget,
    spentRanks,
    skills,
    inactiveSkills,
    choiceGroups: evaluated.choiceGroups,
    languages: evaluated.languages,
  };
}

export function applyChoice(choices: CharacterChoices, result: ReturnType<typeof evaluateCharacter>, command: ChoiceCommand) {
  return changePicks(choices.picks, result.choiceGroups, command);
}
