export type AbilityId = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const alignmentNames = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil',
] as const;
export type Alignment = typeof alignmentNames[number];

export type StatId = 'hp' | 'initiative' | 'ac' | 'fort' | 'ref' | 'will';
export type StatTarget = StatId | 'saves' | 'attack' | 'melee' | 'ranged' | 'damage' | 'melee-damage' | 'cmb' | 'cmd' | 'speed';
/** A skill ID, `knowledge` (every Knowledge skill) or `all`. */
export type SkillTarget = string;

export type BonusType = 'untyped' | 'dodge' | 'morale' | 'enhancement' | 'deflection' | 'natural' | 'racial'
  | 'insight' | 'luck' | 'sacred' | 'profane' | 'competence' | 'resistance' | 'inherent' | 'circumstance' | 'size'
  | 'armor' | 'shield' | 'natural-enhancement' | 'alchemical' | 'trait';
export interface Scale {
  base?: number;
  level?: { multiplier?: number; divisor?: number; offset?: number };
  table?: [number, number][];
  ability?: AbilityId;
  abilityPositive?: boolean;
  min?: number;
  max?: number;
  /** `character` reads the total character level for the `level` part; `bab` and `caster-level` read those numbers. */
  levelBasis?: 'owner' | 'since-pick' | 'character' | 'bab' | 'caster-level';
  /** Adds one per `divisor` levels the character has beyond the owner's level. */
  otherLevels?: { divisor: number };
  /** The level term and `otherLevels` count this class's levels instead of the owner's. */
  classLevel?: string;
  /** The enhancement bonus of the item property that owns the effect, times `multiplier`. */
  enhancement?: { multiplier?: number };
}
export type Amount = number | Scale;
export type StateDuration = { rounds: Amount } | { minutes: Amount } | { hours: true };

export type WeaponGroup = 'axes' | 'heavy-blades' | 'light-blades' | 'bows' | 'close' | 'crossbows' | 'double' | 'flails'
  | 'hammers' | 'monk' | 'natural' | 'pole-arms' | 'spears' | 'thrown' | 'firearms';
export const weaponGroupNames: Record<WeaponGroup, string> = {
  axes: 'Axes', 'heavy-blades': 'Heavy Blades', 'light-blades': 'Light Blades', bows: 'Bows', close: 'Close',
  crossbows: 'Crossbows', double: 'Double', flails: 'Flails', hammers: 'Hammers', monk: 'Monk', natural: 'Natural',
  'pole-arms': 'Pole Arms', spears: 'Spears', thrown: 'Thrown', firearms: 'Firearms',
};

export const gateIds = (when: string | string[] | undefined) => when === undefined ? [] : [when].flat();
export const sessionGates = ['mounted'] as const;

export const maneuverNames = {
  'bull-rush': 'bull rush', 'dirty-trick': 'dirty trick', disarm: 'disarm', drag: 'drag', grapple: 'grapple',
  overrun: 'overrun', reposition: 'reposition', steal: 'steal', sunder: 'sunder', trip: 'trip',
} as const;
export type ManeuverId = keyof typeof maneuverNames;

interface Qualifiers {
  bonusType?: BonusType;
  vs?: string;
  weapon?: string;
  weaponGroup?: WeaponGroup;
  when?: string | string[];
  /** The effect is skipped while any of these states is on. */
  unless?: string | string[];
  minLevel?: number;
  maxLevel?: number;
}
export type DefenseKind = 'dr' | 'resist' | 'immunity' | 'sr' | 'sense' | 'movement';

export type CombatFlag = 'flat-footed' | 'denied-dex' | 'half-speed' | 'no-run' | 'no-move' | 'prone' | 'no-two-hands'
  | 'no-actions' | 'extra-attack';
export const combatFlags: readonly CombatFlag[] = ['flat-footed', 'denied-dex', 'half-speed', 'no-run', 'no-move', 'prone',
  'no-two-hands', 'no-actions', 'extra-attack'];
/** How a power with uses appears in the Special attacks panel. `effect` may hold `{dice}`, `{amount}` and `{dc}`. */
export interface PowerCombat {
  action: string;
  reach?: string;
  attack?: 'melee-touch' | 'ranged-touch';
  effect?: string;
}

export type SubstituteTarget = 'skill' | 'fort' | 'ref' | 'will' | 'ac' | 'cmb' | 'cmd' | 'initiative' | 'attack' | 'damage';

export type SpellStat = 'dc' | 'caster-level' | 'concentration' | 'spell-resistance';

