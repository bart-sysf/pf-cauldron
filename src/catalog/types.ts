export type AbilityId = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const alignmentNames = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil',
] as const;
export type Alignment = typeof alignmentNames[number];

export type StatId = 'hp' | 'initiative' | 'ac' | 'fort' | 'ref' | 'will';

export type Effect =
  | { kind: 'ability-adjustment'; ability: AbilityId | 'chosen'; value: number }
  | { kind: 'extra-feat'; id: string; category: 'general' | 'combat'; count: number }
  | { kind: 'skill-ranks'; value: number }
  | { kind: 'stat-modifier'; stat: StatId; value: number };

export const abilityNames: Record<AbilityId, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export type ChoiceEffect =
  | { kind: 'ability-adjustment'; ability: AbilityId; value: number }
  | Extract<Effect, { kind: 'skill-ranks' | 'stat-modifier' }>;

export type Prerequisite =
  | { kind: 'minimum-ability'; ability: AbilityId; value: number }
  | { kind: 'race' | 'class'; id: string }
  | { kind: 'any-class' };


export interface Entity {
  id: string;
  name: string;
}

export interface Race extends Entity {
  effects: Effect[];
  features: string[];
  situational: string[];
  languages: string[];
  bonusLanguages: string[];
}

export interface CharacterClass extends Entity {
  hitDie: number;
  skillRanks: number;
  bab: number;
  fort: number;
  ref: number;
  will: number;
  classSkills: string[];
  effects: Effect[];
  features: string[];
  situational: string[];
}

export interface Skill extends Entity {
  ability: AbilityId;
  trainedOnly: boolean;
}

export interface Feat extends Entity {
  note?: string;
  category: 'general' | 'combat';
  prerequisites: Prerequisite[];
  effects: Extract<Effect, { kind: 'stat-modifier' }>[];
}

export interface Deity extends Entity {
  description: string;
  alignment: Alignment;
  allowedAlignments: Alignment[];
}

export interface Manifest extends Entity {
  version: string;
  ruleset: 'pf1e';
  license: string;
  sourceUrl: string;
  book?: string;
}

export interface ChoiceGroup extends Entity {
  order: number;
}

export type GrantOwner = { kind: 'race' | 'class'; id: string } | { kind: 'any-class' };

export type ChoicePool =
  | { kind: 'feats'; category: Feat['category'] }
  | { kind: 'options' | 'languages' | 'ability-adjustments' };

export interface ChoiceGrant extends Entity {
  groupId: string;
  source: string;
  owner?: GrantOwner;
  allowance: { kind: 'fixed'; count: number } | { kind: 'intelligence' };
  pool: ChoicePool;
  required: boolean;
}

export interface ChoiceOption extends Entity {
  groupId: string;
  grantId?: string;
  source: string;
  prerequisites: Prerequisite[];
  effects: ChoiceEffect[];
  note?: string;
}

export const standardGroups = {
  levelFeat: 'level-feat',
  racialFeats: 'racial-bonus-feats',
  classFeats: 'class-bonus-feats',
  favored: 'favored-benefit',
  ability: 'racial-adjustment',
  languages: 'bonus-languages',
};

export interface Catalog {
  manifest: Manifest;
  manifests: Manifest[];
  sourceById: Record<string, string>;
  choiceGroups: ChoiceGroup[];
  choiceGrants: ChoiceGrant[];
  choiceOptions: ChoiceOption[];
  races: Race[];
  classes: CharacterClass[];
  skills: Skill[];
  feats: Feat[];
  deities: Deity[];
  languages: Entity[];
}
