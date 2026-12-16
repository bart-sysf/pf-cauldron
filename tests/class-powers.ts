import { expect } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

// Shared by the class-powers*.test.ts files. Vitest gives a whole file to one worker, so the tables are split over files.

export type Result = ReturnType<typeof evaluateCharacter>;
/** Picks by character level: level 1 goes to the character, later levels to the advancement entry of that level. */
export type PicksByLevel = Record<number, Record<string, string[]>>;

export const scores = { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 14 };

export function build(classId: string, level: number, picks: PicksByLevel = {}, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  const entry = (at: number): AdvancementEntry => ({
    classId, hitDieResult: 1, skillRanks: {}, picks: picks[at] ?? {}, replacements: [],
  });
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: scores, picks: picks[1] ?? {},
    advancement: Array.from({ length: level - 1 }, (_, index) => entry(index + 2)), ...changes,
  };
}
export const sheet = (classId: string, level: number, picks?: PicksByLevel, changes?: Partial<CharacterChoices>): Result =>
  evaluateCharacter(coreCatalog, build(classId, level, picks, changes));
export const feature = (result: Result, id: string) => result.features.find((entry) => entry.id === id);
export const conditional = (result: Result, target: string, vs: string) =>
  result.conditionals.find((entry) => entry.target === target && entry.vs === vs);
export const skill = (result: Result, id: string) => result.skills.find((entry) => entry.id === id)!;

// Table-driven checks. The expected values are written from the rules appendix, not read back from the data.
export const tableLevels = [1, 3, 6, 8, 9, 12, 15, 20];
export const half = (level: number) => Math.floor(level / 2);
export const halfMin = (level: number) => Math.max(1, half(level));
export const signed = (amount: number) => `+${amount}`;
export const step = (rows: [number, number][], level: number) => rows.filter(([at]) => at <= level).at(-1)?.[1];
/** `1d6` plus a bonus that only shows when it is not zero. */
export const dice = (count: number, sides: number, bonus: number, suffix = '') => `${count}d${sides}${bonus ? signed(bonus) : ''}${suffix ? ` ${suffix}` : ''}`;
export const perFour = (level: number) => `${Math.floor((level - 4) / 4)}/day`;

export interface Row {
  id: string; from: number;
  uses?: (level: number) => string; dc?: (level: number) => number;
  values?: Record<string, (level: number) => string | undefined>;
}
export const row = (id: string, from: number, rest: Omit<Row, 'id' | 'from'> = {}): Row => ({ id, from, ...rest });

export function expectRows(result: Result, rows: Row[], level: number) {
  for (const { id, from, uses, dc, values } of rows) {
    const view = feature(result, id);
    if (level < from) {
      expect(view, `${id} before level ${from}`).toBeUndefined();
      continue;
    }
    expect(view, `${id} at level ${level}`).toBeDefined();
    if (uses) expect(view!.uses, `${id} uses at ${level}`).toBe(uses(level));
    if (dc) expect(view!.dc, `${id} DC at ${level}`).toBe(dc(level));
    for (const [label, expected] of Object.entries(values ?? {})) {
      expect(view!.values.find((entry) => entry.label === label)?.text, `${id} ${label} at ${level}`).toBe(expected(level));
    }
  }
}

// Wisdom 16 (+3): 3 + Wis = 6 uses per day, DC 10 + L/2 + 3.
export const wisDays = () => '6/day';
export const wisDc = (level: number) => 13 + half(level);
export const roundsOfLevel = (level: number) => `${level} rounds/day`;
export const damage = (suffix: string) => ({ Damage: (level: number) => dice(1, 6, half(level), suffix) });
export const duration = (rounds: (level: number) => number) => ({ Duration: (level: number) => `${rounds(level)} rounds` });
export const bonus = (amount: (level: number) => number, suffix = '') => (level: number) => `${signed(amount(level))}${suffix ? ` ${suffix}` : ''}`;
export const touch = (slug: string, values?: Row['values']) => row(`domain-${slug}`, 1, { uses: wisDays, values });
export const day8 = (slug: string, values?: Row['values']) => row(`domain-${slug}`, 8, { uses: perFour, values });
export const rounds8 = (slug: string, extra: Partial<Row> = {}) => row(`domain-${slug}`, 8, { uses: roundsOfLevel, ...extra });

const alignments: Record<string, string> = { chaos: 'Chaotic Neutral', evil: 'Neutral Evil', good: 'Neutral Good', law: 'Lawful Neutral' };
export const druidDomains = ['air', 'animal', 'earth', 'fire', 'plant', 'water', 'weather'];

/** A cleric with one domain shows that domain's powers and no others. */
export function expectClericDomain(domain: string, rows: Row[], level: number) {
  const result = sheet('cleric', level, { 1: { 'cleric-domain:cleric:1': [`cleric-domain-${domain}`] } },
    { deityId: '', divineConcept: 'Nature', alignment: alignments[domain] ?? 'Neutral' });
  expectRows(result, rows, level);
  // Powers of other domains never show up.
  expect(result.features.filter(({ id }) => id.startsWith('domain-') && !id.startsWith(`domain-${domain}-`))).toEqual([]);
}
export function expectDruidDomain(domain: string, rows: Row[], level: number) {
  expectRows(sheet('druid', level, { 1: { 'druid-bond:druid:1': [`druid-bond-${domain}`] } }), rows, level);
}