export type Effect =
  | { kind: 'ability-adjustment'; ability: AbilityId | 'chosen'; value: number }
  | { kind: 'extra-feat'; id: string; category: 'general' | 'combat'; count: number; trait?: string }
  | { kind: 'skill-ranks'; value: number; perLevel?: boolean; trait?: string }
  | { kind: 'ability-check'; ability: AbilityId; value: Amount; bonusType?: BonusType; vs?: string }
  | ({ kind: 'skill-modifier'; skill: SkillTarget; value: Amount; atTenRanks?: number } & Qualifiers)
  | { kind: 'armor-adjustment'; maxDex?: Amount; checkPenalty?: Amount; ignorePenalty?: 'armor' | 'all'; normalSpeed?: true;
      categories?: ('light' | 'medium' | 'heavy')[]; feature?: string; floor?: number; skill?: string; ability?: 'str' | 'dex'; minLevel?: number }
  | { kind: 'shield-bonus'; value: Amount; minLevel?: number }
  /** The equipped shield's base bonus counts for CMD while the equipment state `when` is on. */
  | { kind: 'shield-cmd'; when: string }
  /** The feat bonuses to the save DC, caster level and spell resistance checks of these spells count twice. */
  | { kind: 'spell-perfection'; spells: string[] }
  | { kind: 'spell-modifier'; stat: SpellStat; value: Amount; bonusType?: BonusType; schools?: string[]; subschools?: string[];
      descriptors?: string[]; spells?: string[]; classId?: string; arcane?: true; defensive?: true; vs?: string; when?: string; minLevel?: number }
  | { kind: 'skill-focus'; skill: string }
  | { kind: 'grant-feat'; id: string; minimumAbility?: { ability: AbilityId; value: number } }
  | { kind: 'feat-equivalent'; id: string }
  | { kind: 'proficiency'; id: string }
  /** Doubles the base slots of this spell level for each arcane class (a Ring of wizardry). */
  | { kind: 'double-slots'; level: number }
  /** Unarmed strikes and natural attacks gain this enhancement bonus; `perRound` limits it to some attacks. */
  | { kind: 'strike-enhancement'; value: number; perRound?: true }
  | ({ kind: 'stat-modifier'; stat: StatTarget; value: Amount; /** Only for `cmb` and `cmd`: the bonus counts for these maneuvers. */ maneuvers?: ManeuverId[] } & Qualifiers)
  | { kind: 'maneuver-safe'; maneuvers: ManeuverId[] }
  | { kind: 'ability-bonus'; ability: AbilityId; value: Amount; bonusType: BonusType; when?: string; minLevel?: number; maxLevel?: number }
  | { kind: 'class-skill'; skill: SkillTarget; minLevel?: number; ifClassSkill?: { value: number; bonusType: BonusType } }
  | { kind: 'untrained-skill'; skill: SkillTarget; minLevel?: number }
  | { kind: 'base-speed'; value: number }
  | { kind: 'language-rules'; automatic?: string[]; intelligenceBonus?: false; linguisticsPerRank?: 0.5 | 2 }
  | { kind: 'skill-unavailable'; abilities: AbilityId[]; except: string[]; when: string }
  | { kind: 'skill-substitute'; from: string; skills: string[] }
  | { kind: 'ability-substitute'; ability: AbilityId; from: AbilityId[]; target: SubstituteTarget; skill?: SkillTarget;
      mode?: 'best'; weapon?: string; attack?: 'melee' | 'thrown' | 'ranged'; oneHanded?: true }
  | { kind: 'defense'; defense: DefenseKind; label: string; value?: Amount; stacks?: boolean; when?: string; minLevel?: number; maxLevel?: number }
  | { kind: 'rule-feature'; id: string }
  | { kind: 'language'; id: string }
  | { kind: 'cmb-class-level'; classId: string }
  | { kind: 'weapon-critical'; weapon: string }
  | { kind: 'flag'; flag: 'uncanny-dodge' | 'weapon-finesse' | 'steady-speed' | 'mighty-charge' | 'supreme-charge' | 'double-slice' | 'two-handed-thrower' | 'shield-master' | 'ignore-age-penalties' }
  | { kind: 'combat-flag'; flag: CombatFlag; when?: string }
  | { kind: 'option-modifier'; option: string; twoHanded?: number; firstAttack?: 'two-handed'; dieBonus?: { value: number; max: number }; confirm?: true; note?: string }
  | { kind: 'feature-modifier'; features?: string[]; classFeatures?: string[]; uses?: Amount; dc?: Amount; value?: string; amount?: Amount; note?: string; minLevel?: number }
  | { kind: 'extra-choice'; grant: string; count: number }
  | { kind: 'starting-wealth'; gp: number; fixed?: true }
  | { kind: 'natural-attack'; id: string; name: string; damage: { small: string; medium: string }; damageType: string; count?: number; unless?: string }
  | { kind: 'casting-score'; classId: string; value: number; requires: string[] }
  | { kind: 'domain-caster-level'; options: string[]; value: number }
  | { kind: 'spell-list'; classId: string; spells: Record<string, number> }
  | { kind: 'spell-list-choice'; classId: string; levels: number[]; fromClasses: string[]; schools?: string[]; descriptors?: string[] };

export const creatureTypes = [
  'aberration', 'animal', 'construct', 'dragon', 'fey', 'humanoid', 'magical beast', 'monstrous humanoid', 'ooze', 'outsider',
  'plant', 'undead', 'vermin',
] as const;
export type CreatureType = typeof creatureTypes[number];

export const abilityNames: Record<AbilityId, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** Every effect a feature, feat or item can carry. */
export type CharacterEffect = Exclude<Effect, { kind: 'ability-adjustment' }>;
export type ChoiceEffect =
  | { kind: 'ability-adjustment'; ability: AbilityId; value: number }
  | CharacterEffect;
export type FeatEffect = CharacterEffect;

type BasePrerequisite =
  | { kind: 'minimum-ability'; ability: AbilityId; value: number }
  | { kind: 'race' | 'class'; id: string }
  | { kind: 'any-class' }
  | { kind: 'minimum-bab' | 'minimum-character-level' | 'minimum-caster-level'; value: number }
  | { kind: 'minimum-class-level'; id: string; value: number }
  | { kind: 'skill-ranks'; id: string; value: number }
  | { kind: 'feat' | 'class-feature' | 'proficiency'; id: string }
  | { kind: 'without-class-feature'; ids: string[] }
  /** None of these options is picked. Unlike `without-class-feature`, an option borrowed through `featuresOf` doesn't count. */
  | { kind: 'without-choice'; ids: string[] }
  | { kind: 'races' | 'racial-trait'; ids: string[] }
  | { kind: 'deity-alignment' }
  | { kind: 'deity-domain'; id: string; subdomain?: string }
  | { kind: 'deity'; id: string }
  | { kind: 'deity-group'; groups: DeityGroup[]; label: string }
  | { kind: 'alignment-domain'; component: 'Lawful' | 'Chaotic' | 'Good' | 'Evil' }
  | { kind: 'special'; note: string }
  | { kind: 'castable-spell-level'; value: number; prepared?: true; arcane?: true }
  | { kind: 'sneak-attack-dice'; value: number }
  | { kind: 'castable-spell'; ids: string[]; label: string }
  | { kind: 'feat-count'; ids: string[]; count: number; label: string };

export type Prerequisite = BasePrerequisite | { kind: 'any-of'; rules: BasePrerequisite[]; label?: string };

export type Language = Entity & { secret?: boolean; spokenBy: string; summary: string };

export interface Entity {
  id: string;
  name: string;
}

export interface Race extends Entity {
  size: 'small' | 'medium';
  speed: number;
  type: CreatureType;
  subtypes: string[];
  favoredClassCount?: number;
  /** Race feature id; replacing it lowers the favored class count to 1. */
  favoredClassTrait?: string;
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
    /** Cast every spell on this class's list at the same level, such as the investigator's `alchemist`. */
    spellList?: string;
  };
  levels: ClassLevel[];
}

