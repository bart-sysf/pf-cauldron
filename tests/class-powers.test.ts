import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import type { CharacterChoices } from '../src/engine/character';
import {
  bonus, conditional, damage, dice, duration, expectRows, feature, half, halfMin, type PicksByLevel,
  type Result, roundsOfLevel, row, type Row, sheet, skill, step, tableLevels,
} from './class-powers';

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

describe('favored terrain', () => {
  it('names the terrain in lowercase on the conditional line', () => {
    const ranger = sheet('ranger', 3, { 3: { 'ranger-favored-terrain:ranger:3': ['ranger-favored-terrain-cold'] } });
    expect(conditional(ranger, 'initiative', 'in cold terrain')?.value).toBe(2);
    expect(conditional(ranger, 'skill:stealth', 'in cold terrain')?.value).toBe(2);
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

// Intelligence 14 (+2): 3 + Int = 5 uses per day.
const intDays = () => '5/day';
const school = (s: string, slug: string, from: number, rest: Omit<Row, 'id' | 'from'> = {}) => row(`school-${s}-${slug}`, from, rest);
const intTouch = (s: string, slug: string, values?: Row['values']) => school(s, slug, 1, { uses: intDays, values });
const schoolRows: Record<string, Row[]> = {
  abjuration: [school('abjuration', 'resistance', 1, { values: { Resistance: (level) => level >= 20 ? 'Immune' : level >= 11 ? '10' : '5' } }),
    intTouch('abjuration', 'protective-ward', { 'Deflection bonus': bonus((level) => 1 + Math.floor(level / 5)), Duration: () => '2 rounds' }),
    school('abjuration', 'energy-absorption', 6, { uses: (level) => `${3 * level} points` })],
  conjuration: [school('conjuration', 'summoners-charm', 1, { values: { 'Extra duration': (level) => `${halfMin(level)} rounds` } }),
    intTouch('conjuration', 'acid-dart', damage('acid')),
    school('conjuration', 'dimensional-steps', 8, { uses: (level) => `${30 * level} ft/day` })],
  divination: [school('divination', 'forewarned', 1, { values: { 'Initiative bonus': bonus(halfMin) } }),
    intTouch('divination', 'diviners-fortune', { Bonus: bonus(halfMin, 'insight') }), school('divination', 'scrying-adept', 8)],
  enchantment: [school('enchantment', 'enchanting-smile', 1, { values: { 'Skill bonus': bonus((level) => 2 + Math.floor(level / 5)) } }),
    intTouch('enchantment', 'dazing-touch', { 'Maximum Hit Dice': (level) => String(level) }),
    school('enchantment', 'aura-of-despair', 8, { uses: roundsOfLevel })],
  evocation: [school('evocation', 'intense-spells', 1, { values: { 'Damage bonus': bonus(halfMin) } }),
    intTouch('evocation', 'force-missile', { Damage: (level) => dice(1, 4, halfMin(level), 'force') }),
    school('evocation', 'elemental-wall', 8, { uses: roundsOfLevel })],
  illusion: [school('illusion', 'extended-illusions', 1, { values: { 'Extra duration': (level) => `${halfMin(level)} rounds` } }),
    intTouch('illusion', 'blinding-ray'), school('illusion', 'invisibility-field', 8, { uses: roundsOfLevel })],
  necromancy: [school('necromancy', 'power-over-undead', 1, { uses: () => '5/day', dc: (level) => 12 + half(level) }),
    intTouch('necromancy', 'grave-touch', duration(halfMin)),
    school('necromancy', 'life-sight', 8, { uses: roundsOfLevel, values: { Blindsight: (level) => `${step([[8, 10], [12, 20], [16, 30], [20, 40]], level)} ft` } })],
  transmutation: [school('transmutation', 'physical-enhancement', 1, { values: { 'Enhancement bonus': bonus((level) => 1 + Math.floor(level / 5)) } }),
    intTouch('transmutation', 'telekinetic-fist', { Damage: (level) => dice(1, 4, half(level), 'bludgeoning') }),
    school('transmutation', 'change-shape', 8, { uses: roundsOfLevel })],
  universalist: [intTouch('universalist', 'hand-of-the-apprentice'),
    school('universalist', 'metamagic-mastery', 8, { uses: (level) => `${1 + Math.floor((level - 8) / 2)}/day` })],
};

describe.each(Object.entries(schoolRows))('school %s', (name, rows) => {
  it.each(tableLevels)('wizard level %i', (level) => {
    const result = sheet('wizard', level, { 1: { 'wizard-school:wizard:1': [`wizard-school-${name}`] } });
    expectRows(result, rows, level);
    expect(result.features.filter(({ id }) => id.startsWith('school-') && !id.startsWith(`school-${name}-`))).toEqual([]);
  });
});

describe('applied numbers', () => {
  const labels = (result: Result) => result.defenses.map(({ label }) => label);
  const red = (level: number) => sheet('sorcerer', level, { 1: {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-draconic'], 'sorcerer-dragon-ancestry:sorcerer:1': ['sorcerer-dragon-ancestry-red'],
  } });

  it.each([[1, undefined], [3, 'Resist fire 5'], [9, 'Resist fire 10'], [19, 'Resist fire 10'], [20, 'Immune: fire']])(
    'gives a red dragon sorcerer %i the fire defense %s', (level, expected) => {
      const fire = labels(red(level)).filter((label) => /fire/.test(label));
      expect(fire).toEqual(expected ? [expected] : []);
    });

  it.each([[1, 10], [3, 11], [9, 12], [15, 14]])('adds the Draconic natural armor at level %i', (level, ac) => {
    expect(red(level).stats.ac).toBe(ac + 2);
  });

  it('gives an elemental fire sorcerer the elemental movement at 15', () => {
    const fire = (level: number) => sheet('sorcerer', level, { 1: {
      'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-elemental'], 'sorcerer-element:sorcerer:1': ['sorcerer-element-fire'],
    } });
    expect(fire(15).stats.speed).toBe(fire(14).stats.speed! + 30);
    expect(labels(fire(3))).toContain('Resist fire 10');
    expect(labels(fire(9))).toContain('Resist fire 20');
  });

  it('adds the abyssal inherent Strength bonus', () => {
    const abyssal = (level: number) => sheet('sorcerer', level, { 1: { 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-abyssal'] } });
    const gain = (level: number) => abyssal(level).currentAbilities.str.score! - abyssal(level).abilities.str.score!;
    expect(gain(9)).toBe(2);
    expect(gain(17)).toBe(6);
    expect(abyssal(8).currentAbilities.str.score).toBe(abyssal(8).abilities.str.score);
  });

  it('lists the destined luck bonus as a conditional on saves and AC', () => {
    const destined = sheet('sorcerer', 7, { 1: { 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-destined'] } });
    const vs = 'during surprise rounds and when unaware';
    expect(conditional(destined, 'saves', vs)?.value).toBe(2);
    expect(conditional(destined, 'ac', vs)?.value).toBe(2);
  });

  it('adds the Forewarned and Enchanting smile bonuses', () => {
    const plain = sheet('wizard', 10, { 1: { 'wizard-school:wizard:1': ['wizard-school-universalist'] } });
    const diviner = sheet('wizard', 10, { 1: { 'wizard-school:wizard:1': ['wizard-school-divination'] } });
    const charmer = sheet('wizard', 10, { 1: { 'wizard-school:wizard:1': ['wizard-school-enchantment'] } });
    expect(diviner.stats.initiative! - plain.stats.initiative!).toBe(5);
    for (const id of ['bluff', 'diplomacy', 'intimidate']) expect(skill(charmer, id).total! - skill(plain, id).total!).toBe(4);
    expect(skill(charmer, 'stealth').total).toBe(skill(plain, 'stealth').total);
  });

  it('gives the Travel domain +10 speed', () => {
    const travel = sheet('cleric', 8, { 1: { 'cleric-domain:cleric:1': ['cleric-domain-travel', 'cleric-domain-war'] } });
    const war = sheet('cleric', 8, { 1: { 'cleric-domain:cleric:1': ['cleric-domain-war', 'cleric-domain-law'] } }, { alignment: 'Lawful Neutral' });
    expect(travel.stats.speed! - war.stats.speed!).toBe(10);
  });
});
