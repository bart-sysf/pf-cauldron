import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { explain } from '../src/engine/explain';
import { evaluateScale } from '../src/engine/scale';
import { spendUse, spentUseCount } from '../src/engine/session';
import { coreCatalog } from './seeds';

const level = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: { heal: 1, acrobatics: 1 }, picks: {}, replacements: [], ...changes });
const run = (choices: CharacterChoices) => {
  const catalog = characterCatalog(coreCatalog, choices);
  return { catalog, result: evaluateCharacter(catalog, choices) };
};
const feature = (choices: CharacterChoices, id: string) => run(choices).result.features.find((entry) => entry.id === id);
const picksAt = (levels: Record<number, Record<string, string[]>>) => (_: unknown, index: number) => levels[index + 2] ?? {};

/** A human fighter with Improved Unarmed Strike, Str 15 and Wis 14 (16 with the human bonus), and a feat in each given slot of levels 2 and up. */
function fighter(count: number, slots: Record<number, Record<string, string[]>>, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    alignment: 'Lawful Neutral', baseScores: { str: 15, dex: 14, con: 14, int: 10, wis: 14, cha: 10 },
    skillRanks: { heal: 1, acrobatics: 1 }, picks: { 'human-adjustment': ['racial-wis'], 'level-one': ['improved-unarmed-strike'] },
    advancement: Array.from({ length: count - 1 }, (_, index) => level('fighter', { picks: picksAt(slots)(null, index) })), ...changes,
  };
}
const bonus = (at: number, feat: string) => ({ [at]: { [`fighter-bonus:fighter:${at}`]: [feat] } });
const feat = (at: number, id: string) => ({ [at]: { [`level-feat:character:${at}`]: [id] } });

describe('the monk formula in numbers', () => {
  const formula = { level: {}, otherLevels: { divisor: 4 }, classLevel: 'monk' };
  const uses = (levels: [string, number][]) => evaluateScale(formula, {
    level: levels[0]![1], totalLevel: levels.reduce((sum, [, count]) => sum + count, 0), modifiers: {} as never, classLevels: new Map(levels),
  });
  it.each([
    ['fighter 8', [['fighter', 8]], 2],
    ['monk 8', [['monk', 8]], 8],
    ['monk 5 and fighter 4', [['monk', 5], ['fighter', 4]], 6],
    ['fighter 3', [['fighter', 3]], 0],
  ] as [string, [string, number][], number][])('counts %s as %i', (_name, levels, expected) => {
    expect(uses(levels)).toBe(expected);
  });
});

describe('Elemental Fist and the other counters of the monk formula', () => {
  it('gives a fighter 8 two attempts and the counter shows the day count', () => {
    expect(feature(fighter(8, bonus(8, 'elemental-fist')), 'elemental-fist')).toMatchObject({ usesMax: 2, uses: '2/day' });
  });
  it('adds an attempt for each Elemental Fist style and spirit feat', () => {
    const choices = fighter(11, { ...bonus(8, 'elemental-fist'), ...feat(9, 'djinni-style'), ...feat(11, 'djinni-spirit') }, { baseScores: { str: 15, dex: 14, con: 15, int: 10, wis: 14, cha: 10 } });
    expect(feature(choices, 'elemental-fist')?.usesMax).toBe(2 + 1 + 1);
  });
  it('counts Perfect Strike and Punishing Kick the same way, with Wis for the Punishing Kick DC', () => {
    const choices = fighter(9, { ...bonus(8, 'perfect-strike'), ...feat(9, 'punishing-kick') });
    expect(feature(choices, 'perfect-strike')?.usesMax).toBe(2);
    expect(feature(choices, 'punishing-kick')).toMatchObject({ usesMax: 2, dc: 10 + 4 + 3 });
  });
  it('counts Touch of Serenity with Wis 18', () => {
    const choices = fighter(8, bonus(8, 'touch-of-serenity'), { baseScores: { str: 15, dex: 14, con: 14, int: 10, wis: 16, cha: 10 } });
    expect(feature(choices, 'touch-of-serenity')).toMatchObject({ usesMax: 2, dc: 10 + 4 + 4 });
  });
  it('explains the formula with the monk level and the other class levels', () => {
    const choices: CharacterChoices = { ...fighter(1, {}), classId: 'monk', favoredClassIds: ['monk'], picks: { 'human-adjustment': ['racial-wis'] },
      advancement: [...Array.from({ length: 4 }, () => level('monk')), ...Array.from({ length: 4 }, () => level('fighter'))] };
    const { catalog, result } = run(choices);
    const popup = explain({ catalog, choices, characterId: 'c', sheet: result.progression, combat: false }, 'feature:stunning-fist')!;
    const labels = popup.sections.flatMap(({ parts }) => parts.map(({ label, value }) => `${label} ${value}`));
    expect(labels).toEqual(expect.arrayContaining(['Monk level 5 5', 'Other class levels 1']));
  });
});

