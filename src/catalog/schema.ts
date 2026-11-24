import { z } from 'zod';
import { alignmentNames } from './types';

const id = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const ability = z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const category = z.enum(['general', 'combat']);
const integer = z.number().int().min(-100).max(100);
const entity = { id, name: z.string().trim().min(1) };
const descriptions = { features: z.array(z.string().min(1)), situational: z.array(z.string().min(1)) };

const extraFeat = z.strictObject({
  kind: z.literal('extra-feat'),
  id,
  category,
  count: z.number().int().min(1).max(10),
});
const skillRanks = z.strictObject({
  kind: z.literal('skill-ranks'),
  value: z.number().int().min(1).max(100),
});
const skillModifier = z.strictObject({ kind: z.literal('skill-modifier'), skill: id, value: integer });
const skillFocus = z.strictObject({ kind: z.literal('skill-focus'), skill: id });
const proficiency = z.strictObject({ kind: z.literal('proficiency'), id });
const grantFeat = z.strictObject({ kind: z.literal('grant-feat'), id });
const abilityAdjustment = z.strictObject({
  kind: z.literal('ability-adjustment'),
  ability: z.union([ability, z.literal('chosen')]),
  value: integer,
});
const statModifier = z.strictObject({
  kind: z.literal('stat-modifier'),
  stat: z.enum(['hp', 'initiative', 'ac', 'fort', 'ref', 'will']),
  value: integer,
});
const minimumAbility = z.strictObject({
  kind: z.literal('minimum-ability'),
  ability,
  value: z.number().int().min(3).max(30),
});

const raceOwner = z.strictObject({ kind: z.literal('race'), id });
const classOwner = z.strictObject({ kind: z.literal('class'), id });
const anyClass = z.strictObject({ kind: z.literal('any-class') });
const owner = z.discriminatedUnion('kind', [raceOwner, classOwner, anyClass]);
const level = z.number().int().min(1).max(20);
const progressionValue = z.number().int().min(0).max(20);
const prerequisite = z.discriminatedUnion('kind', [
  minimumAbility, raceOwner, classOwner, anyClass,
  ...(['minimum-bab', 'minimum-character-level', 'minimum-caster-level'] as const)
    .map((kind) => z.strictObject({ kind: z.literal(kind), value: level })),
  z.strictObject({ kind: z.literal('minimum-class-level'), id, value: level }),
  z.strictObject({ kind: z.literal('skill-ranks'), id, value: level }),
  ...(['feat', 'class-feature', 'proficiency'] as const)
    .map((kind) => z.strictObject({ kind: z.literal(kind), id })),
  z.strictObject({ kind: z.literal('deity-domain'), id }),
  z.strictObject({ kind: z.literal('alignment-domain'), component: z.enum(['Lawful', 'Chaotic', 'Good', 'Evil']) }),
  z.strictObject({ kind: z.literal('special'), note: z.string().trim().min(1) }),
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
  ]),
  pool: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('feats'), category }),
    z.strictObject({ kind: z.literal('options') }),
    z.strictObject({ kind: z.literal('languages') }),
    z.strictObject({ kind: z.literal('ability-adjustments') }),
  ]),
  required: z.boolean(),
  trigger: trigger.optional(),
  prerequisites: z.array(prerequisite).optional(),
  allowRepeat: z.boolean().optional(),
  ignorePrerequisites: z.boolean().optional(),
});
const choiceOption = z.strictObject({
  ...entity,
  groupId: id,
  grantId: id.optional(),
  note: z.string().trim().min(1).optional(),
  prerequisites: z.array(prerequisite),
  effects: z.array(z.discriminatedUnion('kind', [abilityAdjustment.extend({ ability }), skillRanks, statModifier, skillModifier, skillFocus, grantFeat, proficiency])),
});

const race = z.strictObject({
  ...entity,
  ...descriptions,
  effects: z.array(z.discriminatedUnion('kind', [abilityAdjustment, extraFeat, skillRanks, statModifier, skillModifier, skillFocus, proficiency])),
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
  }).optional(),
  levels: z.array(classLevel).min(1).max(20)
    .refine((rows) => rows.every((row, index) => row.level === index + 1), 'Class levels must start at 1 and increase contiguously.'),
});
const characterClass = z.strictObject({
  ...entity,
  ...descriptions,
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
const feat = z.strictObject({
  ...entity,
  note: z.string().trim().min(1).optional(),
  category,
  prerequisites: z.array(prerequisite),
  effects: z.array(z.discriminatedUnion('kind', [statModifier, skillModifier, skillFocus, proficiency])),
  parameter: z.strictObject({ kind: z.enum(['skill', 'weapon', 'school']), baseId: id, target: id }).optional(),
});
const spell = z.strictObject({
  ...entity,
  school: z.string().trim().min(1),
  descriptors: z.array(z.string().trim().min(1)),
  levels: z.record(id, z.number().int().min(0).max(9)),
});
const spellGrantMap = z.record(id, z.record(z.string().regex(/^[1-9][0-9]?$/), id));
const alignment = z.enum(alignmentNames);
const deity = z.strictObject({
  ...entity,
  description: z.string().trim().min(1),
  alignment,
  domains: z.array(id).optional(),
  favoredWeapon: id.optional(),
  allowedAlignments: z.array(alignment).min(1)
    .refine((entries) => new Set(entries).size === entries.length, 'Alignments must be unique.'),
});
const language = z.strictObject({ ...entity, secret: z.boolean().optional() });
const manifest = z.strictObject({
  kind: z.literal('manifest'),
  ...entity,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  ruleset: z.literal('pf1e'),
  license: z.literal('OGL-1.0a'),
  sourceUrl: z.url(),
  book: z.string().trim().min(1).optional(),
});

export const documentSchema = z.discriminatedUnion('kind', [
  manifest,
  z.strictObject({ kind: z.literal('choice-groups'), entries: z.array(choiceGroup) }),
  z.strictObject({ kind: z.literal('choice-grants'), entries: z.array(choiceGrant) }),
  z.strictObject({ kind: z.literal('choice-options'), entries: z.array(choiceOption) }),
  z.strictObject({ kind: z.literal('races'), entries: z.array(race) }),
  z.strictObject({ kind: z.literal('classes'), entries: z.array(characterClass) }),
  z.strictObject({ kind: z.literal('skills'), entries: z.array(skill) }),
  z.strictObject({ kind: z.literal('feats'), entries: z.array(feat) }),
  z.strictObject({ kind: z.literal('deities'), entries: z.array(deity) }),
  z.strictObject({ kind: z.literal('languages'), entries: z.array(language) }),
  z.strictObject({ kind: z.literal('spells'), entries: z.array(spell) }),
  z.strictObject({ kind: z.literal('spell-grants'), domains: spellGrantMap, bloodlines: spellGrantMap }),
]);
