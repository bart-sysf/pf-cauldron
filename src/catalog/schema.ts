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
const prerequisite = z.discriminatedUnion('kind', [minimumAbility, raceOwner, classOwner, anyClass]);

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
});
const choiceOption = z.strictObject({
  ...entity,
  groupId: id,
  grantId: id.optional(),
  note: z.string().trim().min(1).optional(),
  prerequisites: z.array(prerequisite),
  effects: z.array(z.discriminatedUnion('kind', [abilityAdjustment.extend({ ability }), skillRanks, statModifier])).min(1),
});

const race = z.strictObject({
  ...entity,
  ...descriptions,
  effects: z.array(z.discriminatedUnion('kind', [abilityAdjustment, extraFeat, skillRanks, statModifier])),
  languages: z.array(id),
  bonusLanguages: z.array(id),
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
  effects: z.array(z.discriminatedUnion('kind', [extraFeat, skillRanks, statModifier])),
});
const skill = z.strictObject({ ...entity, ability, trainedOnly: z.boolean() });
const feat = z.strictObject({
  ...entity,
  note: z.string().trim().min(1).optional(),
  category,
  prerequisites: z.array(prerequisite),
  effects: z.array(statModifier),
});
const alignment = z.enum(alignmentNames);
const deity = z.strictObject({
  ...entity,
  description: z.string().trim().min(1),
  alignment,
  allowedAlignments: z.array(alignment).min(1)
    .refine((entries) => new Set(entries).size === entries.length, 'Alignments must be unique.'),
});
const language = z.strictObject(entity);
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
]);
