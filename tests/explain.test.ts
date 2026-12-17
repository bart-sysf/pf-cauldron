import { describe, expect, it } from 'vitest';
import { explain, explanationText, type ExplainKey, type ExplainSection, type ExplainSheet, type Explanation } from '../src/engine/explain';
import { combatSummary } from '../src/engine/progression';
import type { AdvancementEntry, CharacterChoices, CustomModifier } from '../src/engine/character';
import { coreCatalog, evaluate, inventory, withSession, worn } from './seeds';
import { createCharacter } from '../src/engine/character';

const id = 'c1';
const statKeys = ['hp', 'initiative', 'ac', 'touch', 'flat', 'fort', 'ref', 'will', 'bab', 'cmb', 'cmd', 'melee', 'ranged', 'speed'] as const;
const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
const level = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [], ...changes });
const sheetOf = (choices: CharacterChoices, combat = false): ExplainSheet => {
  const progression = evaluate(choices).progression;
  return combat ? combatSummary(coreCatalog, choices, progression) : progression;
};
const explainer = (choices: CharacterChoices, combat = false, sheet = sheetOf(choices, combat)) =>
  (key: ExplainKey) => explain({ catalog: coreCatalog, choices, characterId: id, sheet, combat }, key);

const counted = (section: ExplainSection) => section.parts.filter(({ dropped }) => !dropped).map(({ label, value }) => [label, value]);
const dropped = (section: ExplainSection) => section.parts.filter((part) => part.dropped).map(({ label, value, dropped }) => [label, value, dropped]);
const only = (value: Explanation | undefined) => {
  expect(value!.sections).toHaveLength(1);
  return value!.sections[0]!;
};

const custom = (label: string, value: number, bonusType: CustomModifier['bonusType'], stat: 'ac' | 'attack' = 'ac'): CustomModifier =>
  ({ id: label, label, value, bonusType, target: { kind: 'stat', stat } });

const fighterInventory = () => ({
  coins: 0, log: [], entries: [
    { key: 'breastplate', ...worn('breastplate') },
    { key: 'shield', ...worn('heavy-steel-shield') },
    { key: 'longsword', ...worn('longsword', 'main') },
  ],
});
function fighter(changes: Partial<CharacterChoices> = {}, picks: Record<string, string[]> = {}): CharacterChoices {
  return base({
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 15, dex: 16, con: 14, int: 10, wis: 12, cha: 8 },
    picks: { 'human-adjustment': ['racial-str'], ...picks },
    advancement: [
      level('fighter', { hitDieResult: 6, favoredBenefit: 'hp', picks: { 'fighter-bonus:fighter:2': ['dodge'] } }),
      level('fighter', { hitDieResult: 7, favoredBenefit: 'hp' }),
      level('fighter', { hitDieResult: 5, favoredBenefit: 'hp', abilityIncrease: 'str' }),
    ],
    inventory: fighterInventory(),
    ...changes,
  });
}
const shaken = () => withSession(fighter(), {
  effects: ['shaken'], custom: [custom('Shield of faith', 2, 'deflection'), custom('Ring', 1, 'deflection')],
});

const barbarian = (changes: Partial<CharacterChoices> = {}) => base({
  raceId: 'human', classId: 'barbarian', favoredClassIds: ['barbarian'],
  baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
  picks: { 'human-adjustment': ['racial-str'] }, activeStates: ['rage'], ...changes,
});
const sorcerer = () => base({
  raceId: 'human', classId: 'sorcerer', favoredClassIds: ['sorcerer'],
  baseScores: { str: 10, dex: 12, con: 12, int: 10, wis: 10, cha: 16 },
  picks: { 'human-adjustment': ['racial-cha'] },
  inventory: inventory([worn('headband-of-alluring-charisma-2')]),
});

