import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { prepare, prepContext, spellAvailability } from '../src/engine/spell-preparation';
import { entry } from './seeds';

// The 110 spells of the spell ledger (features/cauldron-spell-lists/spell-ledger.md in sysf-workspace): owning pack, id and
// class levels after the ledger's conversion rules. The investigator copies the alchemist levels at load time.
const expected = `
arg aboleth-s-lung cleric 2, druid 2, sorcerer 2, witch 2, wizard 2
arg absorbing-inhalation alchemist 4, druid 4, sorcerer 4, wizard 4
arg agonizing-rebuke cleric 3, inquisitor 3, witch 3
arg alchemical-tinkering cleric 2, sorcerer 1, witch 1, wizard 1
arg ancestral-regression alchemist 2, cleric 2, sorcerer 3, witch 2, wizard 3
arg battle-trance alchemist 3, cleric 4, inquisitor 3, ranger 3, witch 4
arg bestow-insight bard 2, cleric 3, inquisitor 2, sorcerer 2, witch 2, wizard 2
arg binding-earth druid 2, witch 2
arg binding-earth-mass druid 6, witch 6
arg black-mark druid 7, witch 7
arg blend alchemist 1, druid 1, magus 1, ranger 1, sorcerer 1, witch 1, wizard 1
arg blessing-of-luck-and-resolve cleric 2, inquisitor 2, paladin 2
arg blessing-of-luck-and-resolve-mass cleric 6, inquisitor 6, paladin 4
arg blinding-ray cleric 2, inquisitor 3, paladin 2
arg blood-blaze alchemist 2, cleric 2, magus 2, sorcerer 2, witch 2, wizard 2
arg blood-scent alchemist 3, cleric 3, druid 3, inquisitor 3, ranger 2, sorcerer 3, witch 3, wizard 3
arg chains-of-fire magus 6, sorcerer 6, wizard 6
arg cloud-shape druid 4, ranger 4, sorcerer 4, wizard 4
arg commune-with-birds bard 2, druid 1, ranger 1, sorcerer 2, witch 2, wizard 2
arg damnation-stride sorcerer 5, witch 5, wizard 5
arg death-candle cleric 2, inquisitor 2, witch 2
arg death-from-below bard 3, sorcerer 2, wizard 2
arg delay-disease alchemist 2, cleric 2, druid 2, inquisitor 2, paladin 2, ranger 2, witch 1
arg earth-glide alchemist 4, druid 4, sorcerer 4, wizard 4
arg enemy-s-heart cleric 2, witch 2
arg escaping-ward bard 2, inquisitor 2, magus 2, ranger 2, sorcerer 2, wizard 2
arg fearsome-duplicate bard 3, inquisitor 3, sorcerer 3, witch 3, wizard 3
arg fins-to-feet druid 3, sorcerer 3, witch 3, wizard 3
arg fire-trail alchemist 3, magus 3, sorcerer 3, wizard 3
arg firestream magus 3, sorcerer 3, wizard 3
arg forgetful-slumber bard 4, sorcerer 4, witch 4, wizard 4
arg fury-of-the-sun druid 2, witch 2
arg ghost-wolf sorcerer 4, wizard 4
arg gloomblind-bolts magus 3, sorcerer 3, witch 3, wizard 3
arg groundswell cleric 2, druid 2, magus 2, ranger 2
arg gusting-sphere druid 2, magus 2, sorcerer 2, wizard 2
arg half-blood-extraction alchemist 5, cleric 5, druid 5, sorcerer 5, witch 5, wizard 5
arg healing-warmth alchemist 4, cleric 4, druid 4, inquisitor 4
arg hellmouth-lash sorcerer 4, witch 4, wizard 4
arg imbue-with-elemental-might cleric 2, magus 2, sorcerer 2, wizard 2
arg improve-trap druid 3, inquisitor 3, ranger 2, sorcerer 3, witch 3, wizard 3
arg ironbeard cleric 1, magus 1, paladin 1, ranger 1
arg jitterbugs bard 1, sorcerer 2, wizard 2
arg karmic-blessing cleric 1, witch 1
arg life-channel cleric 2
arg linebreaker alchemist 1, inquisitor 1, magus 1, paladin 1, ranger 1
arg major-phantom-object sorcerer 5, wizard 5
arg marid-s-mastery cleric 1, druid 1, ranger 1, sorcerer 1, witch 1, wizard 1
arg miasmatic-form alchemist 4, sorcerer 4, wizard 4
arg mighty-fist-of-the-earth cleric 1, druid 1
arg minor-dream alchemist 2, bard 3, sorcerer 3, witch 2, wizard 3
arg minor-phantom-object sorcerer 4, wizard 4
arg mudball druid 1, magus 1, sorcerer 1, witch 1, wizard 1
arg nereid-s-grace druid 1, witch 1
arg nine-lives cleric 8, witch 8
arg nixie-s-lure bard 3, druid 4, sorcerer 4, witch 4, wizard 4
arg old-salt-s-curse druid 5, witch 5
arg paragon-surge alchemist 3, cleric 3, magus 4, paladin 4, sorcerer 3, witch 3, wizard 3
arg path-of-the-winds druid 6, sorcerer 6, wizard 6
arg prehensile-pilfer alchemist 3, bard 3, magus 3, sorcerer 3, wizard 3
arg raging-rubble bard 3, cleric 3, druid 3, sorcerer 3, witch 3, wizard 3
arg recharge-innate-magic alchemist 1, bard 1, cleric 1, druid 1, inquisitor 1, magus 1, sorcerer 1, witch 1, wizard 1
arg resilient-reservoir magus 3, paladin 3, sorcerer 4, witch 4, wizard 4
arg sacred-space cleric 2, paladin 2
arg savage-maw cleric 2, druid 2, inquisitor 2, magus 2, ranger 1
arg scorching-ash-form alchemist 4, sorcerer 4, wizard 4
arg sentry-skull cleric 2, sorcerer 2, witch 2, wizard 2
arg shadow-anchor bard 2, sorcerer 2, witch 2, wizard 2
arg shadowy-haven sorcerer 4, wizard 4
arg sickening-strikes alchemist 2, druid 2, magus 3, ranger 4, witch 2
arg sow-thought bard 1, sorcerer 1, witch 1, wizard 1
arg spawn-ward cleric 5, inquisitor 5
arg squeeze alchemist 2, sorcerer 2, witch 2, wizard 2
arg steal-breath bard 2, druid 2, sorcerer 2, witch 2, wizard 2
arg stone-shield cleric 1, druid 1, magus 2, sorcerer 1, wizard 1
arg strong-wings druid 1, ranger 1, sorcerer 1, witch 1, wizard 1
arg theft-ward cleric 1, inquisitor 1, sorcerer 1, witch 1, wizard 1
arg toilsome-chant bard 1
arg touch-of-combustion druid 1, inquisitor 1, magus 1, sorcerer 1, witch 1, wizard 1
arg truespeak bard 4, cleric 6, sorcerer 5, witch 5, wizard 5
arg undine-s-curse sorcerer 1, witch 1, wizard 1
arg urban-grace alchemist 1, bard 1, ranger 1, sorcerer 1, witch 1, wizard 1
arg veil-of-heaven paladin 1
arg village-veil bard 5, cleric 5, sorcerer 5, witch 5, wizard 5
arg vomit-twin alchemist 3, magus 3, sorcerer 4, wizard 4
arg ward-of-the-season cleric 4, druid 3, ranger 3, witch 3
arg web-bolt magus 1, sorcerer 1, witch 1, wizard 1
arg web-cloud sorcerer 4, witch 4, wizard 4
arg whispering-lore cleric 2, druid 1, ranger 1, witch 1
arg wind-blades druid 5, magus 5, sorcerer 5, witch 5, wizard 5
arg windy-escape bard 1, druid 1, magus 1, sorcerer 1, wizard 1
arg winter-feathers cleric 1, druid 1, inquisitor 1, ranger 1, sorcerer 1, wizard 1
uc abjuring-step alchemist 1, bard 1, magus 1, sorcerer 1, wizard 1
uc caging-bomb-admixture alchemist 6
uc languid-bomb-admixture alchemist 5
uc lightning-lash-bomb-admixture alchemist 3
uc mask-dweomer-communal witch 2
uc mutagenic-touch alchemist 4
uc shadow-bomb-admixture alchemist 2
uc targeted-bomb-admixture alchemist 1
uc viper-bomb-admixture alchemist 4
uw delectable-flesh druid 7, sorcerer 6, witch 6, wizard 6
uw grasping-vine alchemist 2, druid 2, ranger 2, sorcerer 2, witch 2, wizard 2
uw leshy-swarm bard 3, druid 3, sorcerer 3, wizard 3
uw seed-spies druid 2, ranger 2, sorcerer 3, witch 3, wizard 3
uw waft cleric 5, druid 5, magus 5, sorcerer 5, wizard 5
uw wing-bounty druid 2
uw wing-thorns alchemist 3, druid 3, magus 4, witch 3
uw wooden-wing-shield druid 4, magus 5
um oracle-s-vessel oracle 4
`;

