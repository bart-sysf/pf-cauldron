import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { canRide, companionDamageText, evaluateCompanion, oracleMountOptions, replaceOracleMount } from '../src/engine/companion';
import { createCharacterStorage } from '../src/storage/character-storage';

type Result = ReturnType<typeof evaluateCharacter>;
type PicksByLevel = Record<number, Record<string, string[]>>;

const scores = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };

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

const naturePicks = {
    'oracle-mystery:oracle:1': ['oracle-mystery-nature'],
    'oracle-curse:oracle:1': ['oracle-curse-haunted'],
    'oracle-energy:oracle:1': ['oracle-energy-cure'],
    'oracle-revelation:oracle:1': ['oracle-revelation-nature-bonded-mount'],
};

it('evaluates a Nature Oracle’s bonded horse as an animal companion mount', () => {
  const choices = build('oracle', 7, { 1: naturePicks });
  choices.companion = { name: 'Rowan', oracleMount: 'horse' };
  const mount = evaluateCompanion(coreCatalog, choices, evaluateCharacter(coreCatalog, choices));
  expect(mount).toMatchObject({
    kind: 'mount', subLabel: 'Oracle bonded mount', name: 'Rowan',
    entryId: 'horse', level: 7, special: expect.arrayContaining(['Share spells']),
  });
  expect(mount?.abilities.int.score).toBeGreaterThanOrEqual(6);
});

it('gates Small bonded mounts by Oracle level and retains a displaced choice', () => {
  const choices = build('oracle', 3, { 1: naturePicks }, { raceId: 'halfling', companion: { oracleMount: 'dog' } });
  choices.advancement.push({ classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] });
  const mixed = evaluateCharacter(coreCatalog, choices);
  expect(oracleMountOptions(coreCatalog, mixed).map(({ id }) => id).sort()).toEqual(['pony', 'wolf']);
  expect(evaluateCompanion(coreCatalog, choices, mixed)).toBeNull();
  expect(choices.companion?.oracleMount).toBe('dog');
  choices.advancement.at(-1)!.classId = 'oracle';
  const fourth = evaluateCharacter(coreCatalog, choices);
  expect(oracleMountOptions(coreCatalog, fourth).map(({ id }) => id).sort()).toEqual(['boar', 'dog', 'pony', 'wolf']);
  expect(evaluateCompanion(coreCatalog, choices, fourth)?.entryId).toBe('dog');
});

it('resets a replaced mount’s picks and reads the same mount back from an export', () => {
  const choices = build('oracle', 15, { 1: naturePicks });
  choices.companion = { oracleMount: 'horse', name: 'Rowan', skillRanks: { perception: 1 }, increases: ['str'], feats: ['dodge'], tricks: ['come'] };
  const result = evaluateCharacter(coreCatalog, choices);
  const mount = evaluateCompanion(coreCatalog, choices, result);
  expect(mount?.sr).toBeUndefined();
  expect(mount?.special.join(' ')).not.toMatch(/celestial|light armor proficiency/i);
  const replacement = replaceOracleMount(coreCatalog, result, choices.companion, 'camel');
  expect(replacement).toEqual({ oracleMount: 'camel', name: 'Rowan' });
  const storage = createCharacterStorage({ rulesetVersion: 'pf1e:advancement:1', sourceVersions: { core: '2.0.0', apg: '1.0.0' } });
  const record = storage.exportRecord('oracle', { ...choices, companion: replacement });
  const wrapper = { format: 'cauldron-character', formatVersion: 1, record };
  expect(storage.readImport(JSON.stringify(wrapper))).toMatchObject({ ok: true, choices: { companion: replacement } });
  const invalid = { ...record, choices: { ...record.choices, companion: { oracleMount: 'crocodile' } } };
  expect(storage.readImport(JSON.stringify({ ...wrapper, record: invalid }))).toMatchObject({ ok: false });
});