describe('worked examples: human fighter 4', () => {
  const explained = explainer(shaken());

  it('explains hit points', () => {
    const section = only(explained('hp'));
    expect(section).toMatchObject({ total: 39, format: 'number', adds: true });
    expect(counted(section)).toEqual([['Hit Dice', 28], ['CON', 8], ['Favored class', 3]]);
    expect(section.parts.map(({ note }) => note)).toEqual(['10, 6, 7, 5', '+2 × 4 levels', undefined]);
    expect(section.without).toBeUndefined();
  });

  it('explains AC with a dropped deflection bonus', () => {
    const section = only(explained('ac'));
    expect(section).toMatchObject({ total: 24, without: 22, adds: true });
    expect(counted(section)).toEqual([
      ['Base', 10], ['DEX', 3], ['Heavy steel shield', 2], ['Dodge', 1], ['Shield of faith', 2], ['Breastplate', 6],
    ]);
    expect(dropped(section)).toEqual([['Ring', 1, 'stacking']]);
  });

  it('explains touch and flat-footed AC', () => {
    const touch = only(explained('touch'));
    expect(touch).toMatchObject({ total: 16, without: 14, adds: true });
    expect(counted(touch)).toEqual([['Base', 10], ['DEX', 3], ['Dodge', 1], ['Shield of faith', 2]]);
    expect(dropped(touch)).toEqual([['Heavy steel shield', 2, 'touch'], ['Ring', 1, 'stacking'], ['Breastplate', 6, 'touch']]);
    const flat = only(explained('flat'));
    expect(flat).toMatchObject({ total: 20, without: 18, adds: true });
    expect(counted(flat)).toEqual([['Base', 10], ['Heavy steel shield', 2], ['Shield of faith', 2], ['Breastplate', 6]]);
    expect(dropped(flat)).toEqual([['DEX', 3, 'lost-dex'], ['Dodge', 1, 'lost-dex'], ['Ring', 1, 'stacking']]);
  });

  it('explains CMD, saves, melee and speed', () => {
    const cmd = only(explained('cmd'));
    expect(cmd).toMatchObject({ total: 24, without: 22, adds: true });
    expect(counted(cmd)).toEqual([['Base', 10], ['Base attack bonus', 4], ['STR', 4], ['DEX', 3], ['Dodge', 1], ['Shield of faith', 2]]);
    expect(dropped(cmd)).toEqual([['Ring', 1, 'stacking']]);
    const fort = only(explained('fort'));
    expect(fort).toMatchObject({ total: 4, without: 6, format: 'bonus', adds: true });
    expect(counted(fort)).toEqual([['Fighter 4', 4], ['CON', 2], ['Shaken', -2]]);
    const melee = only(explained('melee'));
    expect(melee).toMatchObject({ total: 6, without: 8, adds: true });
    expect(counted(melee)).toEqual([['Base attack bonus', 4], ['STR', 4], ['Shaken', -2]]);
    const speed = only(explained('speed'));
    // Armor Training: a fighter 4 in medium armor keeps normal speed.
    expect(speed).toMatchObject({ total: 30, format: 'feet', adds: true });
    expect(counted(speed)).toEqual([['Human', 30]]);
  });

  it('explains Strength and Stealth', () => {
    const strength = explained('ability:str')!;
    expect(strength.sections.map(({ total, adds }) => [total, adds])).toEqual([[18, true], [4, true]]);
    expect(counted(strength.sections[0]!)).toEqual([['Starting score', 15], ['Human', 2], ['Level 4 increase', 1]]);
    const stealth = only(explained('skill:stealth'));
    expect(stealth).toMatchObject({ total: -4, without: -2, adds: true });
    expect(counted(stealth)).toEqual([['DEX', 3], ['Armor check penalty', -5], ['Shaken', -2]]);
  });

  it('explains the longsword in the Combat view only', () => {
    expect(explained('weapon:longsword')).toBeUndefined();
    const longsword = explainer(shaken(), true)('weapon:longsword')!;
    const [attack, damage] = longsword.sections;
    expect(attack).toMatchObject({ title: 'Attack', total: 6, without: 8, adds: true });
    expect(counted(attack!)).toEqual([['Base attack bonus', 4], ['Str 18', 4], ['Shaken', -2]]);
    expect(damage).toMatchObject({ title: 'Damage bonus', total: 4, adds: true });
    expect(counted(damage!)).toEqual([['Str', 4]]);
    expect(explanationText(longsword)).toBe([
      'Longsword',
      'Attack: +6',
      '  +4  Base attack bonus',
      '  +4  Str 18',
      '  -2  Shaken',
      'Without states or active effects: +8 (-2)',
      'Damage bonus: +4',
      '  +4  Str',
    ].join('\n'));
  });

  it('writes the copied text', () => {
    expect(explanationText(explained('ac')!)).toBe([
      'AC: 24',
      '  10  Base',
      '  +3  DEX',
      '  +2  Heavy steel shield (shield)',
      '  +1  Dodge (dodge)',
      '  +2  Shield of faith (deflection)',
      '  +6  Breastplate (armor)',
      'Not counted:',
      '  +1  Ring (deflection): a higher deflection bonus applies',
      'Without active effects: 22 (+2)',
    ].join('\n'));
  });

  it('links parts to the page that changes them', () => {
    const href = (key: ExplainKey, label: string) => explained(key)!.sections[0]!.parts.find((part) => part.label === label)?.href;
    expect(href('ac', 'Dodge')).toBe('/level-up/?character=c1&level=2');
    expect(href('ac', 'Breastplate')).toBe('/inventory/?character=c1');
    expect(href('ac', 'Shield of faith')).toBe('/table/?character=c1');
    expect(href('fort', 'Shaken')).toBe('/table/?character=c1');
    expect(href('speed', 'Human')).toBe('/edit/information/?character=c1');
    expect(href('ability:str', 'Level 4 increase')).toBe('/level-up/?character=c1&level=4');
    expect(explained('ac')!.sections[0]!.parts.find((part) => part.label === 'DEX')!.opens).toBe('ability:dex');
    expect(explained('melee')!.sections[0]!.parts[0]!.opens).toBe('bab');
  });

  it('lists situational bonuses without adding them', () => {
    expect(explained('will')!.situational).toContainEqual(expect.stringMatching(/^\+1 vs fear \(Bravery\)$/));
  });
});

