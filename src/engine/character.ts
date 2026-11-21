import { baseFeatSlotId, type AbilityId, type Catalog, type Effect, type Feat, type StatId } from '../catalog/types';

export const abilityNames: Record<AbilityId, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export const abilities = Object.keys(abilityNames) as AbilityId[];
export const level = 1;
export const rulesetVersion = 'pf1e:level-1:1';

export interface CharacterChoices {
  name: string;
  raceId: string;
  classId: string;
  baseScores: Record<AbilityId, number | null>;
  racialAbility: AbilityId | '';
  favoredBonus: 'hp' | 'skill' | '';
  skillRanks: Record<string, number>;
  feats: Record<string, string>;
  bonusLanguages: string[];
}

export function createCharacter(): CharacterChoices {
  return {
    name: '',
    raceId: '',
    classId: '',
    baseScores: { str: null, dex: null, con: null, int: null, wis: null, cha: null },
    racialAbility: '',
    favoredBonus: '',
    skillRanks: {},
    feats: {},
    bonusLanguages: [],
  };
}

interface AbilityResult {
  base: number | null;
  adjustment: number;
  score: number | null;
  modifier: number | null;
}

type FeatCategory = Feat['category'];

interface FeatSlot {
  id: string;
  source: string;
  category: FeatCategory;
}

interface Issue {
  field: string;
  message: string;
}

const blankStats: Record<StatId, number> = { hp: 0, initiative: 0, ac: 0, fort: 0, ref: 0, will: 0 };

function prerequisiteReason(feat: Feat, scores: Record<AbilityId, AbilityResult>): string | undefined {
  const required = feat.prerequisites.find(({ ability, value }) => {
    const score = scores[ability].score;
    return score === null || score < value;
  });
  if (required) return `Requires ${abilityNames[required.ability]} ${required.value}.`;
}

function grantedSlots(effects: Effect[], source: string): FeatSlot[] {
  return effects.flatMap((effect) => {
    if (effect.kind !== 'extra-feat') return [];
    return Array.from({ length: effect.count }, (_, index) => ({
      id: index === 0 ? effect.id : `${effect.id}:${index + 1}`,
      source: effect.count === 1 ? source : `${source} (${index + 1})`,
      category: effect.category,
    }));
  });
}

function applyModifiers(effects: Effect[], totals: Record<StatId, number>) {
  for (const effect of effects) {
    if (effect.kind === 'stat-modifier') totals[effect.stat] += effect.value;
  }
}

