import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const levels = [1, 2, 3, 5, 10, 20];
/** Every ability is 14 (+2), so each ability term in a formula adds 2. */
const mod = 2;
const half = (level: number) => Math.floor(level / 2);
const table = (rows: [number, number][], level: number) => rows.filter(([at]) => at <= level).at(-1)?.[1];

function sheet(classId: string, level: number) {
  const choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 },
    advancement: Array.from({ length: level - 1 }, () => ({
      classId, hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [],
    })),
  };
  return evaluateCharacter(coreCatalog, choices).features;
}
const value = (features: ReturnType<typeof sheet>, id: string, label: string) =>
  features.find((feature) => feature.id === id)?.values.find((entry) => entry.label === label)?.text;

interface Row { classId: string; id: string; from: number; uses?: (level: number) => string | undefined; dc?: (level: number) => number; values?: Record<string, (level: number) => string | undefined> }
const dc = (level: number) => 10 + half(level) + mod;
const dice = (count: number) => count ? `${count}d6` : undefined;
const signed = (amount: number) => `+${amount}`;

const rows: Row[] = [
  { classId: 'barbarian', id: 'barbarian-rage', from: 1, uses: (level) => `${2 + 2 * level + mod} rounds/day` },
  { classId: 'bard', id: 'bard-bardic-performance', from: 1, uses: (level) => `${2 + 2 * level + mod} rounds/day`,
    values: { 'Start action': (level) => level >= 13 ? 'Swift' : level >= 7 ? 'Move' : 'Standard' } },
  { classId: 'bard', id: 'bard-fascinate', from: 1, dc, values: { Targets: (level) => String(1 + Math.floor((level - 1) / 3)) } },
  { classId: 'bard', id: 'bard-inspire-courage', from: 1, values: { Bonus: (level) => signed(table([[1, 1], [5, 2], [11, 3], [17, 4]], level)!) } },
  { classId: 'bard', id: 'bard-inspire-competence', from: 3, values: { Bonus: (level) => signed(table([[3, 2], [7, 3], [11, 4], [15, 5], [19, 6]], level)!) } },
  { classId: 'bard', id: 'bard-lore-master', from: 5, uses: (level) => `${table([[5, 1], [11, 2], [17, 3]], level)}/day` },
  { classId: 'bard', id: 'bard-inspire-greatness', from: 9, values: { Targets: (level) => String(1 + Math.floor((level - 9) / 3)) } },
  { classId: 'cleric', id: 'cleric-channel-energy', from: 1, uses: () => `${3 + mod}/day`, dc,
    values: { 'Damage or healing': (level) => `${Math.floor((level + 1) / 2)}d6` } },
  { classId: 'druid', id: 'druid-wild-empathy', from: 1, values: { Check: (level) => signed(level + mod) } },
  { classId: 'druid', id: 'druid-wild-shape', from: 4,
    uses: (level) => level >= 20 ? 'At will' : `${table([[4, 1], [6, 2], [8, 3], [10, 4], [12, 5], [14, 6], [16, 7], [18, 8]], level)}/day`,
    values: { Duration: (level) => `${level} hours` } },
  { classId: 'fighter', id: 'fighter-armor-training', from: 3, values: { Adjustment: (level) => String(table([[3, 1], [7, 2], [11, 3], [15, 4]], level)) } },
  { classId: 'monk', id: 'monk-stunning-fist', from: 1, uses: (level) => `${level}/day`, dc },
  { classId: 'monk', id: 'monk-ki-pool', from: 4, uses: (level) => `${half(level) + mod} points` },
  { classId: 'monk', id: 'monk-unarmed-strike', from: 1,
    values: { 'Unarmed damage': (level) => ['1d6', '1d8', '1d10', '2d6', '2d8', '2d10'][[1, 4, 8, 12, 16, 20].filter((at) => at <= level).length - 1] } },
  { classId: 'monk', id: 'monk-quivering-palm', from: 15, uses: () => '1/day', dc },
  { classId: 'paladin', id: 'paladin-smite-evil', from: 1, uses: (level) => `${Math.floor((level + 2) / 3)}/day`,
    values: { 'Attack bonus': () => signed(mod), 'Damage bonus': (level) => signed(level) } },
  { classId: 'paladin', id: 'paladin-lay-on-hands', from: 2, uses: (level) => `${half(level) + mod}/day`, values: { Healing: (level) => dice(half(level)) } },
  { classId: 'paladin', id: 'paladin-divine-bond', from: 5, uses: (level) => `${table([[5, 1], [9, 2], [13, 3], [17, 4]], level)}/day`,
    values: { 'Weapon bonus': (level) => signed(table([[5, 1], [8, 2], [11, 3], [14, 4], [17, 5], [20, 6]], level)!) } },
  { classId: 'ranger', id: 'ranger-wild-empathy', from: 1, values: { Check: (level) => signed(level + mod) } },
  { classId: 'ranger', id: 'ranger-master-hunter', from: 20, dc },
  { classId: 'rogue', id: 'rogue-sneak-attack', from: 1, values: { 'Extra damage': (level) => `${Math.floor((level + 1) / 2)}d6` } },
  { classId: 'rogue', id: 'rogue-master-strike', from: 20, dc },
];

describe.each(rows)('$id', (row) => {
  it.each(levels)('level %i', (level) => {
    const features = sheet(row.classId, level);
    const view = features.find(({ id }) => id === row.id);
    if (level < row.from) {
      expect(view).toBeUndefined();
      return;
    }
    expect(view).toBeDefined();
    if (row.uses) expect(view!.uses).toBe(row.uses(level));
    if (row.dc) expect(view!.dc).toBe(row.dc(level));
    for (const [label, expected] of Object.entries(row.values ?? {})) expect(value(features, row.id, label)).toBe(expected(level));
  });
});

describe('scaled effects', () => {
  const stat = (classId: string, level: number) => evaluateCharacter(coreCatalog, {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 14 },
    advancement: Array.from({ length: level - 1 }, () => ({ classId, hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [] })),
  });

  it.each(levels)('gives the barbarian damage reduction table at level %i', (level) => {
    const expected = table([[7, 1], [10, 2], [13, 3], [16, 4], [19, 5]], level);
    expect(stat('barbarian', level).defenses.map(({ label }) => label)).toEqual(expected ? [`DR ${expected}/—`] : []);
  });

  it.each(levels)('gives the monk fast movement table at level %i', (level) => {
    expect(stat('monk', level).stats.speed).toBe(30 + (table([[3, 10], [6, 20], [9, 30], [12, 40], [15, 50], [18, 60]], level) ?? 0));
  });

  it.each(levels)('gives the fighter bravery table at level %i', (level) => {
    const expected = table([[2, 1], [6, 2], [10, 3], [14, 4], [18, 5]], level);
    const bravery = stat('fighter', level).conditionals.find(({ vs }) => vs === 'fear');
    expect(bravery?.value).toBe(expected);
  });

  it.each(levels)('adds the paladin Charisma bonus to saves from level 2 (level %i)', (level) => {
    const result = stat('paladin', level);
    const withoutGrace = 2 + Math.floor(level / 2) + 0;
    expect(result.stats.fort).toBe(withoutGrace + (level >= 2 ? 2 : 0));
  });

  it.each(levels)('adds the rogue trap sense table at level %i', (level) => {
    const expected = level >= 3 ? Math.floor(level / 3) : undefined;
    expect(stat('rogue', level).conditionals.find(({ vs }) => vs === 'traps')?.value).toBe(expected);
  });
});