const spell = (id: string) => coreCatalog.spells.find((candidate) => candidate.id === id);
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Neutral', favoredClassIds: [classId], disabledSources: [],
  baseScores: { str: 12, dex: 12, con: 12, int: 14, wis: 16, cha: 18 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const casting = (choices: CharacterChoices, classId: string) =>
  sheet(choices).progression.classHistory.find(({ id }) => id === classId)?.casting;
const levels = (classId: string, count: number, picks: Record<number, Record<string, string[]>> = {}) =>
  Array.from({ length: count - 1 }, (_, index) => entry(classId, picks[index + 2] ?? {}, index === 0 ? { spellcraft: 1 } : {}));
const preparable = (choices: CharacterChoices, classId: string, spellId: string, level: number) => {
  const context = prepContext(characterCatalog(coreCatalog, choices), choices, sheet(choices).progression, classId)!;
  return prepare([], spellId, { level, slot: 'regular' }, {}, context).ok;
};

it('loads the expanded spell records', () => {
  const rows = expected.trim().split('\n').map((line) => {
    const [, pack, id, list] = /^(\S+) (\S+) (.+)$/.exec(line)!;
    return { pack, id, levels: Object.fromEntries(list.split(', ').map((part) => [part.split(' ')[0], Number(part.split(' ')[1])])) };
  });
  expect(rows).toHaveLength(110);
  expect(rows.filter(({ pack }) => pack === 'arg')).toHaveLength(92);
  const texts = allSpellTexts();
  for (const row of rows) {
    const record = spell(row.id);
    expect(record, row.id).toBeDefined();
    expect(coreCatalog.sourceIdByKind.spells[row.id], row.id).toBe(row.pack);
    const { investigator, shaman: _shaman, ...own } = record!.levels;
    expect(own, row.id).toEqual(row.levels);
    expect(investigator, row.id).toBe(row.levels.alchemist);
    expect(texts.get(row.id)?.description.length, row.id).toBeGreaterThan(0);
  }
});

it('places the new spells on the class lists of the ledger examples', () => {
  expect(spell('ironbeard')?.levels).toEqual({ cleric: 1, magus: 1, paladin: 1, ranger: 1 });
  expect(spell('blend')?.levels).toMatchObject({ alchemist: 1, druid: 1, magus: 1, ranger: 1, sorcerer: 1, witch: 1, wizard: 1, investigator: 1 });
  expect(spell('targeted-bomb-admixture')?.levels).toEqual({ alchemist: 1, investigator: 1 });
  expect(spell('veil-of-heaven')?.levels).toEqual({ paladin: 1 });
  expect(spell('vomit-twin')).toMatchObject({ subschool: 'creation', descriptors: [] });
  expect(spell('hellmouth-lash')?.descriptors).toEqual(['acid', 'electricity', 'fire']);
  expect(allSpellTexts().get('ironbeard')?.description).toEqual([expect.any(String), 'Advanced Race Guide spell associated with dwarf.']);
});

it('puts Oracle\'s Vessel on the oracle list only', () => {
  expect(spell('oracle-s-vessel')?.levels).toEqual({ oracle: 4 });
  const oracle = character('oracle', {
    picks: { 'oracle-mystery:oracle:1': ['oracle-mystery-battle'], 'oracle-curse:oracle:1': ['oracle-curse-haunted'] },
    advancement: levels('oracle', 7),
  });
  expect(casting(oracle, 'oracle')?.learnableLevels?.['oracle-s-vessel']).toBe(4);
  const draft = evaluateAdvancement(characterCatalog(coreCatalog, oracle), oracle, sheet(oracle), entry('oracle'));
  const fourth = draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'spells:oracle:8:4');
  expect(fourth?.options.map(({ id }) => id)).toContain('oracle-s-vessel');
  const cleric = character('cleric', { alignment: 'Neutral Good', advancement: levels('cleric', 8) });
  expect(casting(cleric, 'cleric')?.slots[4]?.accessible).toBe(true);
  expect(preparable(cleric, 'cleric', 'oracle-s-vessel', 4)).toBe(false);
});

