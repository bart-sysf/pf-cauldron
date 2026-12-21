import { z } from 'zod';
import { alignmentNames, creatureTypes, deityGroups, maneuverNames, spellSubschools, type ManeuverId } from './types';

const id = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const ability = z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const category = z.enum(['general', 'combat']);
const integer = z.number().int().min(-100).max(100);
const entity = { id, name: z.string().trim().min(1) };
const descriptions = { features: z.array(z.string().min(1)), situational: z.array(z.string().min(1)).optional() };
const bonusType = z.enum([
  'untyped', 'dodge', 'morale', 'enhancement', 'deflection', 'natural', 'racial', 'insight', 'luck', 'sacred',
  'profane', 'competence', 'resistance', 'inherent', 'circumstance', 'size', 'armor', 'shield', 'natural-enhancement', 'alchemical', 'trait',
]);
const scaleNumber = z.number().int().min(-1000).max(1000);
const scale = z.strictObject({
  base: scaleNumber.optional(),
  level: z.strictObject({
    multiplier: scaleNumber.optional(),
    divisor: z.number().int().min(1).max(100).optional(),
    offset: scaleNumber.optional(),
  }).optional(),
  table: z.array(z.tuple([z.number().int().min(0).max(20), scaleNumber])).min(1).optional(),
  ability: ability.optional(),
  abilityPositive: z.boolean().optional(),
  min: scaleNumber.optional(),
  max: scaleNumber.optional(),
  levelBasis: z.enum(['owner', 'since-pick', 'character', 'bab', 'caster-level']).optional(),
  otherLevels: z.strictObject({ divisor: z.number().int().min(1).max(100) }).optional(),
  /** The level term and `otherLevels` count this class instead of the owner's level (0 without it). */
  classLevel: id.optional(),
  /** The enhancement bonus of the item property that owns the effect, times `multiplier`. */
  enhancement: z.strictObject({ multiplier: z.number().int().min(1).max(4).optional() }).optional(),
}).refine((value) => !value.enhancement || !(value.level || value.table || value.ability || value.otherLevels || value.classLevel),
  { path: ['enhancement'], error: 'enhancement can not combine with level, table, ability, otherLevels or classLevel.' });
const amount = z.union([scaleNumber, scale]);
const effectLevel = z.number().int().min(1).max(20);
const weaponGroup = z.enum([
  'axes', 'heavy-blades', 'light-blades', 'bows', 'close', 'crossbows', 'double', 'flails', 'hammers', 'monk', 'natural',
  'pole-arms', 'spears', 'thrown', 'firearms',
]);
const gate = z.union([id, z.array(id).min(2)]);
const qualifiers = {
  /** Skips the effect while any of these states is on. */
  unless: gate.optional(),
  bonusType: bonusType.optional(), vs: z.string().trim().min(1).optional(), when: gate.optional(),
  minLevel: effectLevel.optional(), maxLevel: effectLevel.optional(),
};

const extraFeat = z.strictObject({
  kind: z.literal('extra-feat'),
  id,
  category,
  count: z.number().int().min(1).max(10),
});
const skillRanks = z.strictObject({
  kind: z.literal('skill-ranks'),
  value: z.number().int().min(1).max(100),
  perLevel: z.boolean().optional(),
});
const skillModifier = z.strictObject({
  kind: z.literal('skill-modifier'), skill: id, value: amount, atTenRanks: integer.optional(), ...qualifiers,
});
const armorAdjustment = z.strictObject({
  kind: z.literal('armor-adjustment'),
  maxDex: amount.optional(),
  /** How much the armor check penalty shrinks. */
  checkPenalty: z.union([z.number().int().min(1).max(20), scale]).optional(),
  ignorePenalty: z.enum(['armor', 'all']).optional(),
  normalSpeed: z.literal(true).optional(),
  categories: z.array(z.enum(['light', 'medium', 'heavy'])).min(1).optional(),
  /** Counts only while the character has this feature. */
  feature: id.optional(),
  /** The reduction never lifts the armor check penalty above this value (only with `checkPenalty`). */
  floor: z.number().int().min(-20).max(0).optional(),
  skill: id.optional(),
  ability: z.enum(['str', 'dex']).optional(),
  minLevel: effectLevel.optional(),
}).refine((e) => e.maxDex !== undefined || e.checkPenalty !== undefined || e.ignorePenalty || e.normalSpeed,
  'An armor adjustment needs maxDex, checkPenalty, ignorePenalty or normalSpeed.')
  .refine((e) => !(e.skill || e.ability) || ((e.checkPenalty !== undefined || e.ignorePenalty !== undefined)
    && e.maxDex === undefined && !e.normalSpeed),
  { path: ['skill'], error: 'skill and ability apply to checkPenalty and ignorePenalty only.' })
  .refine((e) => e.floor === undefined || e.checkPenalty !== undefined, { path: ['floor'], error: 'floor applies to checkPenalty only.' });
const shieldBonus = z.strictObject({ kind: z.literal('shield-bonus'), value: amount, minLevel: effectLevel.optional() });
const shieldCmd = z.strictObject({ kind: z.literal('shield-cmd'), when: id });
const spellPerfection = z.strictObject({ kind: z.literal('spell-perfection'), spells: z.array(id).min(1) });
const spellModifier = z.strictObject({
  kind: z.literal('spell-modifier'),
  stat: z.enum(['dc', 'caster-level', 'concentration', 'spell-resistance']),
  value: amount,
  bonusType: bonusType.optional(),
  schools: z.array(id).min(1).optional(),
  subschools: z.array(z.enum(spellSubschools)).min(1).optional(),
  descriptors: z.array(id).min(1).optional(),
  spells: z.array(id).min(1).optional(),
  classId: id.optional(),
  arcane: z.literal(true).optional(),
  defensive: z.literal(true).optional(),
  vs: z.string().trim().min(1).optional(),
  when: id.optional(),
  minLevel: effectLevel.optional(),
}).refine((e) => !(e.schools || e.subschools || e.descriptors || e.spells) || e.stat === 'dc' || e.stat === 'caster-level',
  { path: ['stat'], error: 'schools, subschools, descriptors and spells apply to dc and caster-level only.' })
  .refine((e) => !(e.schools || e.subschools || e.descriptors || e.spells) || e.vs === undefined,
    { path: ['vs'], error: 'A modifier with vs takes no schools, subschools, descriptors or spells.' })
  .refine((e) => !e.defensive || e.stat === 'concentration', { path: ['defensive'], error: 'defensive applies to concentration only.' });
const skillFocus = z.strictObject({ kind: z.literal('skill-focus'), skill: id });
const proficiency = z.strictObject({ kind: z.literal('proficiency'), id });
const grantFeat = z.strictObject({
  kind: z.literal('grant-feat'), id,
  minimumAbility: z.strictObject({ ability, value: z.number().int().min(3).max(30) }).optional(),
});
/** Counts as a feat for prerequisites only; grants no feat and none of its effects. */
const featEquivalent = z.strictObject({ kind: z.literal('feat-equivalent'), id });
const abilityAdjustment = z.strictObject({
  kind: z.literal('ability-adjustment'),
  ability: z.union([ability, z.literal('chosen')]),
  value: integer,
});
const maneuverId = z.enum(Object.keys(maneuverNames) as [ManeuverId, ...ManeuverId[]]);
const maneuverList = z.array(maneuverId).min(1).refine((list) => new Set(list).size === list.length, 'maneuvers must be unique.');
const statModifier = z.strictObject({
  kind: z.literal('stat-modifier'),
  stat: z.enum(['hp', 'initiative', 'ac', 'fort', 'ref', 'will', 'saves', 'attack', 'melee', 'ranged', 'damage', 'melee-damage', 'cmb', 'cmd', 'speed']),
  value: amount,
  weapon: id.optional(),
  weaponGroup: weaponGroup.optional(),
  maneuvers: maneuverList.optional(),
  ...qualifiers,
}).refine((e) => e.maneuvers === undefined || e.stat === 'cmb' || e.stat === 'cmd',
  { path: ['maneuvers'], error: 'maneuvers apply to cmb and cmd only.' })
  .refine((e) => e.maneuvers === undefined || (e.weapon === undefined && e.weaponGroup === undefined),
    { path: ['maneuvers'], error: 'maneuvers take no weapon or weaponGroup.' });
/** The character does not provoke an attack of opportunity when performing these maneuvers. */
const maneuverSafe = z.strictObject({ kind: z.literal('maneuver-safe'), maneuvers: maneuverList });
const abilityBonus = z.strictObject({
  kind: z.literal('ability-bonus'), ability, value: amount, bonusType,
  when: id.optional(), minLevel: effectLevel.optional(), maxLevel: effectLevel.optional(),
});
const classSkill = z.strictObject({
  kind: z.literal('class-skill'), skill: id, minLevel: effectLevel.optional(),
  ifClassSkill: z.strictObject({ value: z.number().int().min(1).max(10), bonusType }).optional(),
});
/** Replaces the race's base speed (alternate racial traits such as Fleet of Foot). */
const baseSpeed = z.strictObject({
  kind: z.literal('base-speed'), value: z.number().int().min(5).max(120).multipleOf(5),
});
/** Changes the race's automatic languages, Intelligence bonus languages or Linguistics allowance. */
const languageRules = z.strictObject({
  kind: z.literal('language-rules'),
  automatic: z.array(id).optional(),
  intelligenceBonus: z.literal(false).optional(),
  linguisticsPerRank: z.union([z.literal(0.5), z.literal(2)]).optional(),
}).refine((e) => e.automatic !== undefined || e.intelligenceBonus !== undefined || e.linguisticsPerRank !== undefined,
  'language-rules needs at least one field.');
