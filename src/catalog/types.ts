export type AbilityId = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const alignmentNames = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil',
] as const;
export type Alignment = typeof alignmentNames[number];

export type StatId = 'hp' | 'initiative' | 'ac' | 'fort' | 'ref' | 'will';
export type StatTarget = StatId | 'saves' | 'attack' | 'melee' | 'ranged' | 'damage' | 'cmb' | 'cmd' | 'speed';
/** A skill ID, `knowledge` (every Knowledge skill) or `all`. */
export type SkillTarget = string;

export type BonusType = 'untyped' | 'dodge' | 'morale' | 'enhancement' | 'deflection' | 'natural' | 'racial'
  | 'insight' | 'luck' | 'sacred' | 'profane' | 'competence' | 'resistance' | 'inherent' | 'circumstance' | 'size';
export interface Scale {
  base?: number;
  level?: { multiplier?: number; divisor?: number; offset?: number };
  table?: [number, number][];
  ability?: AbilityId;
  abilityPositive?: boolean;
  min?: number;
  max?: number;
  levelBasis?: 'owner' | 'since-pick';
}
export type Amount = number | Scale;

interface Qualifiers {
  bonusType?: BonusType;
  vs?: string;
  when?: string;
  minLevel?: number;
  maxLevel?: number;
}
export type DefenseKind = 'dr' | 'resist' | 'immunity' | 'sr' | 'sense' | 'movement';

export type Effect =
  | { kind: 'ability-adjustment'; ability: AbilityId | 'chosen'; value: number }
  | { kind: 'extra-feat'; id: string; category: 'general' | 'combat'; count: number }
  | { kind: 'skill-ranks'; value: number; perLevel?: boolean }
  | ({ kind: 'skill-modifier'; skill: SkillTarget; value: Amount } & Qualifiers)
  | { kind: 'skill-focus'; skill: string }
  | { kind: 'grant-feat'; id: string }
  | { kind: 'proficiency'; id: string }
  | ({ kind: 'stat-modifier'; stat: StatTarget; value: Amount } & Qualifiers)
  | { kind: 'ability-bonus'; ability: AbilityId; value: Amount; bonusType: BonusType; when?: string; minLevel?: number; maxLevel?: number }
  | { kind: 'class-skill'; skill: SkillTarget; minLevel?: number }
  | { kind: 'untrained-skill'; skill: SkillTarget; minLevel?: number }
  | { kind: 'skill-unavailable'; abilities: AbilityId[]; except: string[]; when: string }
  | { kind: 'skill-substitute'; from: string; skills: string[] }
  | { kind: 'defense'; defense: DefenseKind; label: string; value?: Amount; stacks?: boolean; when?: string; minLevel?: number; maxLevel?: number }
  | { kind: 'rule-feature'; id: string }
  | { kind: 'language'; id: string }
  | { kind: 'cmb-class-level'; classId: string }
  | { kind: 'flag'; flag: 'uncanny-dodge' };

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
  | Extract<Effect, { kind: 'skill-ranks' | 'stat-modifier' | 'skill-modifier' | 'skill-focus' | 'grant-feat' | 'proficiency'
    | 'ability-bonus' | 'class-skill' | 'untrained-skill' | 'skill-substitute' | 'defense' | 'rule-feature' | 'language' }>;
export type FeatEffect = Extract<Effect, { kind: 'stat-modifier' | 'skill-modifier' | 'skill-focus' | 'proficiency' }>;

export type Prerequisite =
  | { kind: 'minimum-ability'; ability: AbilityId; value: number }
  | { kind: 'race' | 'class'; id: string }
  | { kind: 'any-class' }
  | { kind: 'minimum-bab' | 'minimum-character-level' | 'minimum-caster-level'; value: number }
  | { kind: 'minimum-class-level'; id: string; value: number }
  | { kind: 'skill-ranks'; id: string; value: number }
  | { kind: 'feat' | 'class-feature' | 'proficiency'; id: string }
  | { kind: 'deity-domain'; id: string }
  | { kind: 'alignment-domain'; component: 'Lawful' | 'Chaotic' | 'Good' | 'Evil' }
  | { kind: 'special'; note: string };