it('adds the audited alchemist levels', () => {
  expect(spell('shock-shield')?.levels).toMatchObject({ alchemist: 1, investigator: 1 });
  expect(spell('monstrous-physique-i')?.levels.alchemist).toBe(3);
  expect(spell('undead-anatomy-iii')?.levels.alchemist).toBe(6);
});

it('adds the audited magus levels', () => {
  expect(spell('unerring-weapon')?.levels.magus).toBe(1);
  expect(spell('wreath-of-blades')?.levels.magus).toBe(4);
  expect(spell('symbol-of-striking')?.levels.magus).toBe(5);
});

it('adds the audited witch levels', () => {
  expect(spell('named-bullet')?.levels.witch).toBe(4);
  expect(spell('deflect-blame')?.levels.witch).toBe(3);
  expect(spell('heroic-invocation')?.levels.witch).toBe(9);
});

it('applies the two Ultimate Intrigue witch corrections', () => {
  expect(spell('deceitful-veneer')?.levels).toEqual({ bard: 4, inquisitor: 4, wizard: 5 });
  expect(spell('pack-empathy')?.levels.witch).toBeUndefined();
});

const druid = (feat: string[]) => character('druid', {
  skillRanks: { spellcraft: 1 }, advancement: levels('druid', 3, { 3: { 'level-feat:character:3': feat } }),
});