const untrainedSkill = z.strictObject({ kind: z.literal('untrained-skill'), skill: id, minLevel: effectLevel.optional() });
const skillUnavailable = z.strictObject({
  kind: z.literal('skill-unavailable'), abilities: z.array(ability), except: z.array(id), when: id,
});
const skillSubstitute = z.strictObject({ kind: z.literal('skill-substitute'), from: id, skills: z.array(id).min(1) });
const defense = z.strictObject({
  kind: z.literal('defense'),
  defense: z.enum(['dr', 'resist', 'immunity', 'sr', 'sense', 'movement']),
  label: z.string().trim().min(1),
  value: amount.optional(),
  stacks: z.boolean().optional(),
  when: id.optional(), minLevel: effectLevel.optional(), maxLevel: effectLevel.optional(),
});
const ruleFeature = z.strictObject({ kind: z.literal('rule-feature'), id });
const languageEffect = z.strictObject({ kind: z.literal('language'), id });
const cmbClassLevel = z.strictObject({ kind: z.literal('cmb-class-level'), classId: id });
const flag = z.strictObject({ kind: z.literal('flag'), flag: z.enum(['uncanny-dodge', 'weapon-finesse', 'steady-speed', 'mighty-charge', 'supreme-charge', 'double-slice', 'two-handed-thrower', 'shield-master', 'ignore-age-penalties']) });
/** Changes how a combat option works while its feat or feature is owned (Greater Power Attack, Furious Focus, Devastating Strike). */
const optionModifier = z.strictObject({
  kind: z.literal('option-modifier'),
  option: id,
  /** Replaces the option's two-handed damage multiplier. */
  twoHanded: z.number().min(0.5).max(3).optional(),
  /** The first attack of a two-handed weapon line ignores the option's attack penalty. */
  firstAttack: z.literal('two-handed').optional(),
  /** Vital Strike: damage per extra set of dice, and its cap. */
  dieBonus: z.strictObject({ value: z.number().int(), max: z.number().int() }).optional(),
  /** Vital Strike: show the die bonus as a bonus to confirm critical hits too. */
  confirm: z.literal(true).optional(),
  note: z.string().trim().min(1).optional(),
}).refine((e) => e.twoHanded !== undefined || e.firstAttack !== undefined || e.dieBonus !== undefined || e.confirm !== undefined || e.note !== undefined,
  { path: ['option'], error: 'An option modifier needs a change.' });
const combatFlagId = z.enum(['flat-footed', 'denied-dex', 'half-speed', 'no-run', 'no-move', 'prone', 'no-two-hands', 'no-actions', 'extra-attack']);
const combatFlag = z.strictObject({ kind: z.literal('combat-flag'), flag: combatFlagId, when: id.optional() });
const weaponCritical = z.strictObject({ kind: z.literal('weapon-critical'), weapon: id });
const minimumAbility = z.strictObject({
  kind: z.literal('minimum-ability'),
  ability,
  value: z.number().int().min(3).max(30),
});

const featureModifier = z.strictObject({
  kind: z.literal('feature-modifier'),
  features: z.array(id).min(1).optional(),
  /** Class `featureId`s: modifies every class feature with that progression id, from any source (rogue and ninja sneak attack). */
  classFeatures: z.array(id).min(1).optional(),
  uses: amount.optional(),
  dc: amount.optional(),
  value: z.string().trim().min(1).optional(),
  amount: amount.optional(),
  note: z.string().trim().min(1).optional(),
  minLevel: effectLevel.optional(),
}).refine((e) => e.uses || e.dc || e.note || (e.value && e.amount), 'A feature modifier needs uses, dc, value+amount or note.')
  .refine((e) => e.features || e.classFeatures, 'A feature modifier needs features or classFeatures.');
const extraChoice = z.strictObject({
  kind: z.literal('extra-choice'),
  grant: id,
  count: z.number().int().min(1).max(10),
});
const startingWealth = z.strictObject({
  kind: z.literal('starting-wealth'),
  gp: z.number().int().min(0).max(100_000),
  fixed: z.literal(true).optional(),
}).refine((effect) => effect.gp > 0 || effect.fixed, { path: ['gp'], message: 'only fixed starting wealth can be 0' });
const naturalDice = z.string().regex(/^\d+d\d+$/);
/** A racial natural attack, such as the tengu's bite. */
const naturalAttack = z.strictObject({
  kind: z.literal('natural-attack'), id, name: z.string().trim().min(1),
  damage: z.strictObject({ small: naturalDice, medium: naturalDice }), damageType: z.string().trim().min(1),
  count: z.number().int().min(2).max(4).optional(),
  unless: id.optional(),
});
/** Raises one class's casting score while any `requires` option or feature is held (ARG elemental affinities). */
const castingScore = z.strictObject({
  kind: z.literal('casting-score'), classId: id, value: z.number().int().min(1).max(10), requires: z.array(id).min(1),
});
/** Raises the level of the listed domain options' powers and the caster level of their domain-slot spells. */
const domainCasterLevel = z.strictObject({
  kind: z.literal('domain-caster-level'), options: z.array(id).min(1), value: z.number().int().min(1).max(10),
});
const spellLevel = z.number().int().min(0).max(9);
/** Adds spells to one class's list at the given levels (Fey Spell Lore). */
const spellList = z.strictObject({
  kind: z.literal('spell-list'), classId: id, spells: z.record(id, spellLevel),
}).refine((effect) => Object.keys(effect.spells).length > 0, { path: ['spells'], message: 'spells must not be empty' });
/** One chosen spell per listed level joins one class's list (Fey Spell Versatility). */
const spellListChoice = z.strictObject({
  kind: z.literal('spell-list-choice'), classId: id, levels: z.array(spellLevel).min(1),
  fromClasses: z.array(id).min(1), schools: z.array(id).min(1).optional(), descriptors: z.array(id).min(1).optional(),
}).refine((effect) => effect.schools || effect.descriptors, { path: ['schools'], message: 'needs schools or descriptors' })
  .refine((effect) => new Set(effect.levels).size === effect.levels.length, { path: ['levels'], message: 'levels must be unique' });
const substituteTarget = z.enum(['skill', 'fort', 'ref', 'will', 'ac', 'cmb', 'cmd', 'initiative', 'attack', 'damage']);
const abilitySubstitute = z.strictObject({
  kind: z.literal('ability-substitute'),
  ability,
  from: z.array(ability).min(1),
  target: substituteTarget,
  skill: id.optional(),
  mode: z.literal('best').optional(),
  weapon: id.optional(),
  attack: z.enum(['melee', 'thrown', 'ranged']).optional(),
  oneHanded: z.literal(true).optional(),
}).refine((effect) => (effect.target === 'skill') === (effect.skill !== undefined),
  { path: ['skill'], error: 'A skill substitute needs skill, and only skill targets take it.' })
  .refine((effect) => !effect.from.includes(effect.ability), { path: ['from'], error: 'from must not contain ability.' })
  .refine((effect) => effect.target === 'attack' || effect.target === 'damage' || (!effect.weapon && !effect.attack && !effect.oneHanded),
    { path: ['target'], error: 'weapon, attack and oneHanded apply to attack and damage targets only.' });

const abilityCheck = z.strictObject({
  kind: z.literal('ability-check'), ability, value: amount,
  bonusType: bonusType.optional(), vs: z.string().trim().min(1).optional(),
});

const doubleSlots = z.strictObject({ kind: z.literal('double-slots'), level: z.number().int().min(1).max(9) });
const strikeEnhancement = z.strictObject({
  kind: z.literal('strike-enhancement'), value: z.number().int().min(1).max(5), perRound: z.literal(true).optional(),
});

export const characterEffect = z.discriminatedUnion('kind', [
  skillRanks, skillModifier, skillFocus, grantFeat, featEquivalent, proficiency, statModifier, abilityBonus, classSkill, untrainedSkill,
  skillUnavailable, skillSubstitute, defense, ruleFeature, languageEffect, cmbClassLevel, flag, combatFlag, weaponCritical,
  extraFeat, featureModifier, extraChoice, startingWealth, naturalAttack, castingScore, domainCasterLevel, abilitySubstitute,
  spellList, spellListChoice, armorAdjustment, shieldBonus, shieldCmd, spellPerfection, spellModifier, maneuverSafe, optionModifier,
  abilityCheck, strikeEnhancement, doubleSlots, baseSpeed, languageRules,
]);

const raceOwner = z.strictObject({ kind: z.literal('race'), id });
const classOwner = z.strictObject({ kind: z.literal('class'), id });
const anyClass = z.strictObject({ kind: z.literal('any-class') });
const owner = z.discriminatedUnion('kind', [raceOwner, classOwner, anyClass]);
const level = z.number().int().min(1).max(20);
const progressionValue = z.number().int().min(0).max(20);
const basePrerequisites = [
  minimumAbility, raceOwner, classOwner, anyClass,
  ...(['minimum-bab', 'minimum-character-level', 'minimum-caster-level'] as const)
    .map((kind) => z.strictObject({ kind: z.literal(kind), value: level })),
  z.strictObject({ kind: z.literal('minimum-class-level'), id, value: level }),
  z.strictObject({ kind: z.literal('skill-ranks'), id, value: level }),
  ...(['feat', 'class-feature', 'proficiency'] as const)
    .map((kind) => z.strictObject({ kind: z.literal(kind), id })),
  z.strictObject({ kind: z.literal('without-class-feature'), ids: z.array(id).min(1) }),
  z.strictObject({ kind: z.literal('without-choice'), ids: z.array(id).min(1) }),
  z.strictObject({ kind: z.literal('races'), ids: z.array(id).min(2) }),
  z.strictObject({ kind: z.literal('racial-trait'), ids: z.array(id).min(1) }),
  z.strictObject({ kind: z.literal('deity-alignment') }),
  z.strictObject({ kind: z.literal('deity-domain'), id, subdomain: id.optional() }),
  z.strictObject({ kind: z.literal('deity'), id }),
  z.strictObject({ kind: z.literal('deity-group'), groups: z.array(z.enum(deityGroups)).min(1), label: z.string().trim().min(1) }),
  z.strictObject({ kind: z.literal('alignment-domain'), component: z.enum(['Lawful', 'Chaotic', 'Good', 'Evil']) }),
  z.strictObject({
    kind: z.literal('castable-spell-level'), value: z.number().int().min(1).max(9),
    prepared: z.literal(true).optional(), arcane: z.literal(true).optional(),
  }),
  z.strictObject({ kind: z.literal('sneak-attack-dice'), value: z.number().int().min(1).max(20) }),
  z.strictObject({ kind: z.literal('castable-spell'), ids: z.array(id).min(1), label: z.string().trim().min(1) }),
  z.strictObject({ kind: z.literal('special'), note: z.string().trim().min(1) }),
  z.strictObject({
    kind: z.literal('feat-count'), ids: z.array(id).min(2), count: z.number().int().min(1).max(10),
    label: z.string().trim().min(1),
  }),
] as const;
const basePrerequisite = z.discriminatedUnion('kind', basePrerequisites);
const prerequisite = z.discriminatedUnion('kind', [
  ...basePrerequisites,
  z.strictObject({
    kind: z.literal('any-of'), rules: z.array(basePrerequisite).min(2), label: z.string().trim().min(1).optional(),
  }),
]);
const triggerLevels = z.array(level).min(1)
  .refine((values) => new Set(values).size === values.length, 'Trigger levels must be unique.');