describe('sorcerer arcane bond (R9)', () => {
  const arcane = {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'],
    'sorcerer-arcane-class-skill:sorcerer:1': ['sorcerer-arcane-class-skill-arcana'],
  };

  it('counts the bond choice for arcane bloodline sorcerers only', () => {
    const pick = { 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'] };
    const arcaneBlood = sheet('sorcerer', 1, { 1: { ...arcane, ...pick } });
    const draconic = sheet('sorcerer', 1, { 1: { 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-draconic'], ...pick } });
    expect(arcaneBlood.progression.ownedFeatureIds.has('sorcerer-bond-familiar')).toBe(true);
    expect(draconic.progression.ownedFeatureIds.has('sorcerer-bond-familiar')).toBe(false);
  });

  it('gives the master the copied familiar benefit', () => {
    const result = sheet('sorcerer', 1, { 1: {
      ...arcane, 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'], 'sorcerer-familiar:sorcerer:1': ['sorcerer-familiar-toad'],
    } });
    const plain = sheet('sorcerer', 1, { 1: {
      ...arcane, 'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-object'], 'sorcerer-bonded-object:sorcerer:1': ['sorcerer-bonded-object-ring'],
    } });
    expect(result.progression.ownedFeatureIds.has('sorcerer-familiar-toad')).toBe(true);
    expect(result.stats.hp! - plain.stats.hp!).toBe(3);
  });
});

const druidPicks = (animal: string): PicksByLevel => ({
  1: { 'druid-bond:druid:1': ['druid-bond-companion'], 'druid-companion:druid:1': [`druid-companion-${animal}`] },
});
function view(classId: string, level: number, picks: PicksByLevel, companion?: CharacterChoices['companion'], changes: Partial<CharacterChoices> = {}) {
  const choices = { ...build(classId, level, picks, changes), ...(companion ? { companion } : {}) };
  return evaluateCompanion(coreCatalog, choices, evaluateCharacter(coreCatalog, choices))!;
}
const druid = (animal: string, level: number, companion?: CharacterChoices['companion']) => view('druid', level, druidPicks(animal), companion);
const ranger = (animal: string, level: number) => view('ranger', level, { 4: { 'ranger-bond:ranger:4': ['ranger-bond-animal'], 'ranger-companion:ranger:4': [`ranger-companion-${animal}`] } });
const paladin = (level: number, animal = 'heavy-horse', companion?: CharacterChoices['companion']) => view('paladin', level, {
  5: { 'paladin-bond:paladin:5': ['paladin-bond-mount'], 'paladin-mount:paladin:5': [`paladin-mount-${animal}`] },
}, companion);
const attacks = (companion: { attacks: { text: string }[] }) => companion.attacks.map(({ text }) => text);

describe('companion engine (R1–R4)', () => {
  it('A: druid 1 wolf', () => {
    const wolf = druid('wolf', 1);
    expect(wolf).toMatchObject({ kind: 'animal', label: 'Companion', level: 1, hd: 2, bab: 1, size: 'medium', hp: 13, ac: 14, touchAc: 12, flatFootedAc: 12,
      initiative: 2, saves: { fort: 5, ref: 5, will: 1 }, cmb: 2, cmd: 14 });
    expect(wolf.speed.land).toBe(50);
    expect(Object.fromEntries(Object.entries(wolf.abilities).map(([id, { score }]) => [id, score]))).toEqual({ str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 });
    expect(attacks(wolf)).toEqual(['Bite +2 (1d6+1 plus trip)']);
    expect(wolf.allowance).toMatchObject({ skills: 2, feats: 1, bonusTricks: 1, tricks: 7 });
    expect(wolf.special).toEqual(['Low-light vision', 'Scent', 'Link', 'Share spells']);
  });

  it('A2: ranger 4 has the numbers of a level 1 companion', () => {
    const wolf = ranger('wolf', 4);
    expect(wolf.level).toBe(1);
    expect(wolf).toMatchObject({ hd: 2, bab: 1, hp: 13, ac: 14, cmb: 2, cmd: 14, saves: { fort: 5, ref: 5, will: 1 } });
    expect(wolf.subLabel).toBe('Animal companion');
  });

  it('B: druid 7 wolf with a Strength increase', () => {
    const wolf = druid('wolf', 7, { increases: ['str'] });
    expect(wolf).toMatchObject({ size: 'large', hd: 6, bab: 4, hp: 51, ac: 19, saves: { fort: 9, ref: 7, will: 3 }, cmb: 12, cmd: 24 });
    expect([wolf.abilities.str.score, wolf.abilities.dex.score, wolf.abilities.con.score]).toEqual([24, 15, 19]);
    expect(attacks(wolf)).toEqual(['Bite +10 (1d8+10 plus trip)']);
    expect(wolf.special).toContain('Evasion');
    expect(wolf.special.some((entry) => entry.startsWith('Devotion'))).toBe(true);
  });

  it('C: paladin 5 heavy horse mount', () => {
    const horse = paladin(5, 'heavy-horse', { increases: ['str'] });
    expect(horse).toMatchObject({ kind: 'mount', label: 'Mount', subLabel: 'Divine bond mount', hd: 5, bab: 3, hp: 37, ac: 17,
      saves: { fort: 7, ref: 6, will: 2 }, cmb: 9, cmd: 21 });
    expect([horse.abilities.str.score, horse.abilities.dex.score, horse.abilities.con.score, horse.abilities.int.score]).toEqual([20, 14, 17, 6]);
    expect(attacks(horse)).toEqual(['Bite +7 (1d4+5)', '2 hooves +2 (1d6+2)']);
    expect(horse.special).toContain('Combat trained');
    expect(horse.allowance).toMatchObject({ tricks: 20 });
    expect(horse.allowance!.allowedFeats).toContain('mounted-combat');
  });

  it('D: ranger 7 dire rat', () => {
    const rat = ranger('dire-rat', 7);
    expect(rat).toMatchObject({ level: 4, hd: 4, bab: 3, size: 'small' });
    expect([rat.abilities.str.score, rat.abilities.dex.score, rat.abilities.con.score]).toEqual([13, 18, 14]);
    expect(attacks(rat)).toEqual(['Bite +5 (1d4+1 plus disease (filth fever: Fort DC 14, onset 1d3 days, 1/day, 1d3 Dex and 1d3 Con damage, cure 2 consecutive saves))']);
  });

  it('E: druid 9 dog gets a multiattack bite', () => {
    const dog = druid('dog', 9, { increases: ['str', 'str'] });
    expect(dog.abilities.str.score).toBe(22);
    expect(attacks(dog)).toEqual(['Bite +12 (1d6+6)', 'Bite (multiattack) +7 (1d6+6)']);
  });

  it('F: druid 9 horse hooves take -2', () => {
    expect(attacks(druid('horse', 9))[1]).toMatch(/^2 hooves \+\d+ /);
    const lower = druid('horse', 8);
    const full = druid('horse', 9);
    expect(lower.attacks[1].bonus - lower.bab).toBe(full.attacks[1].bonus - full.bab - 3);
  });

  it('G: paladin 11 and 15 mount extras', () => {
    const eleven = paladin(11);
    expect(eleven.special.some((entry) => entry.startsWith('Celestial: darkvision 60 ft., resist acid, cold and electricity 10, DR 5/evil'))).toBe(true);
    expect(eleven.sr).toBeUndefined();
    const fifteen = paladin(15);
    expect(fifteen.special).toContain('Spell resistance 26');
    expect(fifteen.sr).toBe(26);
  });

  it('H: wizard 3 cat familiar', () => {
    const picks = { 1: { 'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': ['wizard-familiar-cat'] } };
    const base = build('wizard', 3, picks);
    const choices = { ...base, skillRanks: { perception: 1 },
      advancement: base.advancement.map((entry) => ({ ...entry, skillRanks: { perception: 1 } })) };
    const result = evaluateCharacter(coreCatalog, choices);
    const cat = evaluateCompanion(coreCatalog, choices, result)!;
    expect(cat).toMatchObject({ kind: 'familiar', label: 'Familiar', hd: 3, ac: 16, cmb: 1, cmd: 7, hp: Math.floor(result.stats.hp! / 2),
      saves: { fort: 1, ref: 4, will: 4 } });
    expect(cat.abilities.int.score).toBe(7);
    expect(attacks(cat)).toEqual(['2 claws +5 (1d2-4)', 'Bite +5 (1d3-4)']);
    expect(cat.skills.find(({ id }) => id === 'stealth')!.total).toBe(14);
    expect(cat.skills.find(({ id }) => id === 'perception')!.total).toBe(7);
    expect(cat.special).toContain('Deliver touch spells');
    expect(cat.special).not.toContain('Speak with master');
    expect(cat.allowance).toBeUndefined();
  });

  it('shows Fly for a familiar only with a fly speed', () => {
    const picks = { 1: { 'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': ['wizard-familiar-cat'] } };
    const base = build('wizard', 3, picks);
    const choices = { ...base, skillRanks: { fly: 1 } };
    const cat = evaluateCompanion(coreCatalog, choices, evaluateCharacter(coreCatalog, choices))!;
    expect(cat.skills.some(({ id }) => id === 'fly')).toBe(false);
  });

  it('I: arcane sorcerer toad familiar', () => {
    const toad = view('sorcerer', 1, { 1: {
      'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'], 'sorcerer-arcane-class-skill:sorcerer:1': ['sorcerer-arcane-class-skill-arcana'],
      'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'], 'sorcerer-familiar:sorcerer:1': ['sorcerer-familiar-toad'],
    } });
    expect(toad).toMatchObject({ entryId: 'toad', kind: 'familiar', species: 'Toad' });
    expect(toad.masterBenefit).toContain('+3');
    expect(attacks(toad)).toEqual(['No attacks']);
  });

  it('has no companion without a matching class choice', () => {
    const choices = build('druid', 1);
    expect(evaluateCompanion(coreCatalog, choices, evaluateCharacter(coreCatalog, choices))).toBeNull();
  });
});

describe('companion rules details', () => {
  it('names the companion and falls back to its species', () => {
    expect(druid('wolf', 1, { name: 'Fang' }).name).toBe('Fang');
    expect(druid('wolf', 1, { name: ' ' }).name).toBe('Wolf');
  });

  it('applies chosen feats, ignoring extras and unavailable ones', () => {
    const base = druid('wolf', 1).ac;
    const dodge = druid('wolf', 1, { feats: ['dodge'] });
    expect(dodge.ac).toBe(base + 1);
    expect(dodge.flatFootedAc).toBe(dodge.ac - 2 - 1);
    expect(druid('wolf', 1, { feats: ['toughness'] }).hp).toBe(13 + 3);
    const over = druid('wolf', 1, { feats: ['dodge', 'toughness'] });
    expect(over.issues).toContain('Remove 1 feat; this companion has 1.');
    expect(druid('wolf', 1, { feats: ['leadership'] }).issues).toContain("Leadership isn't available to this companion.");
  });

  it('counts tricks, skill ranks and ability increases against their limits', () => {
    expect(druid('wolf', 1, { tricks: ['attack', 'come', 'defend', 'down', 'fetch', 'guard', 'heel', 'perform'] }).issues)
      .toContain('Remove 1 trick; this companion knows at most 7.');
    expect(druid('wolf', 1, { skillRanks: { perception: 2, stealth: 1 } }).issues).toContain('Remove 1 skill rank; this companion has 2.');
    expect(druid('wolf', 1, { increases: ['str'] }).issues).toContain('Too many ability increases; only the first 0 count.');
    expect(druid('wolf', 1, { skillRanks: { perception: 2 } }).skills.find(({ id }) => id === 'perception')!.total).toBe(1 + 2 + 3);
  });

  it('rides only a larger mount', () => {
    expect(canRide(druid('wolf', 1), 'medium')).toBe(false);
    expect(canRide(paladin(5), 'medium')).toBe(true);
    expect(canRide(druid('wolf', 7), 'medium')).toBe(true);
    expect(canRide(druid('dog', 4), 'small')).toBe(true);
    expect(canRide(null, 'medium')).toBe(false);
  });

  it('formats damage text', () => {
    expect(companionDamageText('1d6', 1)).toBe('1d6+1');
    expect(companionDamageText('1d3', -4)).toBe('1d3-4');
    expect(companionDamageText('1d8', 0)).toBe('1d8');
    expect(companionDamageText(undefined, 2)).toBeNull();
  });
});

describe('companions shared by two classes (R4)', () => {
  type Taken = [classId: string, picks?: Record<string, string[]>];
  /** Levels in order; the first is the starting class and its picks are the level 1 picks. */
  function multi(taken: Taken[], companion?: CharacterChoices['companion']): CharacterChoices {
    const [[classId, first = {}], ...rest] = taken;
    return {
      ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId, favoredClassIds: [classId],
      baseScores: scores, picks: first,
      advancement: rest.map(([next, picks = {}]): AdvancementEntry => ({ classId: next, hitDieResult: 1, skillRanks: {}, picks, replacements: [] })),
      ...(companion ? { companion } : {}),
    };
  }
  const repeat = (count: number, ...entry: Taken): Taken[] => Array.from({ length: count }, () => entry);
  const sheetOf = (choices: CharacterChoices) => {
    const result = evaluateCharacter(coreCatalog, choices);
    return { result, companion: evaluateCompanion(coreCatalog, choices, result)! };
  };
  const issues = (result: Result) => result.issues.map(({ message }) => message);
  const wolf = { 'druid-bond:druid:1': ['druid-bond-companion'], 'druid-companion:druid:1': ['druid-companion-wolf'] };
  const rangerBond = { 'ranger-bond:ranger:4': ['ranger-bond-animal'] };
  const arcane = {
    'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'],
    'sorcerer-arcane-class-skill:sorcerer:1': ['sorcerer-arcane-class-skill-arcana'],
    'sorcerer-arcane-bond:sorcerer:1': ['sorcerer-bond-familiar'],
  };

  it('stacks druid 4 and ranger 4 into one level 5 wolf', () => {
    const { result, companion } = sheetOf(multi([['druid', wolf], ...repeat(3, 'druid'), ...repeat(3, 'ranger'), ['ranger', rangerBond]]));
    expect(companion).toMatchObject({ level: 5, hd: 5, bab: 3, className: 'Druid', levelParts: ['Druid 4', 'Ranger 4'] });
    expect(issues(result).filter((message) => message.includes('animal companion'))).toEqual([]);
  });

  it('keeps the ranger companion when ranger levels come first', () => {
    const rangerFirst: Taken[] = [['ranger'], ...repeat(2, 'ranger'), ['ranger', {
      'ranger-bond:ranger:4': ['ranger-bond-animal'], 'ranger-companion:ranger:4': ['ranger-companion-wolf'],
    }], ['druid', { 'druid-bond:druid:1': ['druid-bond-companion'] }]];
    const { result, companion } = sheetOf(multi(rangerFirst));
    expect(companion).toMatchObject({ level: 2, hd: 3, bab: 2, className: 'Ranger', levelParts: ['Ranger 4', 'Druid 1'] });
    expect(issues(result).filter((message) => message.includes('animal companion'))).toEqual([]);
  });

  it('stacks wizard 3 and sorcerer 2 into one level 5 familiar', () => {
    const { result, companion } = sheetOf(multi([
      ['wizard', { 'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': ['wizard-familiar-cat'] }],
      ...repeat(2, 'wizard'), ['sorcerer', arcane], ['sorcerer'],
    ]));
    expect(companion).toMatchObject({ kind: 'familiar', level: 5, hd: 5, levelParts: ['Wizard 3', 'Sorcerer 2'] });
    expect(companion.abilities.int.score).toBe(8);
    expect(issues(result).filter((message) => message.includes('Arcane bond familiar'))).toEqual([]);
  });

  it('keeps a single ranger at level 1', () => {
    expect(ranger('wolf', 4).levelParts).toEqual(['Ranger 4']);
  });
});