export interface ComponentUse { item: string; quantity?: number; per?: { label: string; quantity: number; min: number } }
export interface SpellComponents {
  df?: 'required' | 'instead-of-material' | 'instead-of-focus';
  materials?: ComponentUse[];
  foci?: ComponentUse[];
  variants?: { label: string; materials: ComponentUse[] }[];
  note?: string;
}
export const spellSubschools = [
  'calling', 'charm', 'compulsion', 'creation', 'figment', 'glamer', 'healing',
  'pattern', 'phantasm', 'polymorph', 'scrying', 'shadow', 'summoning', 'teleportation',
] as const;
export interface Spell extends Entity {
  school: string;
  subschool?: typeof spellSubschools[number];
  descriptors: string[];
  levels: Record<string, number>;
  /** Can be made into a potion. */
  potion?: true;
  components?: SpellComponents;
}
export type SpellGrantMap = Record<string, Record<string, string>>;

export interface DomainSpellGrant { spellId: string; note?: string }

export interface SubdomainParent {
  domain: string;
  replaceFeatureIds: string[];
  spellOverrides: Record<string, DomainSpellGrant[]>;
}

export interface Subdomain extends Entity {
  powerIds: string[];
  parents: SubdomainParent[];
  apocryphal?: true;
  prerequisites?: Prerequisite[];
}

export interface SubdomainChoice {
  subdomainId: string;
  parentDomainId: string;
  spellKey: string;
}
export interface OracleSpellGrant {
  spell: string;
  level: number;
  at: number;
  basis: 'oracle' | 'curse';
}

export interface WitchSpellGrant {
  spell: string;
  level: number;
  at: number;
  choice?: string;
  note?: string;
}

export interface ShamanSpiritSpell {
  level: number;
  spell: string;
  note?: string;
}

export type ShamanSpiritTier = 'ability' | 'greater' | 'true' | 'manifestation' | 'animal';

export interface CharacterClass extends Entity {
  archetypeChanges?: {
    removedGrants: { id: string; levels?: number[]; by: string }[];
    bonusFeats: Record<string, string[]>;
  };
  alternateOf?: string;
  prestige?: true;
  /** Checked against the character before the first level of a prestige class. */
  requirements?: Prerequisite[];
  /** Each level adds one effective casting level to a casting class held before the first level. */
  advancesSpellcasting?: true;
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
  repeatable?: boolean;
  grit?: true;
  category: 'general' | 'combat';
  prerequisites: Prerequisite[];
  effects: FeatEffect[];
  parameter?: { kind: 'skill' | 'weapon' | 'school' | 'deity'; baseId: string; target: string };
  /** Metamagic feats: slot levels added, or 'heighten' for a chosen level. */
  metamagic?: number | 'heighten';
  /** Feature id whose uses this feat spends. */
  spends?: string;
  combat?: PowerCombat;
  /** A story feat: its goal and the benefit once the feature's `-goal` state is on. */
  story?: { goal: string; completion: string };
}

export type FeatureSource =
  | { kind: 'class'; classId: string; featureId: string }
  | { kind: 'class'; classId: string; level: number }
  | { kind: 'race'; raceId: string }
  | { kind: 'feat'; featId: string }
  | { kind: 'option'; optionIds: string[]; levelOf: string[] }
  | { kind: 'homebrew'; sourceId: string; sourceName: string };
export type OptionAttackKind = 'melee' | 'ranged' | 'thrown';
export interface OptionStat {
  stat: 'attack' | 'melee' | 'ranged' | 'damage' | 'melee-damage' | 'cmb' | 'cmd' | 'ac';
  value: Amount; perStep?: true; negative?: true; bonusType?: BonusType; vs?: string; weapon?: string; maneuvers?: ManeuverId[];
  ranks?: { skill: string; min: number };
}
export interface OptionDamageEntry { value: Amount; perStep?: true; attacks: OptionAttackKind[]; twoHanded?: number; offHand?: number }
export type LineAction =
  | { kind: 'vital-strike'; dice: 2 | 3 | 4 }
  | { kind: 'single-attack'; attack?: Amount; damage?: Amount; strength?: number }
  | { kind: 'note' };
/** A whole number, or one per `every` caster levels (default 1) up to `max`. */
export type LastingAmount = number | { every?: number; max: number };
export interface LastingLine {
  label: string; action?: string;
  attack?: { base: 'bab' | 'caster-level' | 'melee' | 'ranged'; ability?: AbilityId | 'casting'; bonusOnly?: true; enhancement?: number; iterative?: true; label?: string };
  damage?: { count: LastingAmount; sides: 4 | 6 | 8 | 10 | 12; bonus?: LastingAmount; type?: string; per?: string };
  critical?: 'deity' | { threat: 18 | 19 | 20; multiplier: number };
  save?: { save: 'fortitude' | 'reflex' | 'will'; effect: 'negates' | 'half' | 'partial' };
  text?: string;
}
/** A spell that stays on the battlefield; its id is the spell's id. */
export interface LastingSpell {
  id: string;
  duration: { unit: 'round' | 'minute' | 'hour'; perLevel: number } | { rounds: number };
  concentration?: true; dismissible?: true;
  charges?: { count: LastingAmount; label: 'bolts' | 'stones'; button: string };
  attackCost?: { rounds: number; button: string };
  lines: LastingLine[];
}
/** A switch in the Options panel, or an action line under a weapon. */
export interface CombatOption extends Entity {
  feats?: string[]; features?: string[]; choiceOptions?: string[];
  when?: string | string[];
  excludes?: string[]; blockedBy?: string[]; terrain?: true; blockedText?: string;
  step?: Amount;
  effects: OptionStat[];
  damage?: OptionDamageEntry[];
  extraAttacks?: { count: number; attacks: OptionAttackKind; weapon?: string };
  noAttacks?: true;
  spends?: { feature: string; amount: number };
  values?: FeatureValue[];
  notes?: string[];
  action?: LineAction;
  lines?: { attacks: OptionAttackKind[]; grip?: 'two-handed'; groups?: WeaponGroup[]; weapons?: string[] };
  replaces?: string[];
}