const trigger = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('character-level'), levels: triggerLevels }),
  z.strictObject({ kind: z.literal('class-level'), classId: id, levels: triggerLevels }),
]);

const choiceGroup = z.strictObject({ ...entity, order: z.number().int().min(0).max(10_000) });
const choiceGrant = z.strictObject({
  ...entity,
  groupId: id,
  owner: owner.optional(),
  allowance: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('fixed'), count: z.number().int().min(1).max(10) }),
    z.strictObject({ kind: z.literal('intelligence') }),
    z.strictObject({ kind: z.literal('intelligence-plus'), base: z.number().int().min(1).max(10) }),
    z.strictObject({ kind: z.literal('skill-ranks'), skill: id }),
  ]),
  pool: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('feats'), category, baseIds: z.array(id).min(1).optional() }),
    z.strictObject({ kind: z.literal('options') }),
    z.strictObject({ kind: z.literal('languages') }),
    z.strictObject({ kind: z.literal('ability-adjustments') }),
  ]),
  required: z.boolean(),
  trigger: trigger.optional(),
  prerequisites: z.array(prerequisite).optional(),
  allowRepeat: z.boolean().optional(),
  ignorePrerequisites: z.boolean().optional(),
  /** Race feature id; the grant belongs to that trait and disappears when the trait is replaced. */
  trait: id.optional(),
  /** Option id or ids; the grant exists only while any listed option is an effective pick. */
  requiresOption: z.union([id, z.array(id).min(1)]).optional(),
  /** Names the requirement in messages when requiresOption is unmet. */
  requiresLabel: z.string().trim().min(1).optional(),
});
const archetypeTouch = z.strictObject({
  featureId: id,
  levels: z.array(level).min(1).optional(),
});
const archetypeRow = z.strictObject({
  level,
  features: z.array(z.string().trim().min(1)).min(1),
  featureIds: z.array(id).min(1),
}).refine((row) => row.features.length === row.featureIds.length, 'features and featureIds must align.');
const listChange = z.strictObject({
  add: z.array(id).min(1).optional(),
  remove: z.array(id).min(1).optional(),
});
const archetype = z.strictObject({
  classId: id,
  replaces: z.array(archetypeTouch).min(1).optional(),
  alters: z.array(archetypeTouch).min(1).optional(),
  adds: z.array(archetypeRow).min(1).optional(),
  removesBloodlineSpellAt: z.array(level).min(1).optional(),
  removesGrants: z.array(z.strictObject({ id, levels: z.array(level).min(1).optional() })).min(1).optional(),
  classSkills: listChange.optional(),
  proficiencies: listChange.optional(),
  skillRanks: z.number().int().min(1).max(20).optional(),
  bonusFeats: z.array(z.strictObject({
    grantId: id, feats: z.array(id).min(1).optional(), teamwork: z.literal(true).optional(),
  })).min(1).optional(),
}).refine((value) => value.replaces || value.alters, 'An archetype must replace or alter at least one class feature.');

const choiceOption = z.strictObject({
  ...entity,
  archetype: archetype.optional(),
  groupId: id,
  grantId: id.optional(),
  repeatable: z.boolean().optional(),
  traitList: z.enum(['combat', 'faith', 'magic', 'social', 'race', 'regional', 'religion', 'campaign', 'equipment']).optional(),
  note: z.string().trim().min(1).optional(),
  /** Race feature ids this option replaces (alternate racial traits). */
  replaces: z.array(id).min(1).optional(),
  featuresOf: id.optional(),
  /** Alternate racial trait options that must be effective before this option applies. */
  requiresTrait: z.strictObject({ ids: z.array(id).min(1), label: z.string().trim().min(1) }).optional(),
  companion: id.optional(),
  /** Favored class option: its effects apply once for every `perPicks` picks. */
  favored: z.strictObject({ perPicks: z.number().int().min(1).max(6).optional(), max: z.number().int().min(1).max(20).optional() }).optional(),
  prerequisites: z.array(prerequisite),
  effects: z.array(z.discriminatedUnion('kind', [
    abilityAdjustment.extend({ ability }), skillRanks, statModifier, skillModifier, skillFocus, grantFeat, proficiency,
    abilityBonus, classSkill, untrainedSkill, skillSubstitute, defense, ruleFeature, languageEffect,
    featureModifier, extraChoice, abilitySubstitute, spellModifier, maneuverSafe,
  ])),
});