export interface Entity {
  id: string;
  name: string;
}

export interface Race extends Entity {
  size: 'small' | 'medium';
  speed: number;
  favoredClassCount?: number;
  effects: Effect[];
  features: string[];
  situational?: string[];
  languages: string[];
  bonusLanguages: string[];
  openBonusLanguages?: boolean;
}

export type BaseSave = 'fort' | 'ref' | 'will';
export type ClassAlignment = 'nonlawful' | 'neutral-axis' | 'lawful' | 'lawful-good' | 'cleric';

export interface ClassLevel {
  level: number;
  features: string[];
  featureIds?: string[];
  details?: Record<string, string>;
  slots?: (number | null)[];
  known?: (number | null)[];
}
export interface ClassProgression {
  bab: 'fast' | 'medium' | 'slow';
  goodSaves: BaseSave[];
  alignment?: ClassAlignment;
  casting?: {
    ability: AbilityId;
    firstLevel: number;
    casterLevelOffset: number;
    mode: 'known' | 'spellbook' | 'list';
    atWill: boolean;
  };
  levels: ClassLevel[];
}

export interface Spell extends Entity {
  school: string;
  descriptors: string[];
  levels: Record<string, number>;
}
export type SpellGrantMap = Record<string, Record<string, string>>;

export interface CharacterClass extends Entity {
  hitDie: number;
  skillRanks: number;
  bab: number;
  fort: number;
  ref: number;
  will: number;
  classSkills: string[];
  progression?: ClassProgression;
  proficiencies?: string[];
  effects: Effect[];
  features: string[];
  situational?: string[];
}

export interface Skill extends Entity {
  ability: AbilityId;
  trainedOnly: boolean;
}

export interface Feat extends Entity {
  note?: string;
  category: 'general' | 'combat';
  prerequisites: Prerequisite[];
  effects: FeatEffect[];
  parameter?: { kind: 'skill' | 'weapon' | 'school'; baseId: string; target: string };

}

export type FeatureSource =
  | { kind: 'class'; classId: string; featureId: string }
  | { kind: 'class'; classId: string; level: number }
  | { kind: 'race'; raceId: string }
  | { kind: 'feat'; featId: string }
  | { kind: 'option'; optionIds: string[]; levelOf: string[] };
export interface FeatureValue {
  label: string;
  amount?: Amount;
  format?: 'number' | 'bonus' | 'feet';
  dice?: { count: Amount; sides: 3 | 4 | 6 | 8 | 10 | 12; bonus?: Amount };
  text?: string;
  table?: [number, string][];
  bySize?: { small: [number, string][]; medium: [number, string][] };
}
export interface Feature extends Entity {
  source: FeatureSource;
  minLevel?: number;
  type?: 'Ex' | 'Su' | 'Sp';
  summary: string;
  uses?: { amount: Amount; per: 'day' | 'rounds' | 'minutes' | 'feet' | 'points'; atWillFrom?: number };
  dc?: Amount;
  values?: FeatureValue[];
  state?: { id: string; name: string };
  effects: Effect[];
}

export interface Deity extends Entity {
  description: string;
  alignment: Alignment;
  allowedAlignments: Alignment[];
  domains?: string[];
  favoredWeapon?: string;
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
  trigger?: { kind: 'character-level'; levels: number[] } | { kind: 'class-level'; classId: string; levels: number[] };
  prerequisites?: Prerequisite[];
  allowRepeat?: boolean;
  ignorePrerequisites?: boolean;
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
  sourceByKind: Record<string, Record<string, string>>;
  choiceGroups: ChoiceGroup[];
  choiceGrants: ChoiceGrant[];
  choiceOptions: ChoiceOption[];
  races: Race[];
  features: Feature[];
  classes: CharacterClass[];
  skills: Skill[];
  feats: Feat[];
  deities: Deity[];
  spells: Spell[];
  spellGrants: { domains: SpellGrantMap; bloodlines: SpellGrantMap };
  languages: (Entity & { secret?: boolean })[];
}
