import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

type Result = ReturnType<typeof evaluateCharacter>;
/** Picks by character level: level 1 goes to the character, later levels to the advancement entry of that level. */
type PicksByLevel = Record<number, Record<string, string[]>>;

const scores = { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 14 };

function build(classId: string, level: number, picks: PicksByLevel = {}, changes: Partial<CharacterChoices> = {}): CharacterChoices {
  const entry = (at: number): AdvancementEntry => ({
    classId, hitDieResult: 1, skillRanks: {}, picks: picks[at] ?? {}, replacements: [],
  });
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
    baseScores: scores, picks: picks[1] ?? {},
    advancement: Array.from({ length: level - 1 }, (_, index) => entry(index + 2)), ...changes,
  };
}
const sheet = (classId: string, level: number, picks?: PicksByLevel, changes?: Partial<CharacterChoices>): Result =>
  evaluateCharacter(coreCatalog, build(classId, level, picks, changes));
const feature = (result: Result, id: string) => result.features.find((entry) => entry.id === id);
const conditional = (result: Result, target: string, vs: string) =>
  result.conditionals.find((entry) => entry.target === target && entry.vs === vs);
const skill = (result: Result, id: string) => result.skills.find((entry) => entry.id === id)!;

describe('domain powers (Requirement 2)', () => {
  const druid = sheet('druid', 4, { 1: { 'druid-bond:druid:1': ['druid-bond-fire'] } });

  it('shows the Fire bolt of a druid with the Fire nature bond', () => {
    const bolt = feature(druid, 'domain-fire-fire-bolt');
    expect(bolt).toBeDefined();
    expect(bolt!.uses).toBe('6/day');
    expect(bolt!.values).toContainEqual({ label: 'Damage', text: '1d6+2 fire' });
  });

  it('does not show domain powers the character lacks', () => {
    expect(feature(druid, 'domain-water-icicle')).toBeUndefined();
  });

  it('shows the Fire bolt of a cleric with the Fire domain', () => {
    const cleric = sheet('cleric', 1, { 1: { 'cleric-domain:cleric:1': ['cleric-domain-fire', 'cleric-domain-protection'] } });
    expect(feature(cleric, 'domain-fire-fire-bolt')!.uses).toBe('6/day');
    expect(feature(cleric, 'domain-fire-fire-bolt')!.values).toContainEqual({ label: 'Damage', text: '1d6 fire' });
  });

  it('adds the Protection resistance bonus to every save', () => {
    const plain = sheet('cleric', 5, { 1: { 'cleric-domain:cleric:1': ['cleric-domain-fire', 'cleric-domain-war'] } });
    const protected_ = sheet('cleric', 5, { 1: { 'cleric-domain:cleric:1': ['cleric-domain-fire', 'cleric-domain-protection'] } });
    for (const save of ['fort', 'ref', 'will'] as const) expect(protected_.stats[save]! - plain.stats[save]!).toBe(1 + 1);
  });
});

describe('weapon training (Requirement 5)', () => {
  const trained = sheet('fighter', 17, {
    5: { 'fighter-weapon-training:fighter:5': ['fighter-weapon-training-axes'] },
    9: { 'fighter-weapon-training:fighter:9': ['fighter-weapon-training-bows'] },
    13: { 'fighter-weapon-training:fighter:13': ['fighter-weapon-training-close'] },
    17: { 'fighter-weapon-training:fighter:17': ['fighter-weapon-training-crossbows'] },
  });

  it.each([['Axes', 4], ['Bows', 3], ['Close', 2], ['Crossbows', 1]])('gives %s +%i at fighter 17', (group, bonus) => {
    for (const target of ['attack', 'damage', 'cmb']) {
      expect(conditional(trained, target, `with ${group} weapons`)?.value, `${target} ${group}`).toBe(bonus);
    }
  });

  it('starts a group at +1 on the level it is picked', () => {
    const first = sheet('fighter', 5, { 5: { 'fighter-weapon-training:fighter:5': ['fighter-weapon-training-axes'] } });
    expect(conditional(first, 'attack', 'with Axes weapons')?.value).toBe(1);
  });
});

describe('favored enemy (Requirement 6)', () => {
  const ranger = sheet('ranger', 10, {
    1: { 'ranger-favored-enemy:ranger:1': ['ranger-favored-enemy-undead'] },
    5: { 'ranger-favored-enemy-increase:ranger:5': ['ranger-favored-enemy-increase-undead'] },
    10: { 'ranger-favored-enemy-increase:ranger:10': ['ranger-favored-enemy-increase-undead'] },
  });

  it('sums the base bonus and both increases into one group per target', () => {
    const targets = ['skill:bluff', 'skill:knowledge-arcana', 'skill:knowledge-religion', 'skill:perception', 'skill:sense-motive',
      'skill:survival', 'attack', 'damage'];
    for (const target of targets) expect(conditional(ranger, target, 'Undead'), target).toMatchObject({ value: 6 });
    expect(ranger.conditionals.filter(({ vs }) => vs === 'Undead').length).toBe(targets.length +
      coreCatalog.skills.filter(({ id }) => id.startsWith('knowledge-')).length - 2);
  });
});

describe('rage powers (Requirements 7 and 8)', () => {
  const rage = { activeStates: ['rage'] };
  const climber = { 6: { 'barbarian-rage-power:barbarian:6': ['barbarian-rage-power-raging-climber'] } };
  const withClimber = (changes: Partial<CharacterChoices>) => sheet('barbarian', 6, {
    2: { 'barbarian-rage-power:barbarian:2': ['barbarian-rage-power-scent'] },
    ...climber,
  }, changes);
  const withoutClimber = (changes: Partial<CharacterChoices>) => sheet('barbarian', 6, {
    2: { 'barbarian-rage-power:barbarian:2': ['barbarian-rage-power-scent'] },
    6: { 'barbarian-rage-power:barbarian:6': ['barbarian-rage-power-quick-reflexes'] },
  }, changes);

  it('adds the barbarian level to Climb only while raging', () => {
    expect(skill(withClimber(rage), 'climb').total! - skill(withoutClimber(rage), 'climb').total!).toBe(6);
    expect(skill(withClimber({}), 'climb').total).toBe(skill(withoutClimber({}), 'climb').total);
  });

  it('adds 5 feet of speed for each Swift Foot pick while raging', () => {
    const picks: PicksByLevel = {
      2: { 'barbarian-rage-power:barbarian:2': ['barbarian-rage-power-swift-foot'] },
      4: { 'barbarian-rage-power:barbarian:4': ['barbarian-rage-power-swift-foot-2'] },
    };
    expect(sheet('barbarian', 4, picks, rage).stats.speed).toBe(sheet('barbarian', 4, picks).stats.speed! + 10);
  });

  it('stacks three Increased Damage Reduction picks with the class damage reduction while raging', () => {
    const picks: PicksByLevel = {
      8: { 'barbarian-rage-power:barbarian:8': ['barbarian-rage-power-increased-damage-reduction'] },
      10: { 'barbarian-rage-power:barbarian:10': ['barbarian-rage-power-increased-damage-reduction-2'] },
      12: { 'barbarian-rage-power:barbarian:12': ['barbarian-rage-power-increased-damage-reduction-3'] },
    };
    expect(sheet('barbarian', 12, picks, rage).defenses.map(({ label }) => label)).toContain('DR 5/—');
    expect(sheet('barbarian', 12, picks).defenses.map(({ label }) => label)).toContain('DR 2/—');
  });
});