const race = z.strictObject({
  ...entity,
  ...descriptions,
  size: z.enum(['small', 'medium']),
  speed: z.number().int().min(5).max(120),
  type: z.enum(creatureTypes),
  subtypes: z.array(id),
  favoredClassCount: z.number().int().min(1).max(3).optional(),
  /** Race feature id; replacing it lowers the favored class count to 1. */
  favoredClassTrait: id.optional(),
  effects: z.array(z.discriminatedUnion('kind', [
    abilityAdjustment, extraFeat.extend({ trait: id.optional() }), skillRanks.extend({ trait: id.optional() }),
  ])),
  languages: z.array(id),
  bonusLanguages: z.array(id),
  openBonusLanguages: z.boolean().optional(),
});
const classLevel = z.strictObject({
  level,
  features: z.array(z.string().trim().min(1)),
  featureIds: z.array(id).optional(),
  details: z.record(z.string(), z.string()).optional(),
  slots: z.array(progressionValue.nullable()).max(10).optional(),
  known: z.array(progressionValue.nullable()).max(10).optional(),
});
const classProgression = z.strictObject({
  bab: z.enum(['fast', 'medium', 'slow']),
  goodSaves: z.array(z.enum(['fort', 'ref', 'will'])).max(3)
    .refine((values) => new Set(values).size === values.length, 'Good saves must be unique.'),
  alignment: z.enum(['nonlawful', 'neutral-axis', 'lawful', 'lawful-good', 'cleric']).optional(),
  casting: z.strictObject({
    ability,
    firstLevel: level,
    casterLevelOffset: z.number().int().min(0).max(19),
    mode: z.enum(['known', 'spellbook', 'list']),
    atWill: z.boolean(),
    /** Cast every spell on this class's list at the same level, such as the investigator's `alchemist`. */
    spellList: id.optional(),
  }).optional(),
  levels: z.array(classLevel).min(1).max(20)
    .refine((rows) => rows.every((row, index) => row.level === index + 1), 'Class levels must start at 1 and increase contiguously.'),
});
const characterClass = z.strictObject({
  ...entity,
  ...descriptions,
  alternateOf: id.optional(),
  prestige: z.literal(true).optional(),
  /** Checked against the character before the first level of a prestige class. */
  requirements: z.array(prerequisite).optional(),
  /** Each level adds one effective casting level to a casting class held before the first level. */
  advancesSpellcasting: z.literal(true).optional(),
  hitDie: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
  skillRanks: z.number().int().min(1).max(20),
  bab: z.number().int().min(0).max(1),
  fort: z.number().int().min(0).max(2),
  ref: z.number().int().min(0).max(2),
  will: z.number().int().min(0).max(2),
  classSkills: z.array(id),
  progression: classProgression.optional(),
  proficiencies: z.array(id).optional(),
  effects: z.array(z.discriminatedUnion('kind', [extraFeat, skillRanks, statModifier])),
});
const skill = z.strictObject({ ...entity, ability, trainedOnly: z.boolean() });
const powerCombat = z.strictObject({
  action: z.string().trim().min(1),
  reach: z.string().trim().min(1).optional(),
  attack: z.enum(['melee-touch', 'ranged-touch']).optional(),
  effect: z.string().trim().min(1).optional(),
});
const feat = z.strictObject({
  ...entity,
  note: z.string().trim().min(1).optional(),
  repeatable: z.boolean().optional(),
  grit: z.literal(true).optional(),
  category,
  prerequisites: z.array(prerequisite),
  effects: z.array(characterEffect),
  parameter: z.strictObject({ kind: z.enum(['skill', 'weapon', 'school', 'deity']), baseId: id, target: id }).optional(),
  /** Metamagic feats: spell levels added to the slot, or 'heighten' for a chosen level. */
  metamagic: z.union([z.number().int().min(0).max(4), z.literal('heighten')]).optional(),
  spends: id.optional(),
  combat: powerCombat.optional(),
  /** Story feats: the goal to reach and the benefit once the feature's `-goal` state is on. */
  story: z.strictObject({ goal: z.string().trim().min(1), completion: z.string().trim().min(1) }).optional(),
});
const featureValue = z.strictObject({
  label: z.string().trim().min(1),
  amount: amount.optional(),
  format: z.enum(['number', 'bonus', 'feet']).optional(),
  dice: z.strictObject({
    count: amount, sides: z.union([z.literal(3), z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
    bonus: amount.optional(),
  }).optional(),
  text: z.string().trim().min(1).optional(),
  table: z.array(z.tuple([z.number().int().min(0).max(20), z.string()])).min(1).optional(),
  bySize: z.strictObject({
    small: z.array(z.tuple([z.number().int().min(0).max(20), z.string()])),
    medium: z.array(z.tuple([z.number().int().min(0).max(20), z.string()])),
  }).optional(),
});
const featureSource = z.union([
  z.strictObject({ kind: z.literal('class'), classId: id, featureId: id }),
  z.strictObject({ kind: z.literal('class'), classId: id, level }),
  z.strictObject({ kind: z.literal('race'), raceId: id }),
  z.strictObject({ kind: z.literal('feat'), featId: id }),
  z.strictObject({ kind: z.literal('option'), optionIds: z.array(id).min(1), levelOf: z.array(id) }),
]);
const feature = z.strictObject({
  ...entity,
  source: featureSource,
  /** Race feature id; this feature is inactive while that trait is replaced. */
  trait: id.optional(),
  minimumAbility: z.strictObject({ ability, value: z.number().int().min(3).max(30) }).optional(),
  witchHex: z.strictObject({
    tier: z.enum(['basic', 'major', 'grand']),
    action: z.string().trim().min(1),
    range: z.string().trim().min(1).optional(),
    save: z.string().trim().min(1).optional(),
    cooldown: z.enum(['attempt', 'benefit', 'successful-save']).optional(),
  }).optional(),
  /** A Shaman spirit's ability tier. The spirit and the level that applies decide when it is active. */
  shamanSpirit: z.enum(['ability', 'greater', 'true', 'manifestation', 'animal']).optional(),
  minLevel: effectLevel.optional(),
  type: z.enum(['Ex', 'Su', 'Sp']).optional(),
  summary: z.string().trim().min(1),
  uses: z.strictObject({
    amount, per: z.enum(['day', 'rounds', 'minutes', 'feet', 'points']), atWillFrom: effectLevel.optional(),
  }).optional(),
  dc: amount.optional(),
  values: z.array(featureValue).optional(),
  state: z.strictObject({
    id, name: z.string().trim().min(1),
    encounter: z.literal(true).optional(),
    stance: z.literal(true).optional(),
    choices: z.array(z.strictObject({ id, name: z.string().trim().min(1) })).min(2).optional(),
    choose: amount.optional(),
    blockedBy: z.array(id).min(1).optional(),
    after: z.strictObject({ effect: id, roundsPerRound: z.number().int().min(1).max(10) }).optional(),
    /** A story feat's goal: persists until switched off, and is not a stat-block toggle. */
    story: z.literal(true).optional(),
    /** How long the state lasts once on. Rounds and minutes (10 rounds each) count down; hours last until rest. */
    duration: z.union([
      z.strictObject({ rounds: amount }),
      z.strictObject({ minutes: amount }),
      z.strictObject({ hours: z.literal(true) }),
    ]).optional(),
    /** Switching on spends one use of the first listed feature that has uses left. */
    spends: z.strictObject({ features: z.array(id).min(1) }).optional(),
  }).refine((state) => state.choose === undefined || state.choices !== undefined, {
    error: 'choose requires choices', path: ['choose'],
  }).refine((state) => !state.story || (!state.encounter && !state.stance && !state.choices), {
    error: 'a story state cannot be an encounter state, a stance or have choices', path: ['story'],
  }).refine((state) => !state.story || !state.duration, {
    error: 'a story state has no duration', path: ['duration'],
  }).optional(),
  combatNote: z.string().trim().min(1).optional(),
  combat: powerCombat.optional(),
  effects: z.array(characterEffect),
});
const activationInt = (max: number) => z.number().int().min(1).max(max);
const activationDuration = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rounds'), rounds: activationInt(100_800) }),
  z.strictObject({ kind: z.literal('dice'), count: activationInt(20), sides: z.number().int().min(2).max(100), bonus: z.number().int().min(0).max(100).optional() }),
  z.strictObject({ kind: z.literal('per-level'), perLevel: activationInt(10), casterLevel: activationInt(30),
    every: activationInt(20).optional(), bonus: z.number().int().min(0).max(100).optional() }),
  z.strictObject({ kind: z.literal('turn-boundary'), boundary: z.enum(['start', 'end']) }),
  z.strictObject({ kind: z.literal('concentration'), max: activationInt(1000).optional(), tail: activationInt(100).optional(),
    maxPerLevel: activationInt(10).optional(), tailPerLevel: activationInt(10).optional(), casterLevel: activationInt(30).optional() })
    .refine((value) => value.casterLevel !== undefined || (value.maxPerLevel === undefined && value.tailPerLevel === undefined),
      { path: ['casterLevel'], message: 'caster level is required for per-level concentration' }),
  z.strictObject({ kind: z.literal('round-pool'), resource: id }),
  z.strictObject({ kind: z.literal('charges-left'), resource: id }),
  z.strictObject({ kind: z.literal('until-dismissed') }),
]);
const activationEffect = z.strictObject({
  target: z.enum(['self', 'target']),
  condition: id.optional(),
  label: z.string().trim().min(1).max(60).optional(),
  duration: activationDuration,
  clock: z.enum(['owner-round', 'owner-turn', 'reported']),
  expiry: z.array(z.enum(['deactivate', 'lose-placement', 'end-encounter', 'dismiss'])),
  sheet: z.array(characterEffect).optional(),
  suspends: z.strictObject({ conditions: z.array(id).min(1), pause: z.literal(true).optional() }).optional(),
});
const activationSpend = z.strictObject({ resource: id, amount: z.number().int().min(0).max(1000) });
const activationOutcome = z.strictObject({
  id,
  name: z.string().trim().min(1).optional(),
  spend: activationSpend.optional(),
  consume: z.literal(true).optional(),
  rules: z.string().trim().min(1).optional(),
  effects: z.array(activationEffect),
});
const activationResource = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('round-pool'), capacity: activationInt(1000), reset: z.enum(['rest', 'never']) }),
  z.strictObject({ kind: z.literal('uses'), capacity: activationInt(1000), reset: z.enum(['rest', 'event', 'never']), event: z.string().trim().min(1).optional(),
    /** A table event that gives back one unit, such as a kill, shown as its own control. */
    gain: z.string().trim().min(1).optional() }),
  z.strictObject({ kind: z.literal('charges'), capacity: activationInt(1000), reset: z.enum(['recharge', 'event', 'never']), event: z.string().trim().min(1).optional(),
    /** A table event that gives back one unit, such as a kill, shown as its own control. */
    gain: z.string().trim().min(1).optional() }),
]);
const itemActivation = z.strictObject({
  id,
  name: z.string().trim().min(1),
  spell: z.strictObject({ id, level: z.number().int().min(0).max(9), casterLevel: activationInt(30) }).optional(),
  action: z.strictObject({ kind: z.enum(['free', 'swift', 'immediate', 'move', 'standard', 'full-round', 'minutes', 'trigger', 'at-will']), text: z.string().trim().min(1).optional() }),
  placement: z.enum(['worn', 'wielded', 'held', 'carried']).optional(),
  trigger: z.string().trim().min(1).optional(),
  spend: activationSpend.optional(),
  rules: z.string().trim().min(1),
  cooldown: z.strictObject({ rounds: activationInt(100_000) }).optional(),
  outcomes: z.array(activationOutcome).min(1),
});
const activationFields = {
  activationResources: z.record(id, activationResource).optional(),
  activations: z.array(itemActivation).min(1).optional(),
};
const cp = z.number().int().min(0).max(100_000_000);
const effectTemplate = z.looseObject({ kind: z.string() });
const itemBase = {
  ...entity,
  price: cp,
  weight: z.number().min(0).max(20_000),
  smallWeight: z.enum(['half', 'quarter']).optional(),
  bundle: z.number().int().min(1).max(1000).optional(),
  singleUnit: z.literal(true).optional(),
  note: z.string().trim().min(1).optional(),
  tradeGood: z.literal(true).optional(),
  consumable: z.literal(true).optional(),
  uses: z.strictObject({ count: z.number().int().min(1).max(100), per: z.literal('day').optional() }).optional(),
  onUse: z.strictObject({ condition: id, rounds: z.number().int().min(1).max(14_400).optional() }).optional(),
  effects: z.array(characterEffect).optional(),
  lootOnly: z.literal(true).optional(),
  heldHands: z.union([z.literal(1), z.literal(2)]).optional(),
  heldEffects: z.array(characterEffect).optional(),
  /** A skill or maneuver chosen per copy. `chosen` in the effects is replaced by the pick. */
  pick: z.strictObject({ kind: z.enum(['skill', 'maneuver']), effects: z.array(effectTemplate).min(1) }).optional(),
  ...activationFields,
};
const diceText = z.string().regex(/^\d+(?:d\d+)?$/);
const dicePair = z.strictObject({ small: diceText, medium: diceText });
const poisonInterval = z.strictObject({ count: z.number().int().min(1).max(60), unit: z.enum(['round', 'minute', 'hour', 'day']) });
const poisonStats = z.strictObject({
  type: z.enum(['contact', 'ingested', 'inhaled', 'injury']),
  dc: z.number().int().min(1).max(60),
  onset: z.string().trim().min(1).optional(),
  every: poisonInterval.optional(),
  saves: z.union([z.number().int().min(1).max(100), diceText]).optional(),
  cure: z.number().int().min(1).max(5).optional(),
  effect: z.string().trim().min(1),
  damage: z.array(z.strictObject({
    target: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha', 'hp']),
    amount: z.union([z.number().int().min(1), diceText]),
    drain: z.literal(true).optional(),
    when: z.enum(['initial', 'secondary']).optional(),
  }).refine((entry) => !(entry.drain && entry.target === 'hp'), { path: ['drain'], message: 'hit points cannot be drained' })).optional(),
}).refine((poison) => poison.saves === undefined || poison.every, { path: ['saves'], message: 'saves needs every' });
const multiplier = z.union([z.literal(2), z.literal(3), z.literal(4)]);
const weaponMade = z.array(z.enum(['metal', 'wood', 'haft']));
const armorMade = z.array(z.enum(['metal', 'metal-parts', 'wood', 'leather', 'hide', 'cloth', 'bone', 'stone'])).min(1);
const armorCategory = z.enum(['light', 'medium', 'heavy']);
const firearmWeapon = z.strictObject({
  kind: z.enum(['early', 'advanced']),
  /** Top of the misfire range: 2 means 1–2. */
  misfire: z.number().int().min(0).max(20),
  /** Early firearms only: the explosion burst in feet. */
  burst: z.union([z.literal(5), z.literal(10)]).optional(),
  capacity: z.number().int().min(1).max(10),
  /** Doses of black powder per shot when not 1. */
  powder: z.number().int().min(1).max(10).optional(),
  scatter: z.strictObject({ cone: z.union([z.literal(15), z.literal(30)]).optional() }).optional(),
  /** Combination firearm: the melee weapon it also is. */
  melee: id.optional(),
  buckler: z.literal(true).optional(),
  normalAc: z.literal(true).optional(),
  alwaysBroken: z.literal(true).optional(),
});
const firearmAmmo = z.strictObject({
  kind: z.enum(['early', 'advanced']),
  cartridge: z.literal(true).optional(),
  /** Black powder itself. */
  powder: z.literal(true).optional(),
  misfire: z.number().int().min(1).max(4).optional(),
  scatterMisfire: z.number().int().min(0).max(4).optional(),
  scatterOnly: z.literal(true).optional(),
});
const fixedWeaponMagic = {
  enhancement: activationInt(5), abilities: z.array(id).optional(),
  second: z.strictObject({ enhancement: z.number().int().min(0).max(5), abilities: z.array(id).optional() }).optional(),
};
const formAction = z.enum(['free', 'swift', 'move']);
const weaponForms = z.array(z.strictObject({
  id, name: z.string().trim().min(1), weapon: id, ...fixedWeaponMagic,
  action: z.strictObject({ kind: formAction, revert: formAction.optional() }),
})).min(1).optional();
const fixedWielder = z.array(z.strictObject({
  class: id.optional(), race: id.optional(), alignment: z.enum(['good', 'evil', 'lawful', 'chaotic']).optional(),
  enhancement: z.number().int().min(0).max(5), abilities: z.array(id).optional(), range: z.number().int().positive().max(1000).optional(),
}).refine((entry) => [entry.class, entry.race, entry.alignment].filter(Boolean).length === 1, {
  message: 'a wielder variant names exactly one of class, race or alignment',
})).min(1).optional();
const fixedNotes = z.array(z.string().trim().min(1)).min(1).optional();
const fixedWeapon = z.strictObject({
  ...fixedWeaponMagic, enhancement: z.number().int().min(0).max(5),
  noDamage: z.literal(true).optional(), choices: z.record(id, z.string().min(1)).optional(),
  material: id.optional(), strengthRating: z.number().int().min(0).max(10).optional(), wielder: fixedWielder, notes: fixedNotes,
}).optional();
const fixedGear = z.strictObject({
  enhancement: z.number().int().min(0).max(5), abilities: z.array(id).optional(), choices: z.record(id, z.string().min(1)).optional(),
  material: id.optional(), spikes: z.literal(true).optional(),
  overrides: z.strictObject({
    category: z.enum(['light', 'medium', 'heavy']).optional(), maxDex: z.number().int().min(0).max(20).nullable().optional(),
    checkPenalty: z.number().int().min(-20).max(0).optional(), spellFailure: z.number().int().min(0).max(100).optional(),
  }).optional(),
  wielder: fixedWielder, notes: fixedNotes,
}).optional();
const gearModes = z.array(z.strictObject({
  id, name: z.string().trim().min(1), action: z.strictObject({ kind: z.enum(['free', 'swift', 'immediate', 'move', 'standard']) }),
  effects: z.array(characterEffect),
})).min(2).optional();
const weapon = z.strictObject({
  ...itemBase,
  type: z.literal('weapon'),
  fixed: fixedWeapon,
  /** Fixed properties whose powers the item replaces with its own, such as Cutthroat's apprentice's dancing. */
  hidesPropertyPowers: z.array(id).min(1).optional(),
  weaponForms,
  proficiency: z.enum(['simple', 'martial', 'exotic']),
  category: z.enum(['unarmed', 'light', 'one-handed', 'two-handed', 'ranged']),
  damage: dicePair.nullable(),
  secondDamage: dicePair.optional(),
  critical: z.strictObject({
    threat: z.union([z.literal(18), z.literal(19), z.literal(20)]), multiplier, secondMultiplier: multiplier.optional(),
  }).nullable(),
  range: z.number().int().min(5).max(1000).optional(),
  damageType: z.string().trim().min(1),
  special: z.array(z.string().trim().min(1)),
  hands: z.union([z.literal(1), z.literal(2)]),
  strength: z.enum(['full', 'penalty', 'composite', 'none']),
  ammo: id.optional(),
  groups: z.array(weaponGroup),
  made: weaponMade,
  finesse: z.boolean().optional(),
  firearm: firearmWeapon.optional(),
  /** A weapon worn on the body that attacks without a hand. */
  wornAttack: z.enum(['head', 'feet', 'tail']).optional(),
  /** A flat adjustment on attack rolls, such as the sea-knife's -2. */
  attackModifier: z.number().int().min(-10).max(10).optional(),
  /** Minimum Strength score for a Small and a Medium wielder; below it the wielder takes −2 on attacks. */
  strengthMinimum: z.strictObject({ small: z.number().int().min(3).max(30), medium: z.number().int().min(3).max(30) }).optional(),
  /** Two hands add 1× Strength to damage, not 1½×. */
  oneHandedStrength: z.literal(true).optional(),
  /** Notes shown on the weapon's lines. */
  lineNotes: z.array(z.string().trim().min(1)).min(1).optional(),
}).refine((value) => !value.wornAttack || (value.hands === 1 && value.category !== 'ranged' && value.category !== 'two-handed'), {
  path: ['wornAttack'], message: 'a worn weapon is a one-handed or light melee weapon',
}).refine((value) => !value.strengthMinimum || value.strength === 'full', {
  path: ['strengthMinimum'], message: 'strengthMinimum needs strength: full',
});
const ammunition = z.strictObject({
  ...itemBase, type: z.literal('ammunition'), bundle: z.number().int().min(1).max(1000),
  made: weaponMade, countsAs: id.optional(), notFree: z.literal(true).optional(),
  firearm: firearmAmmo.optional(), fixed: fixedWeapon,
});
const armor = z.strictObject({
  ...itemBase,
  type: z.literal('armor'),
  category: armorCategory,
  bonus: z.number().int().min(0).max(20),
  maxDex: z.number().int().min(0).max(20).optional(),
  checkPenalty: z.number().int().min(-20).max(0),
  spellFailure: z.number().int().min(0).max(100),
  proficiency: z.enum(['light-armor', 'medium-armor', 'heavy-armor']),
  made: armorMade,
  speed: z.literal('half').optional(),
  fixed: fixedGear, modes: gearModes,
  masterworkIncluded: z.literal(true).optional(),
  builtInSpikes: z.literal(true).optional(),
  keepsCategory: z.literal(true).optional(),
  noteOnCard: z.literal(true).optional(),
});
const shield = z.strictObject({
  ...itemBase,
  type: z.literal('shield'),
  bonus: z.number().int().min(0).max(20),
  maxDex: z.number().int().min(0).max(20).optional(),
  checkPenalty: z.number().int().min(-20).max(0),
  spellFailure: z.number().int().min(0).max(100),
  proficiency: z.enum(['shields', 'tower-shields']),
  attackPenalty: z.number().int().min(-20).max(0).optional(),
  handsFree: z.boolean().optional(),
  /** The shield's bash attack; bucklers and tower shields have none. */
  bash: z.strictObject({
    category: z.enum(['light', 'one-handed']), damage: dicePair, damageType: z.string().trim().min(1),
    spiked: dicePair.optional(), groups: z.array(weaponGroup),
    special: z.array(z.string().trim().min(1)).min(1).optional(),
    weapon: id.optional(),
  }).optional(),
  made: armorMade,
  fixed: fixedGear, modes: gearModes,
});
const priceRange = z.strictObject({ min: cp, max: cp.optional() });
const validPriceRange = ({ price, priceRange }: { price: number; priceRange?: { min: number; max?: number } }) =>
  !priceRange || (price === priceRange.min && (priceRange.max === undefined || priceRange.max >= priceRange.min));