describe('worked examples: barbarian and sorcerer', () => {
  it('explains the raging barbarian', () => {
    const explained = explainer(barbarian());
    const hp = only(explained('hp'));
    expect(hp.total).toBe(16);
    expect(counted(hp)).toEqual([['Hit Dice', 12], ['CON', 4]]);
    const ac = only(explained('ac'));
    expect(ac.total).toBe(9);
    expect(counted(ac)).toEqual([['Base', 10], ['DEX', 1], ['Rage', -2]]);
    const strength = explained('ability:str')!.sections[0]!;
    expect(strength.total).toBe(22);
    expect(counted(strength)).toEqual([['Starting score', 16], ['Human', 2], ['Rage', 4]]);
    const rage = explained('feature:barbarian-rage')!.sections[0]!;
    expect(rage).toMatchObject({ title: 'Rounds per day', total: 6, adds: true });
    expect(counted(rage)).toEqual([['Base', 2], ['Level 1', 2], ['CON', 2]]);
    expect(rage.parts.find(({ label }) => label === 'CON')).toMatchObject({ note: 'without items and effects' });
    expect(rage.parts.find(({ label }) => label === 'CON')!.opens).toBeUndefined();
  });

  it('compares a stat in the Combat view with the sheet without states or effects', () => {
    expect(only(explainer(shaken(), true)('ac')!)).toMatchObject({ total: 24, without: 22 });
    expect(only(explainer(barbarian(), true)('ac')!)).toMatchObject({ total: 9, without: 11 });
  });

  it('lists the Dexterity and dodge bonuses CMD loses', () => {
    const stunned = only(explainer(withSession(fighter(), { effects: ['stunned'] }))('cmd')!);
    expect(dropped(stunned)).toEqual([['DEX', 3, 'lost-dex'], ['Dodge', 1, 'lost-dex']]);
    expect(stunned.adds).toBe(true);
  });

  it('keeps a rule about one save off the other saves', () => {
    for (const key of ['fort', 'ref'] as const) {
      expect(explainer(fighter())(key)!.unapplied.map(({ name }) => name)).not.toContain('Bravery');
    }
  });

  it('explains the spell slots and save DC of the sorcerer', () => {
    const [slots, dc] = explainer(sorcerer())('slots:sorcerer:1')!.sections;
    expect(slots).toMatchObject({ title: 'Slots per day', total: 5, adds: true });
    expect(counted(slots!)).toEqual([['Sorcerer 1', 3], ['Bonus spells from CHA', 2]]);
    expect(dc).toMatchObject({ title: 'Save DC', total: 16, adds: true });
    expect(counted(dc!)).toEqual([['Base', 10], ['Spell level', 1], ['CHA', 5]]);
    expect(dc!.parts[2]!.note).toBe('current score 20');
  });
});

/** Every section of every key of a character adds up. */
function check(choices: CharacterChoices) {
  const sheet = sheetOf(choices);
  const combat = sheetOf(choices, true);
  const keys: [ExplainKey, boolean][] = [
    ...statKeys.map((key): [ExplainKey, boolean] => [key, false]),
    ...abilityKeys.map((key): [ExplainKey, boolean] => [`ability:${key}`, false]),
    ...sheet.skills.filter(({ total, blocked }) => total !== null && !blocked).map(({ id }): [ExplainKey, boolean] => [`skill:${id}`, false]),
    ...combat.equipment.weapons.map(({ key }): [ExplainKey, boolean] => [`weapon:${key}`, true]),
    ...sheet.features.filter(({ usesMax, dc }) => usesMax !== undefined || (dc !== undefined && dc !== null))
      .map(({ id }): [ExplainKey, boolean] => [`feature:${id}`, false]),
    ...sheet.classHistory.flatMap(({ id, casting }) => (casting?.slots ?? []).filter(({ accessible }) => accessible)
      .map(({ level }): [ExplainKey, boolean] => [`slots:${id}:${level}`, false])),
  ];
  const wrong: string[] = [];
  for (const [key, inCombat] of keys) {
    const explanation = explainer(choices, inCombat, inCombat ? combat : sheet)(key);
    if (!explanation) {
      wrong.push(`${key}: no explanation`);
      continue;
    }
    for (const section of explanation.sections) {
      const sum = section.parts.filter((part) => !part.dropped).reduce((total, part) => total + part.value, 0);
      if (!section.adds || sum !== section.total) wrong.push(`${key} ${section.title}: parts ${sum}, sheet ${section.total}`);
    }
  }
  expect(wrong).toEqual([]);
  return keys;
}