it('adds the Fey Spell Lore spells to a druid list', () => {
  const lore = druid(['fey-spell-lore']);
  expect(sheet(lore).progression.feats.map(({ id }) => id)).toContain('fey-spell-lore');
  expect(casting(lore, 'druid')?.spellLevels).toMatchObject({
    'dancing-lights': 0, 'confusion-lesser': 1, 'charm-person': 2, invisibility: 3, 'bestow-curse': 4,
    'charm-monster': 5, 'curse-major': 6, 'cloak-of-dreams': 7, insanity: 8, 'irresistible-dance': 9,
  });
  expect(preparable(lore, 'druid', 'charm-person', 2)).toBe(true);
});

it('keeps the Fey Spell Lore spells off other druid lists', () => {
  const plain = druid(['alertness']);
  expect(casting(plain, 'druid')?.spellLevels?.['charm-person']).toBeUndefined();
  expect(preparable(plain, 'druid', 'charm-person', 2)).toBe(false);
});

const ranger = (extra: Record<string, string[]> = {}, feat = ['fey-spell-versatility']) => character('ranger', {
  skillRanks: { spellcraft: 1 }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 13 },
  advancement: [...levels('ranger', 4), entry('ranger', { 'level-feat:character:5': feat, ...extra })],
});

it('offers four Fey Spell Versatility choices', () => {
  const before = character('ranger', {
    skillRanks: { spellcraft: 1 }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 13 }, advancement: levels('ranger', 4),
  });
  const draft = evaluateAdvancement(characterCatalog(coreCatalog, before), before,
    sheet(before), entry('ranger', { 'level-feat:character:5': ['fey-spell-versatility'] }));
  const slots = draft.groups.flatMap(({ slots }) => slots).filter(({ id }) => id.startsWith('spells:ranger:fey:'));
  expect(slots.map(({ id, name }) => [id, name])).toEqual([
    ['spells:ranger:fey:1', 'Fey spell (1st)'], ['spells:ranger:fey:2', 'Fey spell (2nd)'],
    ['spells:ranger:fey:3', 'Fey spell (3rd)'], ['spells:ranger:fey:4', 'Fey spell (4th)'],
  ]);
  const options = (level: number) => slots[level - 1].options.map(({ id }) => id);
  expect(options(1)).toContain('charm-person');
  expect(options(2)).toContain('hold-person');
  expect(options(1)).not.toContain('hold-person');
  expect(options(1)).not.toContain('magic-missile');
  expect(options(2)).toContain('invisibility');
  expect(options(2)).not.toContain('blindness-deafness');
  expect(options(2)).toContain('disfiguring-touch');
});

