import { describe, expect, it } from 'vitest';
import {
  bonus, damage, dice, duration, expectRows, half, halfMin, roundsOfLevel, row, type Row, sheet, step, tableLevels,
} from './class-powers';

// Charisma 14 (+2) and Intelligence 14 (+2): 3 + 2 = 5 uses per day.
const chaDays = () => '5/day';
const chaDc = (level: number) => 12 + half(level);
const breath = (suffix: string): Row['values'] => ({ Damage: (level) => `${level}d6 ${suffix}` });
const nine = (level: number) => `${step([[9, 1], [17, 2], [20, 3]], level)}/day`;
const claws = (level: number) => (level >= 7 ? '1d6' : '1d4');
const clawsRow = (b: string, special: string): Row => row(`bloodline-${b}-claws`, 1, {
  uses: () => '5 rounds/day',
  values: { 'Claw damage': claws, Special: (level) => level >= 11 ? `Magic, +1d6 ${special}` : level >= 5 ? 'Magic' : undefined },
});
const arcana = (b: string) => row(`bloodline-${b}-arcana`, 1);
const touchB = (b: string, slug: string, values?: Row['values']) => row(`bloodline-${b}-${slug}`, 1, { uses: chaDays, values });
const at = (b: string, slug: string, from: number, rest: Omit<Row, 'id' | 'from'> = {}) => row(`bloodline-${b}-${slug}`, from, rest);

const bloodlineRows: Record<string, Row[]> = {
  aberrant: [arcana('aberrant'), touchB('aberrant', 'acidic-ray', damage('acid')),
    at('aberrant', 'long-limbs', 3, { values: { 'Extra reach': (level) => `${step([[3, 5], [11, 10], [17, 15]], level)} ft` } }),
    at('aberrant', 'unusual-anatomy', 9, { values: { 'Chance to ignore': (level) => level >= 13 ? '50%' : '25%' } }),
    at('aberrant', 'alien-resistance', 15), at('aberrant', 'aberrant-form', 20)],
  abyssal: [arcana('abyssal'), clawsRow('abyssal', 'fire'), at('abyssal', 'demon-resistances', 3), at('abyssal', 'strength-of-the-abyss', 9),
    at('abyssal', 'added-summonings', 15), at('abyssal', 'demonic-might', 20)],
  arcane: [arcana('arcane'), at('arcane', 'arcane-bond', 1),
    at('arcane', 'metamagic-adept', 3, { uses: (level) => `${1 + Math.floor((level - 3) / 4)}/day` }),
    at('arcane', 'new-arcana', 9), at('arcane', 'school-power', 15), at('arcane', 'arcane-apotheosis', 20)],
  celestial: [arcana('celestial'), touchB('celestial', 'heavenly-fire', { Damage: (level) => dice(1, 4, half(level), 'divine') }),
    at('celestial', 'celestial-resistances', 3), at('celestial', 'wings-of-heaven', 9, { uses: (level) => `${level} minutes/day` }),
    at('celestial', 'conviction', 15, { uses: () => '1/day' }), at('celestial', 'ascension', 20)],
  destined: [arcana('destined'), touchB('destined', 'touch-of-destiny', { Bonus: bonus(halfMin, 'insight') }),
    at('destined', 'fated', 3, { values: { 'Luck bonus': bonus((level) => step([[3, 1], [7, 2], [11, 3], [15, 4], [19, 5]], level)!) } }),
    at('destined', 'it-was-meant-to-be', 9, { uses: (level) => `${step([[9, 1], [17, 2]], level)}/day` }),
    at('destined', 'within-reach', 15, { uses: () => '1/day' }), at('destined', 'destiny-realized', 20)],
  draconic: [arcana('draconic'), clawsRow('draconic', 'of your energy'),
    at('draconic', 'dragon-resistances', 3, { values: { 'Natural armor': bonus((level) => step([[3, 1], [9, 2], [15, 4]], level)!) } }),
    at('draconic', 'breath-weapon', 9, { uses: nine, dc: chaDc, values: breath('of your energy') }),
    at('draconic', 'wings', 15), at('draconic', 'power-of-wyrms', 20)],
  elemental: [arcana('elemental'), touchB('elemental', 'elemental-ray', damage('of your energy')), at('elemental', 'elemental-resistance', 3),
    at('elemental', 'elemental-blast', 9, { uses: nine, dc: chaDc, values: breath('of your energy') }),
    at('elemental', 'elemental-movement', 15), at('elemental', 'elemental-body', 20)],
  fey: [arcana('fey'), touchB('fey', 'laughing-touch'), at('fey', 'woodland-stride', 3),
    at('fey', 'fleeting-glance', 9, { uses: roundsOfLevel }), at('fey', 'fey-magic', 15), at('fey', 'soul-of-the-fey', 20)],
  infernal: [arcana('infernal'), touchB('infernal', 'corrupting-touch', duration(halfMin)), at('infernal', 'infernal-resistances', 3),
    at('infernal', 'hellfire', 9, { uses: nine, dc: chaDc, values: breath('fire') }),
    at('infernal', 'on-dark-wings', 15), at('infernal', 'power-of-the-pit', 20)],
  undead: [arcana('undead'), touchB('undead', 'grave-touch', duration(halfMin)), at('undead', 'deaths-gift', 3),
    at('undead', 'grasp-of-the-dead', 9, { uses: nine, dc: chaDc, values: breath('slashing') }),
    at('undead', 'incorporeal-form', 15, { uses: () => '1/day', values: { Duration: (level) => `${level} rounds` } }),
    at('undead', 'one-of-us', 20)],
};

describe.each(Object.entries(bloodlineRows))('bloodline %s', (bloodline, rows) => {
  it.each(tableLevels)('sorcerer level %i', (level) => {
    const result = sheet('sorcerer', level, { 1: {
      'sorcerer-bloodline:sorcerer:1': [`sorcerer-bloodline-${bloodline}`],
      ...(bloodline === 'draconic' ? { 'sorcerer-dragon-ancestry:sorcerer:1': ['sorcerer-dragon-ancestry-red'] } : {}),
      ...(bloodline === 'elemental' ? { 'sorcerer-element:sorcerer:1': ['sorcerer-element-fire'] } : {}),
      ...(bloodline === 'arcane' ? { 'sorcerer-arcane-class-skill:sorcerer:1': ['sorcerer-arcane-class-skill-religion'] } : {}),
    } });
    expectRows(result, rows, level);
    expect(result.features.filter(({ id }) => id.startsWith('bloodline-') && !id.startsWith(`bloodline-${bloodline}-`))).toEqual([]);
  });
});