export interface FeatureValue {
  label: string;
  amount?: Amount;
  format?: 'number' | 'bonus' | 'feet';
  dice?: { count: Amount; sides: 3 | 4 | 6 | 8 | 10 | 12; bonus?: Amount };
  text?: string;
  table?: [number, string][];
  bySize?: { small: [number, string][]; medium: [number, string][] };
}
export interface WitchHex {
  tier: 'basic' | 'major' | 'grand';
  action: string;
  range?: string;
  save?: string;
  cooldown?: 'attempt' | 'benefit' | 'successful-save';
}

export interface Feature extends Entity {
  witchHex?: WitchHex;
  shamanSpirit?: ShamanSpiritTier;
  source: FeatureSource;
  /** Race feature ID whose replacement also removes this feature. */
  trait?: string;
  minimumAbility?: { ability: AbilityId; value: number };
  minLevel?: number;
  type?: 'Ex' | 'Su' | 'Sp';
  summary: string;
  uses?: { amount: Amount; per: 'day' | 'rounds' | 'minutes' | 'feet' | 'points'; atWillFrom?: number };
  dc?: Amount;
  values?: FeatureValue[];
  state?: {
    id: string; name: string;
    /** The state ends with the encounter. */
    encounter?: true;
    /** A style stance: no uses, limited to one active (two with Combat Style Master). */
    stance?: true;
    /** Choice ids gate effects while their parent state is active. */
    choices?: { id: string; name: string }[];
    /** Maximum active choices, defaulting to one. */
    choose?: Amount;
    /** Condition ids that prevent starting the state. */
    blockedBy?: string[];
    /** Condition added when the state ends, lasting `roundsPerRound` × rounds spent. */
    after?: { effect: string; roundsPerRound: number };
    /** A story feat's goal: persists, and is switched on the Features list rather than the stat block. */
    story?: true;
    /** How long the state lasts once on. Rounds and minutes (10 rounds each) count down; hours last until rest. */
    duration?: StateDuration;
    /** Switching on spends one use of the first listed feature that has uses left. */
    spends?: { features: string[] };
  };
  /** Text after the first dice value on attack cards. */
  combatNote?: string;
  combat?: PowerCombat;
  effects: Effect[];
}

export const deityGroups = ['archdevil', 'demon-lord', 'dwarven', 'eldest', 'elemental-lord', 'elven', 'empyreal-lord',
  'great-old-one', 'horseman', 'outer-god'] as const;
export type DeityGroup = typeof deityGroups[number];

export interface Deity extends Entity {
  description: string;
  alignment: Alignment;
  allowedAlignments: Alignment[];
  domains?: string[];
  favoredWeapon?: string;
  groups?: DeityGroup[];
}

export interface Manifest extends Entity {
  category: 'rulebook' | 'campaign-setting' | 'player-companion' | 'adventure-path';
  version: string;
  ruleset: 'pf1e';
  license: string;
  sourceUrl: string;
  book?: string;
  defaultOff?: true;
}

export interface ChoiceGroup extends Entity {
  order: number;
}

export type GrantOwner = { kind: 'race' | 'class'; id: string } | { kind: 'any-class' };

export type ChoicePool =
  | { kind: 'feats'; category: Feat['category']; baseIds?: string[] }
  | { kind: 'options' | 'languages' | 'ability-adjustments' };

export interface ChoiceGrant extends Entity {
  groupId: string;
  source: string;
  owner?: GrantOwner;
  allowance: { kind: 'fixed'; count: number } | { kind: 'intelligence' } | { kind: 'intelligence-plus'; base: number } | { kind: 'skill-ranks'; skill: string };
  pool: ChoicePool;
  required: boolean;
  trigger?: { kind: 'character-level'; levels: number[] } | { kind: 'class-level'; classId: string; levels: number[] };
  prerequisites?: Prerequisite[];
  allowRepeat?: boolean;
  ignorePrerequisites?: boolean;
  /** Race feature id; the grant belongs to that trait and disappears when the trait is replaced. */
  trait?: string;
  /** Option ids; the grant exists only while any listed option is an effective pick. */
  requiresOption?: string[];
  /** Names the requirement in messages when requiresOption is unmet. */
  requiresLabel?: string;
}


export type TraitList = 'combat' | 'faith' | 'magic' | 'social' | 'race' | 'regional' | 'religion' | 'campaign' | 'equipment';

export interface ArchetypeTouch {
  featureId: string;
  /** When omitted, the touch covers every row holding the feature. */
  levels?: number[];
}

export interface Archetype {
  classId: string;
  replaces?: ArchetypeTouch[];
  alters?: ArchetypeTouch[];
  adds?: { level: number; features: string[]; featureIds: string[] }[];
  removesGrants?: { id: string; levels?: number[] }[];
  removesBloodlineSpellAt?: number[];
  classSkills?: { add?: string[]; remove?: string[] };
  proficiencies?: { add?: string[]; remove?: string[] };
  skillRanks?: number;
  bonusFeats?: { grantId: string; feats?: string[]; teamwork?: true }[];
}

export interface ChoiceOption extends Entity {
  archetype?: Archetype;
  groupId: string;
  grantId?: string;
  repeatable?: boolean;
  traitList?: TraitList;
  source: string;
  prerequisites: Prerequisite[];
  effects: ChoiceEffect[];
  note?: string;
  /** Race feature ids this option replaces (alternate racial traits). */
  replaces?: string[];
  /** Option whose features this choice also activates. */
  featuresOf?: string;
  /** Alternate racial trait options that must be effective before this option applies. */
  requiresTrait?: { ids: string[]; label: string };
  /** Choice that this subdomain replaces in the same domain grant. */
  subdomainOf?: string;
  subdomain?: SubdomainChoice;
  companion?: string;
  /** Favored class option: its effects apply once for every `perPicks` picks. */
  favored?: { perPicks?: number; max?: number };
}

export const standardGroups = {
  levelFeat: 'level-feat',
  racialFeats: 'racial-bonus-feats',
  classFeats: 'class-bonus-feats',
  favored: 'favored-benefit',
  ability: 'racial-adjustment',
  languages: 'bonus-languages',
};


/** What the player spends to start a power. */
export type ActivationResource =
  /** Rounds per reset; the wearer pays one when the effect starts and one per later round. */
  | { kind: 'round-pool'; capacity: number; reset: 'rest' | 'never' }
  /** Activations per day, or per reported event such as a week or sundown. */
  | { kind: 'uses'; capacity: number; reset: 'rest' | 'event' | 'never'; event?: string; gain?: string }
  /**
   * A finite pool, shared by every power naming it. A staff holds at most ten and recharges on its own action. A round pool
   * may draw on it, one charge per round. `gain` names a table event that gives back one charge.
   */
  | { kind: 'charges'; capacity: number; reset: 'recharge' | 'event' | 'never'; event?: string; gain?: string };