const priceRangeIssue = { path: ['priceRange'], message: 'price must equal the minimum and the maximum must be at least the minimum' };
const gear = z.strictObject({
  ...itemBase,
  type: z.literal('gear'),
  holdable: z.literal(true).optional(),
  weaponForms,
  section: z.enum(['adventuring', 'substance', 'tool', 'clothing', 'component', 'food', 'entertainment', 'trade', 'wondrous', 'animal', 'tack', 'transport', 'poison']),
  priceRange: priceRange.optional(),
  spellbook: z.strictObject({
    kind: z.enum(['spellbook', 'formula-book', 'meditation-book']),
    spells: z.array(z.strictObject({ id, level: z.number().int().min(0).max(9) })).min(1),
    missing: z.string().trim().min(1).optional(),
    ritual: z.strictObject({
      name: z.string().trim().min(1),
      summary: z.string().trim().min(1),
    }).optional(),
  }).optional(),
  wornOnly: z.literal(true).optional(),
  /** A book read at the table: its inherent bonus is saved on the character. */
  inherent: z.strictObject({ ability, value: z.number().int().min(1).max(5) }).optional(),
  kit: z.array(z.strictObject({
    item: id, quantity: z.number().int().min(1).max(100).optional(), spell: id.optional(),
    kind: z.enum(['arcane', 'divine']).optional(),
    uses: z.number().int().min(1).max(50).optional(),
    custom: z.strictObject({ masterwork: z.literal(true).optional(), material: id.optional() }).optional(),
  }).refine((content) => content.uses === undefined || content.item === 'wand', { path: ['uses'], message: 'uses needs a wand' })
    .refine((content) => !content.kind || content.spell, { path: ['kind'], message: 'kind needs a spell' })).min(1).optional(),
  container: z.strictObject({
    volume: z.string().trim().min(1).optional(), pounds: z.number().min(1).max(20_000).optional(),
    extradimensional: z.literal(true).optional(),
    /** A pack animal or land vehicle: what it holds leaves the owner's load. */
    carrier: z.literal(true).optional(),
  }).optional(),
  /** A bought animal. Mounts and pack animals carry their size, Strength and speed. */
  animal: z.strictObject({
    size: z.enum(['fine', 'diminutive', 'tiny', 'small', 'medium', 'large', 'huge']).optional(),
    quadruped: z.literal(true).optional(),
    strength: z.number().int().min(1).max(60).optional(),
    speed: z.strictObject({
      land: z.number().int().min(0), climb: z.number().int().optional(), swim: z.number().int().optional(),
      fly: z.number().int().optional(), flyManeuver: z.enum(['clumsy', 'poor', 'average', 'good', 'perfect']).optional(),
    }).optional(),
    riders: z.array(z.enum(['small', 'medium'])).min(1).optional(),
    combatTrained: z.literal(true).optional(),
    exoticSaddle: z.literal(true).optional(),
  }).optional(),
  /** Where this gear is worn. Clothing and items worn in one obvious place carry it. */
  wear: z.enum(['belt', 'body', 'chest', 'eyes', 'feet', 'hands', 'head', 'headband', 'neck', 'ring', 'shoulders', 'wrists', 'other']).optional(),
  /** Craft (alchemy) check DC for items a character can make. */
  craft: z.strictObject({ skill: z.literal('craft-alchemy'), dc: z.number().int().min(5).max(40) }).optional(),
  /** A poison's affliction statistics. */
  poison: poisonStats.optional(),
  /** Antivenom: made for one poison and priced at half of it. */
  antivenom: z.literal(true).optional(),
}).refine(validPriceRange, priceRangeIssue).refine(
  (gear) => !gear.inherent || gear.consumable, { path: ['inherent'], message: 'inherent needs consumable' },
).refine(
  (gear) => !gear.kit || (!gear.container && !gear.uses && !gear.wornOnly),
  { path: ['kit'], message: 'kit cannot have container, uses or wornOnly' },
).refine((gear) => !gear.animal || gear.section === 'animal', { path: ['animal'], message: 'animal needs section animal' })
  .refine((gear) => !gear.animal?.strength || (gear.animal.size && gear.animal.speed), {
    path: ['animal', 'strength'], message: 'strength needs size and speed',
  })
  .refine((gear) => !gear.animal?.riders || gear.animal.strength, { path: ['animal', 'riders'], message: 'riders needs strength' })
  .refine((gear) => !gear.container?.carrier || (gear.animal ? gear.animal.strength : gear.section === 'transport'), {
    path: ['container', 'carrier'], message: 'carrier needs animal.strength or section transport',
  })
  .refine((gear) => !(gear.container?.carrier && gear.container.extradimensional), {
    path: ['container', 'carrier'], message: 'carrier excludes extradimensional',
  })
  .refine((gear) => Boolean(gear.poison) === (gear.section === 'poison'), { path: ['poison'], message: 'poison needs section poison and section poison needs poison' });