const cavalierHorse = {
  'cavalier-order:cavalier:1': ['cavalier-order-lion'],
  'cavalier-mount:cavalier:1': ['cavalier-mount-horse'],
};

it('H: cavalier 1 horse', () => {
  const horse = view('cavalier', 1, { 1: cavalierHorse });
  expect(horse).toMatchObject({
    label: 'Mount', subLabel: 'Cavalier mount', level: 1, hd: 2, bab: 1, hp: 13, ac: 14, cmb: 5, cmd: 16,
    saves: { fort: 5, ref: 4, will: 1 }, abilities: { int: { score: 2 } },
  });
  expect(attacks(horse)).toEqual(['Bite +3 (1d4+3)', '2 hooves -2 (1d6+1)']);
  expect(horse.special).toEqual(expect.arrayContaining(['Link', 'Combat trained', 'Light Armor Proficiency']));
  expect(horse.special).not.toContain('Share spells');
});

it('I: cavalier 4 / fighter 2 with Horse Master', () => {
  const choices = build('cavalier', 4, { 1: cavalierHorse }, { skillRanks: { ride: 1 } });
  const fighter = { classId: 'fighter', hitDieResult: 5, skillRanks: { ride: 1 }, picks: {}, replacements: [] };
  choices.advancement = [...choices.advancement.map((entry) => ({ ...entry, skillRanks: { ride: 1 } })), fighter, {
    ...fighter, picks: { 'fighter-bonus:fighter:2': ['horse-master'] },
  }];
  const result = evaluateCharacter(coreCatalog, choices);
  expect(result.progression.ownedFeatIds.has('horse-master')).toBe(true);
  const horse = evaluateCompanion(coreCatalog, choices, result);
  expect(horse).toMatchObject({ level: 6, hd: 6, bab: 4 });
  expect(horse?.special.filter((entry) => entry === 'Combat trained')).toHaveLength(1);
});
