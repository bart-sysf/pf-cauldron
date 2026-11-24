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

// Table-driven checks. The expected values are written from the rules appendix, not read back from the data.
const tableLevels = [1, 3, 6, 8, 9, 12, 15, 20];
const half = (level: number) => Math.floor(level / 2);
const halfMin = (level: number) => Math.max(1, half(level));
const signed = (amount: number) => `+${amount}`;
const step = (rows: [number, number][], level: number) => rows.filter(([at]) => at <= level).at(-1)?.[1];
/** `1d6` plus a bonus that only shows when it is not zero. */
const dice = (count: number, sides: number, bonus: number, suffix = '') => `${count}d${sides}${bonus ? signed(bonus) : ''}${suffix ? ` ${suffix}` : ''}`;
const perFour = (level: number) => `${Math.floor((level - 4) / 4)}/day`;

interface Row {
  id: string; from: number;
  uses?: (level: number) => string; dc?: (level: number) => number;
  values?: Record<string, (level: number) => string | undefined>;
}
const row = (id: string, from: number, rest: Omit<Row, 'id' | 'from'> = {}): Row => ({ id, from, ...rest });

function expectRows(result: Result, rows: Row[], level: number) {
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
const wisDays = () => '6/day';
const wisDc = (level: number) => 13 + half(level);
const roundsOfLevel = (level: number) => `${level} rounds/day`;
const damage = (suffix: string) => ({ Damage: (level: number) => dice(1, 6, half(level), suffix) });
const duration = (rounds: (level: number) => number) => ({ Duration: (level: number) => `${rounds(level)} rounds` });
const bonus = (amount: (level: number) => number, suffix = '') => (level: number) => `${signed(amount(level))}${suffix ? ` ${suffix}` : ''}`;
const touch = (slug: string, values?: Row['values']) => row(`domain-${slug}`, 1, { uses: wisDays, values });
const day8 = (slug: string, values?: Row['values']) => row(`domain-${slug}`, 8, { uses: perFour, values });
const rounds8 = (slug: string, extra: Partial<Row> = {}) => row(`domain-${slug}`, 8, { uses: roundsOfLevel, ...extra });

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

const alignments: Record<string, string> = { chaos: 'Chaotic Neutral', evil: 'Neutral Evil', good: 'Neutral Good', law: 'Lawful Neutral' };
const druidDomains = ['air', 'animal', 'earth', 'fire', 'plant', 'water', 'weather'];

describe.each(Object.entries(domainRows))('domain %s', (domain, rows) => {
  it.each(tableLevels)('cleric level %i', (level) => {
    const result = sheet('cleric', level, { 1: { 'cleric-domain:cleric:1': [`cleric-domain-${domain}`] } },
      { deityId: '', divineConcept: 'Nature', alignment: alignments[domain] ?? 'Neutral' });
    expectRows(result, rows, level);
    // Powers of other domains never show up.
    expect(result.features.filter(({ id }) => id.startsWith('domain-') && !id.startsWith(`domain-${domain}-`))).toEqual([]);
  });
  if (druidDomains.includes(domain)) {
    it.each(tableLevels)('druid level %i', (level) => {
      expectRows(sheet('druid', level, { 1: { 'druid-bond:druid:1': [`druid-bond-${domain}`] } }), rows, level);
    });
  }
});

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