const service = z.strictObject({
  ...entity,
  price: cp,
  priceRange: priceRange.optional(),
  per: z.enum(['hour', 'day', 'night', 'mile']).optional(),
  spellcasting: z.literal(true).optional(),
  note: z.string().trim().min(1).optional(),
}).refine(validPriceRange, priceRangeIssue);
const wondrous = z.strictObject({
  ...itemBase,
  type: z.literal('wondrous'),
  slot: z.enum(['belt', 'body', 'chest', 'eyes', 'feet', 'hands', 'head', 'headband', 'neck', 'ring', 'shoulders', 'wrists']),
  effects: z.array(characterEffect),
  abilityChoice: z.strictObject({ count: z.union([z.literal(1), z.literal(2)]), from: z.array(ability).min(2), value: z.number().int().min(1).max(10) }).optional(),
});
const spellItem = z.strictObject({ ...itemBase, type: z.literal('spell-item'), form: z.enum(['potion', 'scroll', 'wand']) });
const item = z.discriminatedUnion('type', [weapon, ammunition, armor, shield, gear, wondrous, spellItem])
  .refine((entry) => !entry.onUse || entry.consumable || entry.type === 'ammunition' || entry.uses, {
    path: ['onUse'], message: 'An on-use effect requires a consumable or tracked uses.',
  });
