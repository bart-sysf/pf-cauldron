import { z } from 'zod';
import type { HomebrewSource } from '../engine/homebrew';

// The page's script policy allows no generated code, so Zod must not try it in the browser.
if (typeof window !== 'undefined') z.config({ jitless: true });

const id = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const hbId = z.string().regex(/^hb-[a-z0-9]{10}$/);
const ability = z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']);
export const bonusTypes = [
  'untyped', 'dodge', 'morale', 'enhancement', 'deflection', 'natural', 'racial', 'insight', 'luck', 'sacred',
  'profane', 'competence', 'resistance', 'inherent', 'circumstance', 'size', 'armor', 'shield', 'natural-enhancement', 'alchemical',
] as const;
export const statTargets = [
  'hp', 'initiative', 'ac', 'fort', 'ref', 'will', 'saves', 'attack', 'melee', 'ranged', 'damage', 'cmb', 'cmd', 'speed',
] as const;
const slot = z.enum(['belt', 'body', 'chest', 'eyes', 'feet', 'hands', 'head', 'headband', 'neck', 'ring', 'shoulders', 'wrists']);
const bonusType = z.enum(bonusTypes);
const nonZero = (limit: number) => z.number().int().min(-limit).max(limit).refine((value) => value !== 0, 'Enter a value other than 0.');
const vs = z.string().trim().min(1).max(40).optional();

const effect = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('stat-modifier'), stat: z.enum(statTargets), value: nonZero(20), bonusType, vs }),
  z.strictObject({ kind: z.literal('skill-modifier'), skill: id, value: nonZero(20), bonusType, vs }),
  z.strictObject({ kind: z.literal('ability-bonus'), ability, value: nonZero(10), bonusType }),
  z.strictObject({ kind: z.literal('extra-choice'), grant: id, count: z.number().int().min(1).max(3) }),
  z.strictObject({ kind: z.literal('class-skill'), skill: id }),
  z.strictObject({ kind: z.literal('language'), id }),
  z.strictObject({ kind: z.literal('grant-feat'), id }),
  z.strictObject({ kind: z.literal('proficiency'), id }),
  z.strictObject({
    kind: z.literal('defense'), defense: z.enum(['dr', 'resist', 'immunity', 'sr', 'sense', 'movement']),
    label: z.string().trim().min(1).max(40), value: z.number().int().min(1).max(100).optional(),
  }),
]);

const base = {
  id: hbId,
  name: z.string().trim().min(1).max(60),
  description: z.string().max(1000),
  effects: z.array(effect).max(8),
};
const entry = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base, kind: z.literal('item'), slot: z.union([slot, z.literal('none')]),
    price: z.number().int().min(0).max(100_000_000),
    weight: z.number().min(0).max(1000).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, 'Use at most two decimals.'),
  }),
  z.strictObject({ ...base, kind: z.literal('boon'), usesPerDay: z.number().int().min(1).max(20).optional() }),
]);

function unique<T extends { id: string }>(list: T[], context: z.RefinementCtx, label: string) {
  const seen = new Set<string>();
  list.forEach((item, index) => {
    if (seen.has(item.id)) context.addIssue({ code: 'custom', path: [index, 'id'], message: `Duplicate ${label} id ${item.id}.` });
    seen.add(item.id);
  });
}

export const homebrewSourceSchema = z.strictObject({
  id: hbId,
  name: z.string().trim().min(1).max(60),
  updatedAt: z.string().min(1).max(40),
  entries: z.array(entry).max(100).superRefine((list, context) => unique(list, context, 'entry')),
});
export const homebrewSourcesSchema = z.array(homebrewSourceSchema).max(20)
  .superRefine((list, context) => unique(list, context, 'source'));
export const homebrewExportSchema = z.strictObject({
  format: z.literal('cauldron-homebrew'),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  appVersion: z.string(),
  source: homebrewSourceSchema,
});

export const homebrewByteLimit = 100_000;
export const homebrewBytes = (sources: HomebrewSource[]) => new TextEncoder().encode(JSON.stringify(sources)).length;