export const activationActionKinds = ['free', 'swift', 'immediate', 'move', 'standard', 'full-round', 'minutes', 'trigger', 'at-will'] as const;
export interface ActivationAction { kind: typeof activationActionKinds[number]; text?: string }
export type ActivationPlacement = 'worn' | 'wielded' | 'held' | 'carried';
/** How long one outcome effect lasts. */
export type ActivationDuration =
  | { kind: 'rounds'; rounds: number }
  /** The player reports a roll between `count + bonus` and `count × sides + bonus`. */
  | { kind: 'dice'; count: number; sides: number; bonus?: number }
  | { kind: 'per-level'; perLevel: number; casterLevel: number; every?: number; bonus?: number }
  /** Until the start or end of the owner's next turn. */
  | { kind: 'turn-boundary'; boundary: 'start' | 'end' }
  /** Concentration with an optional cap, then an optional tail of rounds after it. */
  | { kind: 'concentration'; max?: number; tail?: number; maxPerLevel?: number; tailPerLevel?: number; casterLevel?: number }
  | { kind: 'round-pool'; resource: string }
  | { kind: 'charges-left'; resource: string }
  | { kind: 'until-dismissed' };
export type ActivationClock = 'owner-round' | 'owner-turn' | 'reported';
export type ActivationExpiry = 'deactivate' | 'lose-placement' | 'end-encounter' | 'dismiss';
export interface ActivationEffect {
  target: 'self' | 'target';
  /** A condition or buff applied while the effect is active. */
  condition?: string;
  /** What a target or a reminder is called. */
  label?: string;
  duration: ActivationDuration;
  clock: ActivationClock;
  expiry: ActivationExpiry[];
  /** Self sheet effects that apply while the effect is active. */
  sheet?: CharacterEffect[];
  /** Conditions masked while this is active. `pause` also freezes their remaining rounds. */
  suspends?: { conditions: string[]; pause?: true };
}
export interface ActivationSpend { resource: string; amount: number }
export interface ActivationOutcome {
  id: string;
  name?: string;
  /** Replaces the power's spend for this outcome; `amount: 0` spends nothing. */
  spend?: ActivationSpend;
  /** Spends one unit of the item's stack, or one use of its tracked uses. */
  consume?: true;
  rules?: string;
  effects: ActivationEffect[];
}
export interface ItemActivation {
  id: string;
  name: string;
  spell?: { id: string; level: number; casterLevel: number };
  action: ActivationAction;
  placement?: ActivationPlacement;
  /** The event that gates the power. The player records the outcome with Record trigger. */
  trigger?: string;
  spend?: ActivationSpend;
  /** Shown to the player. */
  rules: string;
  /** Blocks another use for this many rounds; counted by Advance 1 round. */
  cooldown?: { rounds: number };
  outcomes: ActivationOutcome[];
}