const customKind = z.enum(['melee', 'ranged', 'ammunition', 'armor', 'shield']);
const damageLetter = z.enum(['P', 'S', 'B']);
const fitRule = z.strictObject({
  kinds: z.array(customKind).min(1),
  made: z.array(z.union([weaponMade.element, armorMade.element])).min(1).optional(),
  categories: z.array(z.enum(['unarmed', 'light', 'one-handed', 'two-handed', 'ranged', 'medium', 'heavy'])).min(1).optional(),
  damage: z.array(damageLetter).min(1).optional(),
  damageOnly: z.array(damageLetter).min(1).optional(),
  groups: z.array(weaponGroup).min(1).optional(),
  notGroups: z.array(weaponGroup).min(1).optional(),
  items: z.array(id).min(1).optional(),
});
const materialPrice = z.strictObject({
  ammunition: cp.optional(), weapon: cp.optional(), light: cp.optional(), medium: cp.optional(),
  heavy: cp.optional(), shield: cp.optional(), perPound: cp.optional(),
  times: z.number().positive().max(10).optional(), masterworkTimes: z.number().int().min(1).max(4).optional(),
  enhanced: z.strictObject({ weapon: cp, ammunition: cp }).optional(),
  byHands: z.strictObject({ light: cp, one: cp, two: cp }).optional(),
});
const materialDamage = z.strictObject({
  value: z.number().int().min(-5).max(-1), label: z.string().min(1), note: z.string().min(1),
  damageTypes: z.array(damageLetter).optional(),
});
const material = z.strictObject({
  ...entity,
  label: z.string().trim().min(1).optional(),
  masterwork: z.enum(['included', 'added', 'none']),
  fits: z.array(fitRule).min(1),
  fitsText: z.string().trim().min(1),
  price: materialPrice.optional(),
  weight: z.number().positive().max(2).optional(),
  armor: z.strictObject({
    checkPenalty: z.number().int().optional(), maxDex: z.number().int().optional(), spellFailure: z.number().int().optional(),
    spellFailureMin: z.number().int().optional(), lighter: z.literal(true).optional(), dr: z.string().min(1).optional(),
    checkPenaltyItems: z.record(id, z.number().int()).optional(), effects: z.array(characterEffect).optional(),
    masterworkIncluded: z.literal(true).optional(),
  }).optional(),
  shield: z.strictObject({
    checkPenalty: z.number().int().optional(), spellFailure: z.number().int().optional(), effects: z.array(characterEffect).optional(),
    masterworkIncluded: z.literal(true).optional(),
  }).optional(),
  weapon: z.strictObject({
    tag: z.string().min(1).optional(), note: z.string().min(1).optional(), damage: materialDamage.optional(),
  }).optional(),
  penalty: z.strictObject({
    bonus: z.number().int().optional(), checkPenalty: z.number().int().optional(), damage: materialDamage.optional(),
  }).optional(),
  fragile: z.literal(true).optional(),
  strengthened: z.strictObject({ price: materialPrice, fits: z.array(fitRule).min(1).optional() }).optional(),
  note: z.string().trim().min(1),
});
const itemAbility = z.strictObject({
  ...entity,
  appliesTo: z.array(customKind).min(1),
  price: z.union([z.strictObject({ bonus: z.number().int().min(1).max(10) }), z.strictObject({ gp: z.number().int().min(1).max(1_000_000) })]),
  requires: z.strictObject({
    damageTypes: z.array(damageLetter).min(1).optional(),
    thrown: z.boolean().optional(),
    noRange: z.boolean().optional(),
    notTower: z.boolean().optional(),
    shieldsOnly: z.array(z.enum(['light', 'heavy'])).min(1).optional(),
    rangedThrown: z.literal(true).optional(),
    nonlethal: z.literal(true).optional(),
    notLight: z.literal(true).optional(),
    finesse: z.literal(true).optional(),
    projectile: z.literal(true).optional(),
    notBuckler: z.literal(true).optional(),
    firearm: z.literal(true).optional(),
    cartridge: z.literal(true).optional(),
    notFirearm: z.literal(true).optional(),
    items: z.array(id).min(1).optional(),
    groups: z.array(weaponGroup).min(1).optional(),
    armorCategories: z.array(armorCategory).min(1).optional(),
    made: z.array(armorMade.element).min(1).optional(),
  }).optional(),
  choice: z.enum(['creature-type', 'energy', 'element']).optional(),
  excludes: z.array(id).optional(),
  ...activationFields,
  note: z.string().trim().min(1),
  effects: z.array(characterEffect).optional(),
  weapon: z.strictObject({
    damage: z.string().trim().min(1).optional(),
    critical: z.string().trim().min(1).optional(),
    keen: z.literal(true).optional(),
    speed: z.literal(true).optional(),
    throwing: z.literal(true).optional(),
    adaptive: z.literal(true).optional(),
    tag: z.string().trim().min(1).optional(),
    misfire: z.number().int().min(-4).max(-1).optional(),
    /** The property's weapon deals its damage dice one size larger. */
    sizeUp: z.literal(true).optional(),
    /** A shield with the property bashes as at least this enhancement bonus. */
    bashEnhancement: z.number().int().min(1).max(5).optional(),
    /** While this feature state is on, the weapon's enhancement bonus is higher by `value`, up to +5. */
    enhancementWhen: z.strictObject({ state: id, value: z.number().int().min(1).max(5) }).optional(),
    /** Its power moves the enhancement bonus off the weapon's attack and damage lines. */
    transfer: z.literal(true).optional(),
  }).optional(),
});
const modificationKind = z.enum(['melee', 'ranged', 'ammunition', 'armor']);
const itemModification = z.strictObject({
  ...entity,
  appliesTo: z.array(modificationKind).min(1),
  price: cp,
  weight: z.number().min(0).max(100),
  requires: z.strictObject({
    damageTypes: z.array(damageLetter).min(1).optional(),
    notProjectile: z.literal(true).optional(),
    bludgeoningMelee: z.literal(true).optional(),
  }).optional(),
  noShift: z.array(id).min(1).optional(),
  choice: z.enum(['quality', 'group']).optional(),
  weapon: z.strictObject({
    note: z.string().trim().min(1).optional(),
    critical: z.literal('multiplier').optional(),
    razor: z.literal(true).optional(),
    dualBalanced: z.literal(true).optional(),
  }).optional(),
  armor: z.strictObject({
    bonus: integer.optional(), maxDex: integer.optional(), checkPenalty: integer.optional(),
    spikes: z.literal(true).optional(), note: z.string().trim().min(1).optional(),
  }).optional(),
  drawback: z.strictObject({
    bonus: integer.optional(), checkPenalty: integer.optional(), heavier: z.literal(true).optional(),
    speed: z.number().int().min(5).max(30).optional(), effects: z.array(characterEffect).min(1).optional(),
    note: z.string().trim().min(1).optional(),
  }).optional(),
  note: z.string().trim().min(1),
});
const componentUse = z.strictObject({
  item: id,
  quantity: z.number().int().min(0).max(10).optional(),
  per: z.strictObject({
    label: z.string().trim().min(1),
    quantity: z.number().int().min(1).max(10),
    min: z.number().int().min(0).max(99),
  }).optional(),
}).refine((use) => use.quantity !== 0 || use.per, 'A quantity of 0 needs a per.');
const spellComponents = z.strictObject({
  df: z.enum(['required', 'instead-of-material', 'instead-of-focus']).optional(),
  materials: z.array(componentUse).optional(),
  foci: z.array(componentUse).optional(),
  variants: z.array(z.strictObject({ label: z.string().trim().min(1), materials: z.array(componentUse) })).min(2).optional(),
  note: z.string().trim().min(1).optional(),
}).refine((value) => !(value.variants && value.materials), 'Variants replace top-level materials.');
const spell = z.strictObject({
  ...entity,
  school: z.string().trim().min(1),
  subschool: z.enum(spellSubschools).optional(),
  descriptors: z.array(z.string().trim().min(1)),
  levels: z.record(id, z.number().int().min(0).max(9)),
  potion: z.literal(true).optional(),
  components: spellComponents.optional(),
});
const condition = z.strictObject({
  ...entity,
  category: z.enum(['condition', 'buff']),
  itemOnly: z.literal(true).optional(),
  summary: z.string().trim().min(1),
  effects: z.array(characterEffect),
  replaces: z.array(id).optional(),
  perTurn: z.literal('damage').optional(),
  spell: id.optional(),
  duration: z.strictObject({ perLevel: z.number().int().min(1).max(100).optional(), rounds: z.number().int().min(1).max(1000).optional() })
    .refine((value) => Object.keys(value).length === 1, 'Give exactly one of perLevel and rounds.').optional(),
});
const spellGrantMap = z.record(id, z.record(z.string().regex(/^[1-9][0-9]?$/), id));
const oracleSpellGrant = z.strictObject({
  spell: id,
  level: z.number().int().min(0).max(9),
  at: z.number().int().min(1).max(20),
  basis: z.enum(['oracle', 'curse']),
});
const witchSpellGrant = z.strictObject({
  spell: id,
  level: z.number().int().min(1).max(9),
  at: z.number().int().min(2).max(18),
  choice: id.optional(),
  note: z.string().trim().min(1).optional(),
}).refine(({ at, level }) => at === 2 * level, 'Patron grants unlock at twice their spell level.');
const shamanSpiritSpell = z.strictObject({
  level: z.number().int().min(1).max(9),
  spell: id,
  note: z.string().trim().min(1).optional(),
});
const alignment = z.enum(alignmentNames);
const deity = z.strictObject({
  ...entity,
  description: z.string().trim().min(1),
  alignment,
  domains: z.array(id).optional(),
  favoredWeapon: id.optional(),
  groups: z.array(z.enum(deityGroups)).min(1).optional(),
  allowedAlignments: z.array(alignment).min(1)
    .refine((entries) => new Set(entries).size === entries.length, 'Alignments must be unique.'),
});
const companionSize = z.enum(['diminutive', 'tiny', 'small', 'medium', 'large']);
const companionAttack = z.strictObject({
  name: z.string().min(1), count: z.number().int().min(1).max(4),
  damage: z.string().regex(/^\d+(?:d\d+)?$/).optional(),
  secondary: z.literal(true).optional(), ranged: z.literal(true).optional(), touch: z.literal(true).optional(),
  or: z.literal(true).optional(), note: z.string().optional(),
});
const companionScores = z.strictObject({
  str: z.number().int(), dex: z.number().int(), con: z.number().int(),
  int: z.number().int(), wis: z.number().int(), cha: z.number().int(),
});
const companionSpeed = z.strictObject({
  land: z.number().int().min(0), climb: z.number().int().optional(), swim: z.number().int().optional(),
  burrow: z.number().int().optional(), fly: z.number().int().optional(),
  flyManeuver: z.enum(['clumsy', 'poor', 'average', 'good', 'perfect']).optional(),
});
const companion = z.strictObject({
  ...entity, type: z.enum(['animal', 'familiar', 'vermin', 'plant']), optionIds: z.array(id), size: companionSize,
  speed: companionSpeed,
  naturalArmor: z.number().int().min(0), abilities: companionScores, attacks: z.array(companionAttack), special: z.array(z.string()),
  skills: z.record(id, z.number().int()).optional(), racial: z.record(id, z.number().int()).optional(),
  advancement: z.strictObject({
    level: z.union([z.literal(4), z.literal(7)]), size: companionSize.optional(), speed: companionSpeed.partial().optional(),
    naturalArmor: z.number().int().optional(), abilities: companionScores.partial(), attacks: z.array(companionAttack).optional(),
    special: z.array(z.string()).optional(), replaces: z.array(z.string()).optional(),
  }).optional(),
});
const language = z.strictObject({
  ...entity, secret: z.boolean().optional(),
  spokenBy: z.string().trim().min(1), summary: z.string().trim().min(1),
});
const manifest = z.strictObject({
  category: z.enum(['rulebook', 'campaign-setting', 'player-companion', 'adventure-path']),
  kind: z.literal('manifest'),
  ...entity,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  ruleset: z.literal('pf1e'),
  license: z.literal('OGL-1.0a'),
  sourceUrl: z.url(),
  book: z.string().trim().min(1).optional(),
  defaultOff: z.literal(true).optional(),
});

const reprintKind = z.enum(['choice-options', 'choice-grants', 'deities', 'features', 'items']);

const rulePool = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('options'),
    options: z.array(z.strictObject({
      id, name: z.string().trim().min(1), note: z.string().trim().min(1).optional(), nightSenses: z.literal(true).optional(),
      effects: z.array(effectTemplate),
    })).min(1),
  }),
  z.strictObject({ kind: z.literal('energy') }),
  z.strictObject({ kind: z.literal('spell'), castable: z.literal(true).optional(), focused: z.literal(true).optional() }),
  z.strictObject({ kind: z.literal('casting-class') }),
  z.strictObject({
    kind: z.literal('skill'), groups: z.array(z.enum(['craft', 'perform', 'profession', 'knowledge'])).min(1).optional(),
    ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']).optional(), ids: z.array(id).min(1).optional(),
    minRanks: z.number().int().min(1).max(20).optional(),
  }),
  z.strictObject({ kind: z.literal('maneuver') }),
  z.strictObject({ kind: z.literal('shield') }),
  z.strictObject({ kind: z.literal('weapon'), ids: z.array(id).min(1), nameIncludes: z.string().trim().min(1).optional() }),
  z.strictObject({ kind: z.literal('grant'), grant: id, owned: z.literal(true).optional(), except: z.array(z.string().min(1)).min(1).optional() }),
  z.strictObject({ kind: z.literal('power'), classId: id }),
]);
const ruleChoice = z.strictObject({
  ...entity,
  source: z.strictObject({ kind: z.enum(['feat', 'feature', 'favored']), id }),
  count: z.number().int().min(1).max(4).optional(),
  slotPer: z.number().int().min(2).max(20).optional(),
  pool: rulePool,
  pickedFor: id.optional(),
  limit: z.literal('hit-dice').optional(),
  heldValue: z.number().int().min(1).max(20).optional(),
  scale: z.literal('half-favored-enemy').optional(),
  effects: z.array(effectTemplate),
});

