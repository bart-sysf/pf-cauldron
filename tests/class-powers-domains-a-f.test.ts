import { describe, it } from 'vitest';
import {
  bonus, damage, day8, dice, druidDomains, duration, expectClericDomain, expectDruidDomain,
  half, halfMin, rounds8, row, type Row, tableLevels, touch, wisDc,
} from './class-powers';

const domainRows: Record<string, Row[]> = {
  air: [touch('air-lightning-arc', damage('electricity')), row('domain-air-electricity-resistance', 6)],
  animal: [row('domain-animal-class-skill', 1),
    row('domain-animal-speak-with-animals', 1, { uses: (level) => `${3 + level} rounds/day` }),
    row('domain-animal-animal-companion', 4, { values: { 'Effective druid level': (level) => String(level - 3) } })],
  artifice: [touch('artifice-artificers-touch', { Damage: (level) => dice(1, 6, half(level), 'to objects and constructs') }),
    day8('artifice-dancing-weapons', { Duration: () => '4 rounds' })],
  chaos: [touch('chaos-touch-of-chaos'), day8('chaos-chaos-blade', duration(half))],
  charm: [touch('charm-dazing-touch', { 'Maximum Hit Dice': (level) => String(level) }),
    rounds8('charm-charming-smile', { dc: wisDc })],
  community: [touch('community-calming-touch', { Healing: (level) => dice(1, 6, level, 'nonlethal') }), day8('community-unity')],
  darkness: [row('domain-darkness-blind-fight', 1), touch('darkness-touch-of-darkness', duration(halfMin)),
    rounds8('darkness-eyes-of-darkness', { uses: (level) => `${half(level)} rounds/day` })],
  death: [touch('death-bleeding-touch', { Bleed: () => '1d6 per round', ...duration(halfMin) }), row('domain-death-deaths-embrace', 8)],
  destruction: [touch('destruction-destructive-smite', { 'Damage bonus': bonus(halfMin, 'morale') }),
    rounds8('destruction-destructive-aura', { values: { 'Damage bonus': bonus(half) } })],
  earth: [touch('earth-acid-dart', damage('acid')), row('domain-earth-acid-resistance', 6)],
  evil: [touch('evil-touch-of-evil', duration(halfMin)), day8('evil-scythe-of-evil', duration(half))],
  fire: [touch('fire-fire-bolt', damage('fire')), row('domain-fire-fire-resistance', 6)],
};

describe.each(Object.entries(domainRows))('domain %s', (domain, rows) => {
  it.each(tableLevels)('cleric level %i', (level) => expectClericDomain(domain, rows, level));
  if (druidDomains.includes(domain)) {
    it.each(tableLevels)('druid level %i', (level) => expectDruidDomain(domain, rows, level));
  }
});
