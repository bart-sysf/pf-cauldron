export const baseFeatSlotId = 'level-one';
export type AbilityId = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type StatId = 'hp' | 'initiative' | 'ac' | 'fort' | 'ref' | 'will';

export type Effect =
  | { kind: 'ability-adjustment'; ability: AbilityId | 'chosen'; value: number }
  | { kind: 'extra-feat'; id: string; category: 'general' | 'combat'; count: number }
  | { kind: 'skill-ranks'; value: number }
  | { kind: 'stat-modifier'; stat: StatId; value: number };

export type Prerequisite = { kind: 'minimum-ability'; ability: AbilityId; value: number };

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
  effects: Effect[];
}

export interface Manifest extends Entity {
  version: string;
  ruleset: 'pf1e';
  license: string;
  sourceUrl: string;
}

export interface Catalog {
  manifest: Manifest;
  races: Race[];
  classes: CharacterClass[];
  skills: Skill[];
  feats: Feat[];
  languages: Entity[];
}