const optionStat = z.strictObject({
  stat: z.enum(['attack', 'melee', 'ranged', 'damage', 'melee-damage', 'cmb', 'cmd', 'ac']),
  /** A number, or with `perStep` a whole number that multiplies the option's step. */
  value: amount,
  perStep: z.literal(true).optional(),
  negative: z.literal(true).optional(),
  bonusType: bonusType.optional(),
  vs: z.string().trim().min(1).optional(),
  weapon: id.optional(),
  maneuvers: z.array(maneuverId).min(1).optional(),
  /** Counts only with this many ranks in the skill. */
  ranks: z.strictObject({ skill: id, min: z.number().int().min(1).max(40) }).optional(),
}).refine((e) => !e.perStep || typeof e.value === 'number', { path: ['value'], error: 'perStep needs a whole number.' })
  .refine((e) => !e.negative || e.perStep || typeof e.value === 'number', { path: ['negative'], error: 'negative needs perStep or a plain number.' });
const optionDamageEntry = z.strictObject({
  value: amount, perStep: z.literal(true).optional(),
  attacks: z.array(z.enum(['melee', 'ranged', 'thrown'])).min(1),
  /** Multiplier for a two-handed grip on a weapon that isn't light. */
  twoHanded: z.number().min(0.5).max(3).optional(),
  /** Multiplier in the off hand. */
  offHand: z.number().min(0).max(1).optional(),
}).refine((e) => !e.perStep || typeof e.value === 'number', { path: ['value'], error: 'perStep needs a whole number.' });
const lineAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('vital-strike'), dice: z.union([z.literal(2), z.literal(3), z.literal(4)]) }),
  z.strictObject({
    kind: z.literal('single-attack'), attack: amount.optional(), damage: amount.optional(),
    /** Str multiplier on damage instead of the grip's, such as 2 for Overhand Chop. */
    strength: z.number().min(1).max(3).optional(),
  }),
  z.strictObject({ kind: z.literal('note') }),
]);
const combatOption = z.strictObject({
  ...entity,
  /** Available when the character owns any of these feats, has any of these features, or picked any of these choice options. None: everyone. */
  feats: z.array(id).min(1).optional(),
  features: z.array(id).min(1).optional(),
  choiceOptions: z.array(id).min(1).optional(),
  /** States or options that must be on. */
  when: gate.optional(),
  excludes: z.array(id).min(1).optional(),
  blockedBy: z.array(id).min(1).optional(),
  terrain: z.literal(true).optional(),
  blockedText: z.string().trim().min(1).optional(),
  step: amount.optional(),
  effects: z.array(optionStat).default([]),
  damage: z.array(optionDamageEntry).optional(),
  extraAttacks: z.strictObject({ count: z.number().int().min(1).max(4), attacks: z.enum(['melee', 'ranged', 'thrown']), weapon: id.optional() }).optional(),
  noAttacks: z.literal(true).optional(),
  spends: z.strictObject({ feature: id, amount: z.number().int().min(1).max(20) }).optional(),
  values: z.array(featureValue).optional(),
  notes: z.array(z.string().trim().min(1)).optional(),
  /** An action line instead of a switch. */
  action: lineAction.optional(),
  /** For an action: which weapon lines get it. */
  lines: z.strictObject({
    attacks: z.array(z.enum(['melee', 'ranged', 'thrown'])).min(1),
    grip: z.enum(['two-handed']).optional(),
    groups: z.array(weaponGroup).min(1).optional(),
    weapons: z.array(id).min(1).optional(),
  }).optional(),
  /** For an action: actions it replaces when both are owned (Great Cleave replaces Cleave). */
  replaces: z.array(id).min(1).optional(),
}).refine((e) => (e.action === undefined) === (e.lines === undefined), { path: ['lines'], error: 'action and lines go together.' })
  .refine((e) => !e.action || (!e.effects.length && !e.damage && !e.extraAttacks && !e.noAttacks && !e.spends && !e.excludes && !e.blockedBy),
    { path: ['action'], error: 'An action has no effects, damage, extraAttacks, noAttacks, spends, excludes or blockedBy.' })
  .refine((e) => !(e.effects.some(({ perStep }) => perStep) || e.damage?.some(({ perStep }) => perStep)) || e.step !== undefined,
    { path: ['step'], error: 'perStep needs a step.' })
  .refine((e) => e.step === undefined || typeof e.step === 'number' || !e.step.ability, { path: ['step'], error: 'A step takes no ability.' });

/** A whole number, or one per `every` caster levels (default 1) up to `max`: { every: 3, max: 5 } at CL 11 is 3. */
const lastingAmount = z.union([z.number().int().min(1).max(100),
  z.strictObject({ every: z.number().int().min(1).max(5).optional(), max: z.number().int().min(1).max(30) })]);
const lastingLine = z.strictObject({
  label: z.string().trim().min(1).max(30),
  action: z.string().trim().min(1).max(80).optional(),
  attack: z.strictObject({
    base: z.enum(['bab', 'caster-level', 'melee', 'ranged']),
    /** An ability's modifier, or `casting` for the casting class's ability. */
    ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha', 'casting']).optional(),
    /** "bonus" in the rules: a negative modifier counts as 0. */
    bonusOnly: z.literal(true).optional(),
    enhancement: z.number().int().min(1).max(5).optional(),
    iterative: z.literal(true).optional(),
    label: z.string().trim().min(1).max(20).optional(),
  }).optional(),
  damage: z.strictObject({
    count: lastingAmount, sides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
    bonus: lastingAmount.optional(), type: z.string().trim().min(1).max(20).optional(), per: z.string().trim().min(1).max(30).optional(),
  }).optional(),
  critical: z.union([z.literal('deity'), z.strictObject({ threat: z.union([z.literal(18), z.literal(19), z.literal(20)]), multiplier: z.number().int().min(2).max(4) })]).optional(),
  save: z.strictObject({ save: z.enum(['fortitude', 'reflex', 'will']), effect: z.enum(['negates', 'half', 'partial']) }).optional(),
  text: z.string().trim().min(1).max(300).optional(),
});
const lastingSpell = z.strictObject({
  id,
  duration: z.union([
    z.strictObject({ unit: z.enum(['round', 'minute', 'hour']), perLevel: z.number().int().min(1).max(10) }),
    z.strictObject({ rounds: z.number().int().min(1).max(14_400) }),
  ]),
  concentration: z.literal(true).optional(),
  dismissible: z.literal(true).optional(),
  charges: z.strictObject({ count: lastingAmount, label: z.enum(['bolts', 'stones']), button: z.string().trim().min(1).max(20) }).optional(),
  attackCost: z.strictObject({ rounds: z.number().int().min(1).max(600), button: z.string().trim().min(1).max(20) }).optional(),
  lines: z.array(lastingLine).min(1),
});

export const documentSchema = z.discriminatedUnion('kind', [
  manifest,
  z.strictObject({
    kind: z.literal('reprints'),
    entries: z.array(z.strictObject({ kind: reprintKind, ids: z.array(id).min(1) })),
  }),
  z.strictObject({ kind: z.literal('choice-groups'), entries: z.array(choiceGroup) }),
  z.strictObject({ kind: z.literal('rule-choices'), entries: z.array(ruleChoice) }),
  z.strictObject({ kind: z.literal('choice-grants'), entries: z.array(choiceGrant) }),
  z.strictObject({ kind: z.literal('choice-options'), entries: z.array(choiceOption) }),
  z.strictObject({
    kind: z.literal('subdomains'),
    entries: z.array(z.strictObject({
      ...entity,
      powerIds: z.array(id).min(1),
      apocryphal: z.literal(true).optional(),
      prerequisites: z.array(prerequisite).optional(),
      parents: z.array(z.strictObject({
        domain: id,
        replaceFeatureIds: z.array(id).min(1),
        spellOverrides: z.record(z.string().regex(/^[1-9]$/), z.array(z.strictObject({
          spellId: id,
          note: z.string().trim().min(1).optional(),
        })).min(1)),
      })).min(1),
    })),
    deities: z.record(id, z.record(id, z.array(id).min(1))),
  }),
  z.strictObject({ kind: z.literal('races'), entries: z.array(race) }),
  z.strictObject({ kind: z.literal('features'), entries: z.array(feature) }),
  z.strictObject({ kind: z.literal('classes'), entries: z.array(characterClass) }),
  z.strictObject({ kind: z.literal('skills'), entries: z.array(skill) }),
  z.strictObject({ kind: z.literal('feats'), entries: z.array(feat) }),
  z.strictObject({ kind: z.literal('deities'), entries: z.array(deity) }),
  z.strictObject({ kind: z.literal('languages'), entries: z.array(language) }),
  z.strictObject({ kind: z.literal('spells'), entries: z.array(spell) }),
  z.strictObject({ kind: z.literal('items'), entries: z.array(item) }),
  z.strictObject({ kind: z.literal('services'), entries: z.array(service) }),
  z.strictObject({ kind: z.literal('item-materials'), entries: z.array(material) }),
  z.strictObject({ kind: z.literal('item-abilities'), entries: z.array(itemAbility) }),
  z.strictObject({ kind: z.literal('item-modifications'), entries: z.array(itemModification) }),
  z.strictObject({ kind: z.literal('conditions'), entries: z.array(condition) }),
  z.strictObject({ kind: z.literal('combat-options'), entries: z.array(combatOption) }),
  z.strictObject({ kind: z.literal('companions'), entries: z.array(companion) }),
  z.strictObject({ kind: z.literal('lasting-spells'), entries: z.array(lastingSpell) }),
  z.strictObject({
    kind: z.literal('spell-levels'),
    entries: z.array(z.strictObject({ spell: id, levels: z.record(id, z.number().int().min(0).max(9)) })),
  }),
  z.strictObject({
    kind: z.literal('spell-grants'),
    domains: spellGrantMap.optional(),
    bloodlines: spellGrantMap.optional(),
    oracle: z.record(id, z.array(oracleSpellGrant)).optional(),
    witch: z.record(id, z.array(witchSpellGrant)).optional(),
    shaman: z.record(id, z.array(shamanSpiritSpell)).optional(),
  }).refine(({ domains, bloodlines, oracle, witch, shaman }) => domains || bloodlines || oracle || witch || shaman, {
    error: 'Expected at least one of domains, bloodlines, oracle, witch, or shaman.',
  }),
]);