interface ItemBase extends Entity {
  /** Copper pieces per unit, Medium (Small costs the same). */
  price: number;
  /** Pounds per unit, Medium. */
  weight: number;
  smallWeight?: 'half' | 'quarter';
  bundle?: number;
  singleUnit?: true;
  note?: string;
  /** Trade goods sell at full value. */
  tradeGood?: true;
  /** Spent one at a time and removed at zero. */
  consumable?: true;
  /** A count of uses that is not restored unless `per` is `day`. */
  uses?: { count: number; per?: 'day' };
  /** An effect started when one unit or use is spent at the table. */
  onUse?: { condition: string; rounds?: number };
  effects?: ItemEffect[];
  heldEffects?: CharacterEffect[];
  /** A skill or maneuver chosen per copy; `chosen` in the effects is replaced by the pick. */
  pick?: { kind: 'skill' | 'maneuver'; effects: EffectTemplate[] };
  /** Has no market price: found as loot only. */
  lootOnly?: true;
  /** Hands this held gear occupies. */
  heldHands?: 1 | 2;
  activationResources?: Record<string, ActivationResource>;
  activations?: ItemActivation[];
}
export type ItemEffect = CharacterEffect;
export type AbilityEffect = ItemEffect;
type WeaponMade = 'metal' | 'wood' | 'haft';
type ArmorMade = 'metal' | 'metal-parts' | 'wood' | 'leather' | 'hide' | 'cloth' | 'bone' | 'stone';
export type DamageLetter = 'P' | 'S' | 'B';
export type CustomKind = 'melee' | 'ranged' | 'ammunition' | 'armor' | 'shield';
export interface FirearmWeapon {
  kind: 'early' | 'advanced';
  /** Top of the misfire range: 2 means 1–2. */
  misfire: number;
  burst?: 5 | 10;
  capacity: number;
  powder?: number;
  scatter?: { cone?: 15 | 30 };
  melee?: string;
  buckler?: true;
  normalAc?: true;
  alwaysBroken?: true;
}
export interface FirearmAmmo {
  kind: 'early' | 'advanced';
  cartridge?: true;
  powder?: true;
  misfire?: number;
  scatterMisfire?: number;
  scatterOnly?: true;
}
interface FixedWeaponMagic {
  enhancement: number;
  abilities?: string[];
  second?: { enhancement: number; abilities?: string[] };
}
type FormAction = 'free' | 'swift' | 'move';
export interface WeaponForm extends FixedWeaponMagic {
  id: string;
  name: string;
  weapon: string;
  action: { kind: FormAction; revert?: FormAction };
}
export type WielderAlignment = 'good' | 'evil' | 'lawful' | 'chaotic';
/** A wielder condition of a fixed item: the first match replaces the first end's enhancement and abilities. */
export interface FixedWielder {
  class?: string;
  race?: string;
  alignment?: WielderAlignment;
  enhancement: number;
  abilities?: string[];
  /** Weapons only: a thrown range increment in feet for this wielder. */
  range?: number;
}
/** The fixed magic of a specific weapon or piece of ammunition. */
export interface FixedWeapon extends FixedWeaponMagic {
  noDamage?: true;
  choices?: Record<string, string>;
  material?: string;
  /** Composite bows only. */
  strengthRating?: number;
  wielder?: FixedWielder[];
  /** Situational rules shown on the attack line. */
  notes?: string[];
}
/** The fixed magic and printed statistics of a specific armor or shield. */
export interface FixedGear {
  enhancement: number;
  abilities?: string[];
  choices?: Record<string, string>;
  material?: string;
  spikes?: true;
  /** Printed statistics that replace the computed ones; a `maxDex` of null removes the limit. */
  overrides?: { category?: 'light' | 'medium' | 'heavy'; maxDex?: number | null; checkPenalty?: number; spellFailure?: number };
  wielder?: FixedWielder[];
  notes?: string[];
}
/** A player-chosen state of worn armor or a shield, such as Invincible armor's form. */
export interface GearMode {
  id: string;
  name: string;
  action: { kind: 'free' | 'swift' | 'immediate' | 'move' | 'standard' };
  effects: CharacterEffect[];
}
export interface Weapon extends ItemBase {
  type: 'weapon';
  fixed?: FixedWeapon;
  /** Fixed properties whose powers the item replaces with its own. */
  hidesPropertyPowers?: string[];
  weaponForms?: WeaponForm[];
  proficiency: 'simple' | 'martial' | 'exotic';
  category: 'unarmed' | 'light' | 'one-handed' | 'two-handed' | 'ranged';
  damage: { small: string; medium: string } | null;
  secondDamage?: { small: string; medium: string };
  critical: { threat: 18 | 19 | 20; multiplier: 2 | 3 | 4; secondMultiplier?: 2 | 3 | 4 } | null;
  range?: number;
  damageType: string;
  special: string[];
  hands: 1 | 2;
  strength: 'full' | 'penalty' | 'composite' | 'none';
  ammo?: string;
  groups: WeaponGroup[];
  made: WeaponMade[];
  finesse?: boolean;
  firearm?: FirearmWeapon;
  /** A weapon worn on the body that attacks without a hand. */
  wornAttack?: 'head' | 'feet' | 'tail';
  /** A flat adjustment on attack rolls, such as the sea-knife's -2. */
  attackModifier?: number;
  /** Minimum Strength score for a Small and a Medium wielder; below it the wielder takes −2 on attacks. */
  strengthMinimum?: { small: number; medium: number };
  /** Two hands add 1× Strength to damage, not 1½×. */
  oneHandedStrength?: true;
  /** Notes shown on the weapon's lines. */
  lineNotes?: string[];
}
export interface ShieldBash {
  category: 'light' | 'one-handed';
  damage: { small: string; medium: string };
  damageType: string;
  spiked?: { small: string; medium: string };
  groups: WeaponGroup[];
  /** Special qualities of the bash, such as the snarlshield's disarm. */
  special?: string[];
  /** Weapon id whose proficiency the bash needs, such as `dwarven-war-shield`. */
  weapon?: string;
}
export interface Ammunition extends ItemBase {
  type: 'ammunition'; bundle: number; made: WeaponMade[]; countsAs?: string; notFree?: true; firearm?: FirearmAmmo;
  fixed?: FixedWeapon;
}
export interface Armor extends ItemBase {
  type: 'armor'; category: 'light' | 'medium' | 'heavy'; bonus: number; maxDex?: number; checkPenalty: number;
  spellFailure: number; proficiency: 'light-armor' | 'medium-armor' | 'heavy-armor'; made: ArmorMade[]; speed?: 'half';
  fixed?: FixedGear; modes?: GearMode[];
  /** Always masterwork: its price includes masterwork, which is never added again. */
  masterworkIncluded?: true;
  /** Armor spikes are part of the armor. */
  builtInSpikes?: true;
  /** Materials can't make it one category lighter. */
  keepsCategory?: true;
  /** Its note is a rule the armor card shows. */
  noteOnCard?: true;
  /** Computed by `effectiveGear` only; never in YAML. Feet taken off speed after armor and load slowing. */
  speedPenalty?: number;
  /** Computed by `effectiveGear` only: the feat this heavy armor needs before it counts as worn with proficiency. */
  needsAdept?: string;
  /** Computed by `effectiveGear` only: modification notes for the armor card. */
  notes?: string[];
}
export interface Shield extends ItemBase {
  type: 'shield'; bonus: number; maxDex?: number; checkPenalty: number; spellFailure: number;
  proficiency: 'shields' | 'tower-shields'; attackPenalty?: number; handsFree?: boolean; bash?: ShieldBash; made: ArmorMade[];
  /** Set when the shield is worn: the item's own bonus, without enhancement. */
  baseBonus?: number;
  /** Set when the shield is worn: the kind that Shield Specialization names. */
  shieldType?: 'buckler' | 'light' | 'heavy' | 'tower';
  fixed?: FixedGear; modes?: GearMode[];
}
export interface Gear extends ItemBase {
  type: 'gear';
  section: 'adventuring' | 'substance' | 'tool' | 'clothing' | 'component' | 'food' | 'entertainment' | 'trade' | 'wondrous'
    | 'animal' | 'tack' | 'transport' | 'poison';
  holdable?: true;
  weaponForms?: WeaponForm[];
  priceRange?: PriceRange;
  wornOnly?: true;
  /** A book read at the table: its inherent bonus is saved on the character. */
  inherent?: { ability: AbilityId; value: number };
  kit?: KitContent[];
  spellbook?: {
    kind: 'spellbook' | 'formula-book' | 'meditation-book';
    spells: { id: string; level: number }[];
    missing?: string;
    ritual?: { name: string; summary: string };
  };
  /** A container; `volume` is guide text, `pounds` an enforced capacity. A `carrier` is a pack animal or land vehicle. */
  container?: { volume?: string; pounds?: number; extradimensional?: true; carrier?: true };
  /** A bought animal; mounts and pack animals carry their size, Strength and speed. */
  animal?: AnimalStats;
  /** Where this gear is worn. */
  wear?: Slot | 'other';
  /** Craft (alchemy) check DC for items a character can make. */
  craft?: { skill: 'craft-alchemy'; dc: number };
  /** A poison's affliction statistics; only with `section: 'poison'`. */
  poison?: PoisonStats;
  /** Antivenom: made for one poison and priced at half of it. */
  antivenom?: true;
}
/** One part of a kit. `kind` picks an arcane or divine scroll, `uses` a wand's charges, `custom` a customized weapon or armor. */
export interface KitContent {
  item: string;
  quantity?: number;
  spell?: string;
  kind?: 'arcane' | 'divine';
  uses?: number;
  custom?: { masterwork?: true; material?: string };
}
export type PoisonType = 'contact' | 'ingested' | 'inhaled' | 'injury';
export type AfflictionUnit = 'round' | 'minute' | 'hour' | 'day';
export interface AfflictionInterval { count: number; unit: AfflictionUnit }
export interface PoisonDamage {
  /** An ability id or `hp`. */
  target: AbilityId | 'hp';
  /** A whole number or dice text such as `1d2`. */
  amount: number | string;
  drain?: true;
  /** `initial` applies on the first failed save only, `secondary` on every later one; absent on every failed save. */
  when?: 'initial' | 'secondary';
}
export interface PoisonStats {
  type: PoisonType;
  dc: number;
  onset?: string;
  /** The save interval; absent means a single save. */
  every?: AfflictionInterval;
  /** Ongoing saves: a number or dice text; absent means until cured. */
  saves?: number | string;
  /** Consecutive saves to cure; absent means none. */
  cure?: number;
  effect: string;
  damage?: PoisonDamage[];
}
export type AnimalSize = 'fine' | 'diminutive' | 'tiny' | 'small' | 'medium' | 'large' | 'huge';
export interface AnimalStats {
  size?: AnimalSize;
  quadruped?: true;
  strength?: number;
  speed?: { land: number; climb?: number; swim?: number; fly?: number; flyManeuver?: 'clumsy' | 'poor' | 'average' | 'good' | 'perfect' };
  /** Rider sizes it can carry. */
  riders?: ('small' | 'medium')[];
  combatTrained?: true;
  exoticSaddle?: true;
}
export interface PriceRange { min: number; max?: number }
export interface Service extends Entity {
  price: number;
  priceRange?: PriceRange;
  per?: 'hour' | 'day' | 'night' | 'mile';
  spellcasting?: true;
  note?: string;
}
export type Slot = 'belt' | 'body' | 'chest' | 'eyes' | 'feet' | 'hands' | 'head' | 'headband' | 'neck' | 'ring' | 'shoulders' | 'wrists';
export interface Wondrous extends Omit<ItemBase, 'effects'> {
  type: 'wondrous';
  slot: Slot;
  effects: ItemEffect[];
  /** Belts of physical might and headbands of mental prowess: the owner picks `count` of `from`. */
  abilityChoice?: { count: 1 | 2; from: AbilityId[]; value: number };
}
/** A potion, scroll or wand: the owner picks the spell, and code computes the price. */
export interface SpellItem extends ItemBase { type: 'spell-item'; form: 'potion' | 'scroll' | 'wand' }
export type Item = Weapon | Ammunition | Armor | Shield | Gear | Wondrous | SpellItem;