const fixtures: Record<string, () => CharacterChoices> = {
  'shaken fighter': shaken,
  'fighter with Armor Training and Shield Focus': () => base({
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 16, con: 14, int: 10, wis: 12, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'], 'level-one': ['shield-focus'] },
    advancement: Array.from({ length: 6 }, () => level('fighter')),
    inventory: inventory([worn('full-plate'), worn('heavy-steel-shield')]),
  }),
  'evoker with spell feats': () => base({
    raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
    picks: { 'human-adjustment': ['racial-int'], 'level-one': ['spell-focus-evocation'], 'human-bonus': ['greater-spell-focus-evocation'] },
    advancement: Array.from({ length: 9 }, () => level('wizard')),
  }),
  'raging barbarian': () => barbarian(),
  'sorcerer with a headband': sorcerer,
  'flat-footed fighter': () => withSession(fighter(), { effects: ['flat-footed'] }),
  'stunned barbarian 2': () => withSession(barbarian({ activeStates: [], advancement: [level('barbarian')] }), { effects: ['stunned'] }),
  'small and not proficient': () => base({
    raceId: 'gnome', classId: 'wizard', favoredClassIds: ['wizard'],
    baseScores: { str: 14, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
    inventory: inventory([
      { ...worn('breastplate'), size: 'small' }, { ...worn('tower-shield'), size: 'small' }, { ...worn('longsword', 'main'), size: 'small' },
    ]),
  }),
  'high Dexterity in full plate': () => base({
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 18, con: 12, int: 10, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-dex'] },
    inventory: inventory([worn('full-plate'), worn('longbow', 'two-handed')]),
  }),
  'monk with a low Wisdom': () => base({
    raceId: 'human', classId: 'monk', favoredClassIds: ['monk'],
    baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 5, cha: 10 }, picks: { 'human-adjustment': ['racial-str'] },
    advancement: [level('monk'), level('monk'), level('monk')],
  }),
  'cleric with domains': () => base({
    raceId: 'human', classId: 'cleric', favoredClassIds: ['cleric'], alignment: 'Neutral Good', divineConcept: 'Nature',
    baseScores: { str: 12, dex: 10, con: 12, int: 10, wis: 15, cha: 13 },
    picks: {
      'human-adjustment': ['racial-wis'], 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-protection'],
      'cleric-channel:cleric:1': ['cleric-channel-positive'],
    },
    inventory: inventory([worn('breastplate'), worn('heavy-wooden-shield'), worn('heavy-mace', 'main')]),
  }),
  'lame oracle in heavy armor': () => base({
    raceId: 'human', classId: 'oracle', favoredClassIds: ['oracle'],
    baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 16 },
    picks: {
      'human-adjustment': ['racial-cha'], 'oracle-mystery:oracle:1': ['oracle-mystery-battle'],
      'oracle-curse:oracle:1': ['oracle-curse-lame'],
    },
    inventory: inventory([worn('full-plate')]),
  }),
  'ability damage and drain': () => withSession(fighter(), { abilityDamage: { dex: 4, con: 2 }, abilityDrain: { str: 3, wis: 1 } }),
  'fighter and wizard': () => base({
    raceId: 'elf', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }, skillRanks: { acrobatics: 1 },
    advancement: [level('wizard', { skillRanks: { acrobatics: 1, spellcraft: 1 } }), level('wizard'), level('fighter')],
    inventory: inventory([worn('leather'), worn('longsword', 'main'), worn('dagger', 'off')]),
  }),
};