export function evaluateCharacter(catalog: Catalog, choices: CharacterChoices) {
  const issues: Issue[] = [];
  function issue(field: string, message: string) {
    issues.push({ field, message });
  }

  const race = catalog.races.find(({ id }) => id === choices.raceId);
  const characterClass = catalog.classes.find(({ id }) => id === choices.classId);
  if (!choices.name.trim()) issue('name', 'Enter a character name.');
  if (!race) issue('race', choices.raceId ? 'Choose a race from the current catalog.' : 'Choose a race.');
  if (!characterClass) issue('class', choices.classId ? 'Choose a class from the current catalog.' : 'Choose a class.');
  if (characterClass && !choices.favoredBonus) issue('favored', 'Choose a favored class benefit.');

  const effects = [...(race?.effects ?? []), ...(characterClass?.effects ?? [])];
  const adjustments = effects.filter((effect) => effect.kind === 'ability-adjustment');
  const racialChoiceRequired = adjustments.some(({ ability }) => ability === 'chosen');
  const chosen = abilities.find((ability) => ability === choices.racialAbility);
  if (racialChoiceRequired && !chosen) issue('racialAbility', 'Choose an ability for the racial adjustment.');

  const scores = {} as Record<AbilityId, AbilityResult>;
  for (const ability of abilities) {
    const base = choices.baseScores[ability];
    const adjustment = adjustments.reduce((total, effect) => {
      const target = effect.ability === 'chosen' ? chosen : effect.ability;
      return target === ability ? total + effect.value : total;
    }, 0);
    const valid = base !== null && Number.isInteger(base) && base >= 3 && base <= 18;
    if (!valid) issue(`ability:${ability}`, 'Enter a whole number from 3 to 18.');
    const score = valid ? base + adjustment : null;
    scores[ability] = { base, adjustment, score, modifier: score === null ? null : Math.floor((score - 10) / 2) };
  }

  const intelligence = scores.int.modifier;
  const additionalRanks = effects.reduce((sum, effect) => sum + (effect.kind === 'skill-ranks' ? effect.value : 0), 0);
  const skillBudget = characterClass && intelligence !== null
    ? Math.max(1, characterClass.skillRanks + intelligence) + additionalRanks + (choices.favoredBonus === 'skill' ? 1 : 0)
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
    const rank = choices.skillRanks[skill.id] ?? 0;
    if (rank !== 0 && rank !== 1) issue(`skill:${skill.id}`, 'At level 1, use zero or one rank.');
    const validRank = rank === 1 && skillBudget !== null && spentRanks <= skillBudget ? 1 : 0;
    const classSkill = characterClass?.classSkills.includes(skill.id) ?? false;
    const ability = scores[skill.ability].modifier;
    const unavailable = skill.trainedOnly && !validRank;
    const total = ability === null || unavailable ? null : ability + validRank + (classSkill && validRank ? 3 : 0);
    return { ...skill, rank, classSkill, unavailable, total };
  });

  const slotDefinitions: FeatSlot[] = [{ id: baseFeatSlotId, source: 'Level 1', category: 'general' }];
  if (race) slotDefinitions.push(...grantedSlots(race.effects, race.name));
  if (characterClass) slotDefinitions.push(...grantedSlots(characterClass.effects, characterClass.name));
  const inactiveFeats = Object.entries(choices.feats)
    .filter(([id, feat]) => feat && !slotDefinitions.some((slot) => slot.id === id))
    .map(([id, featId]) => {
      const name = catalog.feats.find(({ id: candidate }) => candidate === featId)?.name ?? featId;
      issue(`feat:${id}`, `${name} is in a slot your current choices do not grant.`);
      return { id, featId, name };
    });

  const modifiers = { ...blankStats };
  applyModifiers(effects, modifiers);
  const featSlots = slotDefinitions.map((slot) => {
    const selected = choices.feats[slot.id] ?? '';
    const options = catalog.feats.map((feat) => {
      const otherSlot = slotDefinitions.find(({ id }) => id !== slot.id && choices.feats[id] === feat.id);
      const reason = (slot.category === 'combat' && feat.category !== 'combat' ? 'This slot requires a combat feat.' : undefined)
        ?? prerequisiteReason(feat, scores)
        ?? (otherSlot ? `Already selected in the ${otherSlot.source} slot.` : undefined);
      return { id: feat.id, name: feat.name, reason };
    });
    const currentOption = options.find(({ id }) => id === selected);
    const contributed = currentOption !== undefined && !currentOption.reason;
    if (contributed) applyModifiers(catalog.feats.find(({ id }) => id === selected)!.effects, modifiers);
    else issue(`feat:${slot.id}`, currentOption?.reason ?? (selected ? 'This feat is unavailable in the current catalog.' : 'Choose a feat.'));
    return { ...slot, selected, options, contributed };
  });

  const automatic = race?.languages ?? [];
  const eligible = race?.bonusLanguages ?? [];
  const bonusBudget = race && intelligence !== null ? Math.max(0, intelligence) : null;
  if (bonusBudget !== null && choices.bonusLanguages.length !== bonusBudget) {
    const remaining = bonusBudget - choices.bonusLanguages.length;
    issue('languages', remaining > 0
      ? `Choose ${remaining} more bonus ${remaining === 1 ? 'language' : 'languages'}.`
      : `Remove ${-remaining} bonus ${remaining === -1 ? 'language' : 'languages'} to stay within your budget.`);
  }
  const validChoices = choices.bonusLanguages.filter((id, index) => {
    if (!eligible.includes(id)) {
      issue(`language:${index}`, 'This language is not a bonus option for the current race.');
      return false;
    }
    if (choices.bonusLanguages.lastIndexOf(id) !== choices.bonusLanguages.indexOf(id)) {
      issue(`language:${index}`, 'Choose each bonus language only once.');
      return false;
    }
    return bonusBudget !== null && choices.bonusLanguages.length <= bonusBudget;
  });

  const dexterity = scores.dex.modifier;
  const constitution = scores.con.modifier;
  const wisdom = scores.wis.modifier;
  const stats = {
    hp: characterClass && constitution !== null
      ? Math.max(1, characterClass.hitDie + constitution) + (choices.favoredBonus === 'hp' ? 1 : 0) + modifiers.hp
      : null,
    initiative: dexterity === null ? null : dexterity + modifiers.initiative,
    bab: characterClass?.bab ?? null,
    fort: characterClass && constitution !== null ? characterClass.fort + constitution + modifiers.fort : null,
    ref: characterClass && dexterity !== null ? characterClass.ref + dexterity + modifiers.ref : null,
    will: characterClass && wisdom !== null ? characterClass.will + wisdom + modifiers.will : null,
    ac: dexterity === null ? null : 10 + dexterity + modifiers.ac,
  };

  return {
    complete: issues.length === 0,
    issues,
    race,
    characterClass,
    racialChoiceRequired,
    abilities: scores,
    stats,
    skillBudget,
    spentRanks,
    skills,
    inactiveSkills,
    featSlots,
    inactiveFeats,
    languages: { automatic, eligible, budget: bonusBudget, validChoices },
  };
}