/** A condition or buff that a player toggles at the table. */
export interface Condition extends Entity {
  category: 'condition' | 'buff';
  /** Can be started through item use, and appears in the picker while active. */
  itemOnly?: true;
  summary: string;
  effects: CharacterEffect[];
  /** Condition ids removed when this one is activated. */
  replaces?: string[];
  /** Takes `amounts[id]` damage at the start of each turn. */
  perTurn?: 'damage';
  /** Spell id whose casting activates this condition. */
  spell?: string;
  /** Rounds when activated by a cast: `perLevel` × caster level, or a fixed number. */
  duration?: { perLevel?: number; rounds?: number };
}

export type MaterialId = string;
export interface MaterialFit {
  kinds: CustomKind[];
  made?: (WeaponMade | ArmorMade)[];
  categories?: (Weapon['category'] | Armor['category'])[];
  damage?: DamageLetter[];
  damageOnly?: DamageLetter[];
  groups?: WeaponGroup[];
  notGroups?: WeaponGroup[];
  items?: string[];
}
export interface MaterialPrice {
  ammunition?: number;
  weapon?: number;
  light?: number;
  medium?: number;
  heavy?: number;
  shield?: number;
  perPound?: number;
  times?: number;
  masterworkTimes?: number;
  enhanced?: { weapon: number; ammunition: number };
  byHands?: { light: number; one: number; two: number };
}
export interface MaterialDamage { value: number; label: string; note: string; damageTypes?: DamageLetter[] }
interface MaterialGear {
  /** The material's armor check penalty change already includes the masterwork point, as mithral's does. */
  masterworkIncluded?: true; checkPenalty?: number; spellFailure?: number; effects?: ItemEffect[] }
export interface Material extends Entity {
  id: MaterialId;
  label?: string;
  /** Whether the material requires masterwork, and whether its cost includes it. */
  masterwork: 'included' | 'added' | 'none';
  fits: MaterialFit[];
  fitsText: string;
  price?: MaterialPrice;
  weight?: number;
  armor?: MaterialGear & {
    maxDex?: number; spellFailureMin?: number; lighter?: true; dr?: string;
    checkPenaltyItems?: Record<string, number>;
  };
  shield?: MaterialGear;
  weapon?: { tag?: string; note?: string; damage?: MaterialDamage };
  penalty?: { bonus?: number; checkPenalty?: number; damage?: MaterialDamage };
  fragile?: true;
  strengthened?: { price: MaterialPrice; fits?: MaterialFit[] };
  note: string;
}

export interface ItemAbility extends Entity {
  appliesTo: CustomKind[];
  price: { bonus: number } | { gp: number };
  requires?: {
    damageTypes?: DamageLetter[]; thrown?: boolean; noRange?: boolean; notTower?: boolean; shieldsOnly?: ('light' | 'heavy')[];
    rangedThrown?: true; nonlethal?: true; notLight?: true; finesse?: true; projectile?: true; notBuckler?: true;
    firearm?: true; cartridge?: true; notFirearm?: true;
    items?: string[]; groups?: WeaponGroup[]; armorCategories?: Armor['category'][]; made?: ArmorMade[];
  };
  choice?: 'creature-type' | 'energy' | 'element';
  excludes?: string[];
  activationResources?: Record<string, ActivationResource>;
  activations?: ItemActivation[];
  note: string;
  effects?: AbilityEffect[];
  weapon?: { damage?: string; critical?: string; keen?: true; speed?: true; throwing?: true; tag?: string; adaptive?: true; misfire?: number;
    sizeUp?: true; bashEnhancement?: number; enhancementWhen?: { state: string; value: number }; transfer?: true };
}