it('adds a Fey Spell Versatility pick to the ranger list', () => {
  const choices = ranger({ 'spells:ranger:fey:1': ['charm-person'] });
  const result = casting(choices, 'ranger');
  expect(result?.spellLevels?.['charm-person']).toBe(1);
  expect(result?.listOrigins?.['charm-person']).toBe('Fey Spell Versatility');
  expect(result?.learned.map(({ id }) => id) ?? []).not.toContain('charm-person');
  expect(preparable(choices, 'ranger', 'charm-person', 1)).toBe(true);
  expect(preparable(ranger(), 'ranger', 'charm-person', 1)).toBe(false);
});

it('removes the Fey Spell Versatility spells with the feat', () => {
  const choices = ranger({ 'spells:ranger:fey:1': ['charm-person'] }, ['alertness']);
  expect(casting(choices, 'ranger')?.spellLevels?.['charm-person']).toBeUndefined();
  expect(preparable(choices, 'ranger', 'charm-person', 1)).toBe(false);
});

it('drops the ARG spells with their source and keeps a known one as source-disabled', () => {
  expect(characterCatalog(coreCatalog, { disabledSources: ['arg'] }).spells.some(({ id }) => id === 'blend')).toBe(false);
  const choices = character('sorcerer', {
    picks: { 'spells:sorcerer:1:1': ['blend'], 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'] },
  });
  expect(casting(choices, 'sorcerer')?.learned.map(({ id }) => id)).toContain('blend');
  const off = { ...choices, disabledSources: ['arg'] };
  expect(sheet(off).issues).toContainEqual(expect.objectContaining({
    field: 'choice:spells:sorcerer:1:1:0',
    message: expect.stringContaining('Blend comes from Pathfinder RPG Advanced Race Guide, which is turned off'),
  }));
  expect(off.picks['spells:sorcerer:1:1']).toEqual(['blend']);
});

it('marks a Fey Spell Versatility spell with its origin in preparation', () => {
  const choices = ranger({ 'spells:ranger:fey:1': ['charm-person'] });
  const context = prepContext(characterCatalog(coreCatalog, choices), choices, sheet(choices).progression, 'ranger')!;
  expect(spellAvailability(spell('charm-person')!, context, { level: 1, slot: 'regular' })).toEqual({ ok: true, note: 'Fey Spell Versatility' });
});