describe('Stunning Fist', () => {
  it('belongs to the feat: a fighter 8 has 2 attempts and the DC with half the character level', () => {
    expect(feature(fighter(8, bonus(8, 'stunning-fist')), 'stunning-fist')).toMatchObject({ usesMax: 2, uses: '2/day', dc: 10 + 4 + 3 });
  });
  it('gains an attempt from Mantis Style and Dragon Roar', () => {
    expect(feature(fighter(9, { ...bonus(8, 'stunning-fist'), ...feat(9, 'mantis-style') }), 'stunning-fist')?.usesMax).toBe(2 + 1);
    const roar = fighter(9, { ...feat(5, 'dragon-style'), ...bonus(8, 'stunning-fist'), ...feat(9, 'dragon-roar') });
    expect(feature(roar, 'stunning-fist')?.usesMax).toBe(2 + 1);
  });
  it('gives every extra attempt feat its feature modifier', () => {
    const gives = (id: string, target: string) => coreCatalog.feats.find((entry) => entry.id === id)!.effects
      .some((effect) => effect.kind === 'feature-modifier' && effect.features?.includes(target) && effect.uses === 1);
    for (const id of ['mantis-style', 'mantis-torment', 'dragon-roar']) expect(gives(id, 'stunning-fist')).toBe(true);
    for (const id of ['djinni-style', 'efreeti-style', 'marid-style', 'shaitan-style', 'djinni-spirit', 'efreeti-stance', 'marid-spirit', 'shaitan-skin']) {
      expect(gives(id, 'elemental-fist')).toBe(true);
    }
  });
  it('keeps a monk\'s number of attempts', () => {
    const monk: CharacterChoices = {
      ...fighter(8, {}), classId: 'monk', favoredClassIds: ['monk'], picks: { 'human-adjustment': ['racial-wis'] },
      advancement: Array.from({ length: 7 }, () => level('monk')),
    };
    expect(feature(monk, 'stunning-fist')).toMatchObject({ usesMax: 8, uses: '8/day' });
  });
  it('merges attempts a monk spent before the update into the feat counter', () => {
    const session = { ...emptySession(), spentUses: { 'monk-stunning-fist': 2 } };
    expect(spentUseCount(session, 'stunning-fist')).toBe(2);
    expect(spendUse(session, 'stunning-fist', 1, 9).spentUses).toEqual({ 'stunning-fist': 3 });
  });
});

describe('channel DCs and favored class options', () => {
  it('Sacred Conduit raises the cleric and the oracle channel DC by 1', () => {
    const cleric = (traits: string[]): CharacterChoices => ({
      ...fighter(1, {}), classId: 'cleric', favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
      picks: { 'human-adjustment': ['racial-cha'], 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-sun'], 'character-traits': traits },
    });
    expect(feature(cleric(['apg-trait-sacred-conduit']), 'cleric-channel-energy')?.dc).toBe(feature(cleric([]), 'cleric-channel-energy')!.dc! + 1);
    const oracle = (traits: string[]): CharacterChoices => ({
      ...fighter(1, {}), classId: 'oracle', favoredClassIds: ['oracle'],
      picks: {
        'oracle-mystery:oracle:1': ['oracle-mystery-life'], 'oracle-curse:oracle:1': ['oracle-curse-haunted'], 'oracle-energy:oracle:1': ['oracle-energy-cure'],
        'oracle-revelation:oracle:1': ['oracle-revelation-life-channel'], 'character-traits': traits,
      },
    });
    expect(feature(oracle(['apg-trait-sacred-conduit']), 'oracle-revelation-life-channel')?.dc).toBe(feature(oracle([]), 'oracle-revelation-life-channel')!.dc! + 1);
  });
  it('Gnome wizard 4 with four favored picks adds 2 uses to a school power', () => {
    const wizard = (favored: boolean): CharacterChoices => ({
      ...fighter(1, {}), raceId: 'gnome', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral',
      picks: { 'wizard-school:wizard:1': ['wizard-school-evocation'], ...(favored ? { 'favored-benefit': ['apg-favored-gnome-wizard'] } : {}) },
      advancement: Array.from({ length: 3 }, () => level('wizard', favored ? { favoredBenefit: 'apg-favored-gnome-wizard' } : {})),
    });
    const power = (choices: CharacterChoices) => feature(choices, 'school-evocation-force-missile')!.usesMax!;
    expect(power(wizard(true))).toBe(power(wizard(false)) + 2);
  });
  it('Human cavalier 8 with eight favored picks gains +2 on saves against fear, and level 4 with four picks gains nothing', () => {
    const cavalier = (count: number, favored = true): CharacterChoices => ({
      ...fighter(1, {}), classId: 'cavalier', favoredClassIds: ['cavalier'], alignment: 'Lawful Good',
      picks: { 'human-adjustment': ['racial-cha'], 'favored-benefit': [favored ? 'apg-favored-human-cavalier' : 'favored-hp'], 'cavalier-order:cavalier:1': ['cavalier-order-cockatrice'] },
      advancement: Array.from({ length: count - 1 }, () => level('cavalier', favored ? { favoredBenefit: 'apg-favored-human-cavalier' } : {})),
    });
    const fear = (choices: CharacterChoices) => run(choices).result.conditionals.filter(({ target, vs }) => target === 'saves' && vs === 'against fear')
      .reduce((sum, { value }) => sum + value, 0);
    expect(fear(cavalier(8))).toBe(fear(cavalier(8, false)) + 2);
    expect(fear(cavalier(4))).toBe(fear(cavalier(4, false)));
  });
});