export type ModificationKind = 'melee' | 'ranged' | 'ammunition' | 'armor';
/** A weapon or armor modification (Adventurer's Armory 2): one per item, priced in cp for a mundane item. */
export interface ItemModification extends Entity {
  appliesTo: ModificationKind[];
  price: number;
  /** Pounds added. */
  weight: number;
  requires?: { damageTypes?: DamageLetter[]; notProjectile?: true; bludgeoningMelee?: true };
  /** Weapon ids that keep their category and pay the price twice. */
  noShift?: string[];
  choice?: 'quality' | 'group';
  weapon?: { note?: string; critical?: 'multiplier'; razor?: true; dualBalanced?: true };
  armor?: { bonus?: number; maxDex?: number; checkPenalty?: number; spikes?: true; note?: string };
  /** Removed by Armor Adept for this modification. */
  drawback?: { bonus?: number; checkPenalty?: number; heavier?: true; speed?: number; effects?: CharacterEffect[]; note?: string };
  note: string;
}

export type CompanionSize = 'diminutive' | 'tiny' | 'small' | 'medium' | 'large';
export interface CompanionAttack {
  name: string; count: number; damage?: string; secondary?: true; ranged?: true; touch?: true; or?: true; note?: string;
}
export interface CompanionSpeed {
  land: number; climb?: number; swim?: number; burrow?: number; fly?: number; flyManeuver?: 'clumsy' | 'poor' | 'average' | 'good' | 'perfect';
}
export interface CompanionScores { str: number; dex: number; con: number; int: number; wis: number; cha: number }
/** An animal companion, mount or familiar stat block. The engine derives the rest from the owner's level. */
export interface Companion extends Entity {
  /** Vermin and plant records have no options until a rule unlocks them. */
  type: 'animal' | 'familiar' | 'vermin' | 'plant';
  /** Class choice options that select this companion. */
  optionIds: string[];
  size: CompanionSize;
  speed: CompanionSpeed;
  naturalArmor: number;
  abilities: CompanionScores;
  attacks: CompanionAttack[];
  special: string[];
  skills?: Record<string, number>;
  racial?: Record<string, number>;
  advancement?: {
    /** Replaces only the listed movement modes. */
    level: 4 | 7; size?: CompanionSize; speed?: Partial<CompanionSpeed>; naturalArmor?: number; abilities: Partial<CompanionScores>;
    attacks?: CompanionAttack[]; special?: string[]; replaces?: string[];
  };
}

/** An effect with `chosen` placeholders, parsed after the player's pick fills it in. */
export type EffectTemplate = { kind: string } & Record<string, unknown>;
export type RulePool =
  | { kind: 'options'; options: { id: string; name: string; note?: string; nightSenses?: true; effects: EffectTemplate[] }[] }
  | { kind: 'energy' }
  | { kind: 'spell'; castable?: true; focused?: true }
  | { kind: 'casting-class' }
  | { kind: 'skill'; groups?: ('craft' | 'perform' | 'profession' | 'knowledge')[]; ability?: AbilityId; ids?: string[]; minRanks?: number }
  | { kind: 'maneuver' }
  | { kind: 'shield' }
  | { kind: 'weapon'; ids: string[]; nameIncludes?: string }
  | { kind: 'grant'; grant: string; owned?: true; except?: string[] }
  | { kind: 'power'; classId: string };
/** A choice that a feat, trait, class feature or favored class option asks for, saved in `CharacterChoices.ruleChoices`. */
export interface RuleChoice {
  id: string;
  name: string;
  source: { kind: 'feat' | 'feature' | 'favored'; id: string };
  /** Picks per copy of the source. Default 1. */
  count?: number;
  /** Favored sources only: one slot for every this many steps. */
  slotPer?: number;
  pool: RulePool;
  /** Only values picked for this other rule choice. */
  pickedFor?: string;
  limit?: 'hit-dice';
  /** The value when the character also owns the picked option. */
  heldValue?: number;
  scale?: 'half-favored-enemy';
  /** Empty for the `options` pool, whose options have their own. */
  effects: EffectTemplate[];
}

export interface Catalog {
  manifest: Manifest;
  manifests: Manifest[];
  sourceById: Record<string, string>;
  sourceByKind: Record<string, Record<string, string>>;
  /** Same keys as `sourceByKind`, plus `choice-grants` and `spell-grants:*`. Values are manifest ids. */
  sourceIdByKind: Record<string, Record<string, string>>;
  /** kind → entry id → ids of the other sources that reprint it, in file order. `{}` when nothing is reprinted. */
  reprintedIn: Record<string, Record<string, string[]>>;
  choiceGroups: ChoiceGroup[];
  ruleChoices: RuleChoice[];
  choiceGrants: ChoiceGrant[];
  choiceOptions: ChoiceOption[];
  races: Race[];
  features: Feature[];
  classes: CharacterClass[];
  skills: Skill[];
  feats: Feat[];
  deities: Deity[];
  spells: Spell[];
  spellGrants: { domains: SpellGrantMap; bloodlines: SpellGrantMap; oracle: Record<string, OracleSpellGrant[]>; witch: Record<string, WitchSpellGrant[]>; shaman: Record<string, ShamanSpiritSpell[]> };
  subdomains: Subdomain[];
  deitySubdomains: Record<string, Record<string, string[]>>;
  languages: Language[];
  items: Item[];
  services: Service[];
  materials: Material[];
  itemAbilities: ItemAbility[];
  modifications: ItemModification[];
  conditions: Condition[];
  combatOptions: CombatOption[];
  companions: Companion[];
  lastingSpells: LastingSpell[];
}

/** Whether a `feature-modifier` effect targets this feature, by id or by its class `featureId`. */
export function modifiesFeature(effect: Extract<Effect, { kind: 'feature-modifier' }>, feature: Pick<Feature, 'id' | 'source'>) {
  if (effect.features?.includes(feature.id)) return true;
  return feature.source.kind === 'class' && 'featureId' in feature.source && !!effect.classFeatures?.includes(feature.source.featureId);
}
