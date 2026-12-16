import { describe, it } from 'vitest';
import {
  bonus, damage, day8, dice, druidDomains, duration, expectClericDomain, expectDruidDomain,
  half, halfMin, rounds8, roundsOfLevel, row, type Row, step, tableLevels, touch, wisDc,
} from './class-powers';

const domainRows: Record<string, Row[]> = {
  glory: [row('domain-glory-channel-bonus', 1), touch('glory-touch-of-glory', { Bonus: bonus((level) => level) }),
    rounds8('glory-divine-presence', { dc: wisDc })],
  good: [touch('good-touch-of-good', { Bonus: bonus(halfMin, 'sacred') }), day8('good-holy-lance', duration(half))],
  healing: [touch('healing-rebuke-death', { Healing: (level) => dice(1, 4, half(level), 'healing') }), row('domain-healing-healers-blessing', 6)],
  knowledge: [row('domain-knowledge-class-skills', 1), touch('knowledge-lore-keeper', { 'Knowledge check': (level) => String(18 + level) }),
    row('domain-knowledge-remote-viewing', 6, { uses: roundsOfLevel })],
  law: [touch('law-touch-of-law'), day8('law-staff-of-order', duration(half))],
  liberation: [row('domain-liberation-liberation', 1, { uses: roundsOfLevel }), rounds8('liberation-freedoms-call')],
  luck: [touch('luck-bit-of-luck'),
    row('domain-luck-good-fortune', 6, { uses: (level) => `${step([[6, 1], [12, 2], [18, 3]], level)}/day` })],
  madness: [touch('madness-vision-of-madness', { 'Bonus and penalty': bonus(halfMin) }), rounds8('madness-aura-of-madness', { dc: wisDc })],
  magic: [touch('magic-hand-of-the-acolyte'), day8('magic-dispelling-touch')],
  nobility: [touch('nobility-inspiring-word', duration(halfMin))],
  plant: [row('domain-plant-wooden-fist', 1),
    row('domain-plant-bramble-armor', 6, { uses: roundsOfLevel, values: { Damage: (level) => dice(1, 6, half(level), 'piercing') } })],
  protection: [row('domain-protection-resistance', 1, { values: { 'Resistance bonus': bonus((level) => 1 + Math.floor(level / 5)) } }),
    touch('protection-resistant-touch'),
    rounds8('protection-aura-of-protection', { values: {
      'Deflection bonus': bonus((level) => 1 + Math.floor((level - 8) / 4)),
      'Energy resistance': (level) => level >= 14 ? '10' : '5',
    } })],
  repose: [touch('repose-gentle-rest'), rounds8('repose-ward-against-death')],
  rune: [row('domain-rune-scribe-scroll', 1),
    touch('rune-blast-rune', { Damage: (level) => dice(1, 6, half(level), 'of your chosen energy'), Duration: (level) => `${level} rounds` }),
    row('domain-rune-spell-rune', 8)],
  strength: [touch('strength-strength-surge', { Bonus: bonus(halfMin, 'enhancement') }),
    rounds8('strength-might-of-the-gods', { values: { Bonus: bonus((level) => level, 'enhancement') } })],
  sun: [row('domain-sun-suns-blessing', 1, { values: { 'Channel damage bonus': bonus((level) => level) } }),
    rounds8('sun-nimbus-of-light', { values: { 'Damage to undead': (level) => String(level) } })],
  travel: [row('domain-travel-speed', 1), touch('travel-agile-feet'),
    row('domain-travel-dimensional-hop', 8, { uses: (level) => `${10 * level} ft/day` })],
  trickery: [row('domain-trickery-class-skills', 1), touch('trickery-copycat', { Duration: (level) => `${level} rounds` }),
    rounds8('trickery-masters-illusion', { dc: wisDc })],
  war: [touch('war-battle-rage', { 'Damage bonus': bonus(halfMin) }), rounds8('war-weapon-master')],
  water: [touch('water-icicle', damage('cold')), row('domain-water-cold-resistance', 6)],
  weather: [touch('weather-storm-burst', { ...damage('nonlethal'), Penalty: () => '-2 on attacks' }),
    row('domain-weather-lightning-lord', 8, { uses: (level) => `${level}/day` })],
};
// Wooden fist uses 3 + Wis rounds a day, not the character level.
domainRows.plant[0] = row('domain-plant-wooden-fist', 1, { uses: () => '6 rounds/day', values: { 'Damage bonus': bonus(halfMin) } });

describe.each(Object.entries(domainRows))('domain %s', (domain, rows) => {
  it.each(tableLevels)('cleric level %i', (level) => expectClericDomain(domain, rows, level));
  if (druidDomains.includes(domain)) {
    it.each(tableLevels)('druid level %i', (level) => expectDruidDomain(domain, rows, level));
  }
});