describe('spell levels and armor rules', () => {
  it('lists the DC notes in the popup of a spell level', () => {
    const choices = fixtures['evoker with spell feats']!();
    expect(explainer(choices)('slots:wizard:3')!.situational).toEqual(expect.arrayContaining([
      '+1 save DC for evocation spells (Spell Focus (Evocation))',
    ]));
  });

  it('does not ask to apply armor and shield rules that already count', () => {
    const choices = fixtures['fighter with Armor Training and Shield Focus']!();
    const unapplied = (key: ExplainKey) => explainer(choices)(key)!.unapplied.map(({ name }) => name);
    for (const key of ['ac', 'flat', 'speed'] as const) {
      expect(unapplied(key)).not.toContain('Armor training');
      expect(unapplied(key)).not.toContain('Shield Focus');
    }
  });
});

describe('adds up', () => {
  it.each(Object.keys(fixtures))('%s', (name) => {
    check(fixtures[name]!());
  });

  it('covers slots, features, weapons and the ki minimum', () => {
    const sorc = check(sorcerer()).map(([key]) => key);
    expect(sorc).toContain('slots:sorcerer:1');
    const monk = explainer(fixtures['monk with a low Wisdom']!())('feature:monk-ki-pool')!.sections[0]!;
    expect(monk).toMatchObject({ total: 0, adds: true });
    expect(monk.parts.map(({ label }) => label)).toContain('Minimum 0');
  });

  it('flags a total the parts do not reach', () => {
    const choices = shaken();
    const sheet = sheetOf(choices);
    const wrong = explainer(choices, false, { ...sheet, stats: { ...sheet.stats, ac: sheet.stats.ac! + 1 } })('ac')!;
    expect(wrong.sections[0]).toMatchObject({ total: 25, adds: false });
    expect(explanationText(wrong)).toContain('Parts add up to 24, but the sheet shows 25.');
  });
});

describe('unapplied rules and weapons', () => {
  it('no longer lists Improved Sunder for CMD, which now counts as a maneuver number and a situational line', () => {
    const value = explainer(fighter({}, { 'level-one': ['power-attack'], 'human-bonus': ['improved-sunder'] }))('cmd')!;
    expect(value.unapplied.map(({ name }) => name)).not.toContain('Improved Sunder');
    expect(value.unapplied.map(({ name }) => name)).not.toContain('Power Attack');
    expect(value.situational).toContain('+2 against sunder (Improved Sunder)');
  });

  it('shows Critical Focus as a situational line of a weapon and not as a rule to apply yourself', () => {
    const choices = fighter();
    const more = Array.from({ length: 5 }, (_, index) => level('fighter', index === 4 ? { picks: { 'level-feat:character:9': ['critical-focus'] } } : {}));
    const withFocus = { ...choices, advancement: [...choices.advancement, ...more] };
    const key = combatSummary(coreCatalog, withFocus, evaluate(withFocus).progression).equipment.weapons[0]!.key;
    const value = explainer(withFocus, true)(`weapon:${key}`)!;
    expect(value.situational).toContain('+4 circumstance to confirm critical hits (Critical Focus)');
    expect(value.unapplied.map(({ name }) => name)).not.toContain('Critical Focus');
  });

  it('does not list a rule the sheet already counts', () => {
    const gunslinger = base({
      raceId: 'human', classId: 'gunslinger', favoredClassIds: ['gunslinger'],
      baseScores: { str: 10, dex: 16, con: 12, int: 10, wis: 14, cha: 10 }, picks: { 'human-adjustment': ['racial-dex'] },
      advancement: [level('gunslinger'), level('gunslinger')],
    });
    const value = explainer(gunslinger)('initiative')!;
    expect(value.sections[0]!.parts.map(({ label }) => label)).toContain('Gunslinger Initiative');
    expect(value.unapplied.map(({ name }) => name)).not.toContain('Gunslinger Initiative');
  });

  it('counts Weapon Focus on its weapon only', () => {
    const choices = fighter({}, { 'level-one': ['weapon-focus-longsword'] });
    const weapon = explainer(choices, true)('weapon:longsword')!;
    expect(weapon.sections[0]!.parts.map(({ label, value }) => [label, value])).toContainEqual(['Weapon bonus', 1]);
    expect(weapon.situational.join('\n')).not.toContain('with Longsword');
    expect(explainer(choices)('melee')!.situational.join('\n')).toContain('+1 with Longsword');
  });

  it('shows the real value of an attack bonus that does not stack', () => {
    const choices = withSession(fighter(), { custom: [custom('Bless', 1, 'morale', 'attack'), custom('Heroism', 2, 'morale', 'attack')] });
    const attack = explainer(choices, true)('weapon:longsword')!.sections[0]!;
    expect(attack.adds).toBe(true);
    expect(dropped(attack)).toEqual([['Bless', 1, 'stacking']]);
  });
});
