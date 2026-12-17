import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { characterCatalog, turnedOffMessage } from '../src/catalog/character-catalog';
import { activationRows } from '../src/engine/activation';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { domainSpellGrants } from '../src/engine/domains';
import { acquire, ownedSpellbookSources, scribe, scribeCost } from '../src/engine/inventory';
import { prerequisiteReason } from '../src/engine/prerequisites';
import { evaluateAdvancement } from '../src/engine/progression';
import { prepare, prepContext, fillDomainSlots } from '../src/engine/spell-preparation';
import { learnableSpellLevel, witchPatronSpells } from '../src/engine/spell-progression';
import { inventoryOf, owned } from './helpers';

const arcane = 'arcane-anthology';
const divine = 'divine-anthology';
const spells = [
  ['aroden-s-magic-army', arcane, { sorcerer: 7, wizard: 7 }],
  ['aroden-s-spellsword', arcane, { bard: 4, magus: 3, sorcerer: 3, witch: 4, wizard: 3 }],
  ['artificer-s-curse', arcane, { bard: 6, cleric: 7, inquisitor: 6, sorcerer: 7, witch: 7, wizard: 7 }],
  ['banishing-blade', arcane, { inquisitor: 5, magus: 5, paladin: 4, sorcerer: 5, wizard: 5 }],
  ['celestial-healing', arcane, { cleric: 1, magus: 1, sorcerer: 1, witch: 1, wizard: 1 }],
  ['celestial-healing-greater', arcane, { cleric: 4, magus: 4, sorcerer: 4, witch: 4, wizard: 4 }],
  ['create-armaments', arcane, { bard: 4, sorcerer: 4, witch: 4, wizard: 4 }],
  ['cyclic-reincarnation', arcane, { druid: 6 }],
  ['deft-digits', arcane, { bard: 3, sorcerer: 3, wizard: 3 }],
  ['dissolution', arcane, { alchemist: 4, sorcerer: 5, wizard: 5 }],
  ['emblem-of-greed', arcane, { cleric: 6, inquisitor: 6, magus: 6, sorcerer: 6, wizard: 6 }],
  ['expeditious-construction', arcane, { druid: 1, sorcerer: 1, wizard: 1 }],
  ['find-fault', arcane, { bard: 3, inquisitor: 3, magus: 3, oracle: 3, sorcerer: 3, witch: 3, wizard: 3 }],
  ['fool-s-gold', arcane, { alchemist: 1, bard: 1, sorcerer: 2, witch: 2, wizard: 2 }],
  ['force-sword', arcane, { magus: 2, sorcerer: 2, witch: 2, wizard: 2 }],
  ['foretell-failure', arcane, { bard: 4, oracle: 4, sorcerer: 5, witch: 4, wizard: 5 }],
  ['full-pouch', arcane, { alchemist: 2, bard: 2, druid: 2, inquisitor: 3, ranger: 3, sorcerer: 2, wizard: 2 }],
  ['grand-destiny', arcane, { alchemist: 5, bard: 4, sorcerer: 5, wizard: 5 }],
  ['guardian-monument-greater', arcane, { bard: 5, inquisitor: 5, sorcerer: 5, witch: 5, wizard: 5 }],
  ['guardian-monument-lesser', arcane, { bard: 3, inquisitor: 3, magus: 3, paladin: 3, sorcerer: 3, witch: 3, wizard: 3 }],
  ['heckle', arcane, { bard: 2, magus: 3, sorcerer: 2, wizard: 2 }],
  ['human-potential', arcane, { alchemist: 2, bard: 2, sorcerer: 2, wizard: 2 }],
  ['human-potential-mass', arcane, { bard: 6, sorcerer: 6, wizard: 6 }],
  ['jatembe-s-ire', arcane, { druid: 6, sorcerer: 6, wizard: 6 }],
  ['last-azlanti-s-defending-sword', arcane, { magus: 6, sorcerer: 6, wizard: 6 }],
  ['last-azlanti-s-defending-sword-mass', arcane, { sorcerer: 9, wizard: 9 }],
  ['legendary-proportions', arcane, { alchemist: 6, druid: 7, sorcerer: 7, witch: 7, wizard: 7 }],
  ['linked-legacy', arcane, { bard: 1, sorcerer: 1, witch: 1, wizard: 1 }],
  ['liquefy', arcane, { alchemist: 3, bard: 3, druid: 4, sorcerer: 4, wizard: 4 }],
  ['mask-from-divination', arcane, { alchemist: 5, magus: 5, sorcerer: 5, witch: 5, wizard: 5 }],
  ['open-arms', arcane, { sorcerer: 5, wizard: 5 }],
  ['perfect-placement', arcane, { bard: 2, magus: 3, sorcerer: 3, witch: 3, wizard: 3 }],
  ['planar-inquiry', arcane, { cleric: 3, druid: 3, inquisitor: 3, sorcerer: 3, witch: 3, wizard: 3 }],
  ['rags-to-riches', arcane, { alchemist: 3, bard: 3, cleric: 4, sorcerer: 4, witch: 4, wizard: 4 }],
  ['rune-of-ruin', arcane, { alchemist: 4, bard: 4, inquisitor: 4, sorcerer: 5, witch: 5, wizard: 5 }],
  ['splinter-spell-resistance', arcane, { magus: 2, sorcerer: 2, witch: 2, wizard: 2 }],
  ['stage-fright', arcane, { bard: 3, inquisitor: 3, sorcerer: 3, witch: 3, wizard: 3 }],
  ['tears-to-wine', arcane, { alchemist: 1, bard: 1, cleric: 2, druid: 1, sorcerer: 2, witch: 2, wizard: 2 }],
  ['tough-crowd', arcane, { bard: 4, inquisitor: 4, sorcerer: 4, witch: 3, wizard: 4 }],
  ['transmute-golem', arcane, { alchemist: 6, sorcerer: 9, wizard: 9 }],
  ['winged-sword', arcane, { inquisitor: 3, magus: 2, paladin: 2, sorcerer: 2, wizard: 2 }],
  ['enlightened-step', divine, { cleric: 6, druid: 6 }],
  ['firewalker-s-meditation', divine, { cleric: 4, druid: 4, paladin: 3, wizard: 4 }],
  ['medusa-s-bane', divine, { sorcerer: 4, witch: 4, wizard: 4 }],
  ['rite-of-bodily-purity', divine, { cleric: 1, druid: 1, paladin: 1, ranger: 1 }],
  ['rite-of-centered-mind', divine, { cleric: 1, druid: 1, wizard: 1 }],
  ['see-beyond', divine, { cleric: 3, witch: 3, wizard: 3 }],
  ['spirit-bonds', divine, { cleric: 3, witch: 3, wizard: 3 }],
  ['visualization-of-the-body', divine, { cleric: 2, druid: 2, magus: 2, ranger: 2, wizard: 2 }],
  ['visualization-of-the-mind', divine, { cleric: 2, wizard: 2 }],
] as const;

const feats = [
  'avid-spellbook-reader',
  'mask-focus',
  'masked-by-fear',
  'masked-intent',
  'nameless-one',
  'painful-blow',
  'ritualistic-preparation',
  'bravery-in-action',
  'crowd-control',
  'divine-communion',
  'minor-miracle',
  'reward-of-the-faithful',
  'unbound-bravery',
  'undaunted-bravery',
  'spell-denial-abjuration',
  'spell-denial-conjuration',
  'spell-denial-divination',
  'spell-denial-enchantment',
  'spell-denial-evocation',
  'spell-denial-illusion',
  'spell-denial-necromancy',
  'spell-denial-transmutation',
  'divine-fighting-technique-asmodeus',
  'divine-fighting-technique-desna',
  'divine-fighting-technique-erastil',
  'divine-fighting-technique-irori',
  'divine-fighting-technique-lamashtu',
  'divine-fighting-technique-norgorber',
  'divine-fighting-technique-rovagug',
  'divine-fighting-technique-sarenrae',
  'divine-fighting-technique-torag',
  'divine-fighting-technique-urgathoa',
];

const traits = [
  'aan-trait-arodenite-historian',
  'aan-trait-arodenite-sword-training',
  'aan-trait-founders-heritage',
  'aan-trait-reassuring-advice',
  'aan-trait-scholar-of-the-analects',
  'aan-trait-siege-defender',
  'aan-trait-stabbing-spells',
  'dan-trait-acolyte-of-apocrypha',
  'dan-trait-ancestors-blade',
  'dan-trait-andolettas-consolation',
  'dan-trait-angradds-valor',
  'dan-trait-apprentice',
  'dan-trait-arcane-scholar',
  'dan-trait-avowed-inspiration',
  'dan-trait-blind-zeal',
  'dan-trait-chaldiras-luck',
  'dan-trait-crusader',
  'dan-trait-darkest-before-dawn',
  'dan-trait-enemy-of-delusion',
  'dan-trait-eye-of-arqueros',
  'dan-trait-folgrits-bounty',
  'dan-trait-folgrits-mercy',
  'dan-trait-gemstone-collector',
  'dan-trait-guardian-smite',
  'dan-trait-heedful-readiness',
  'dan-trait-living-bulwark',
  'dan-trait-masked',
  'dan-trait-meditative-rest',
  'dan-trait-mighty-protector',
  'dan-trait-mischievous-smite',
  'dan-trait-natural-magic',
  'dan-trait-oathkeepers-vow',
  'dan-trait-pristine-reputation',
  'dan-trait-redeemed-by-ragathiel',
  'dan-trait-relentless-duty',
  'dan-trait-resilient-martyr',
  'dan-trait-rousing-courage',
  'dan-trait-secret-keeper',
  'dan-trait-strength-of-submission',
  'dan-trait-student-of-history',
  'dan-trait-traditionalist-prime-ascended',
  'dan-trait-undaunted',
  'dan-trait-unshackled',
  'dan-trait-untrained-scholar',
];

const subdomains = [
  'alchemy',
  'captivation',
  'hubris',
  'insect',
  'legend',
  'lightning',
  'medicine',
  'monsoon',
  'petrification',
  'portal',
  'rites',
  'self-realization',
  'thirst',
  'thorns',
  'truth',
];

const deities = [
  'andoletta',
  'angradd',
  'arqueros',
  'chaldira',
  'folgrit',
  'kols',
  'ragathiel',
  'shizuru',
  'trudd',
  'vildeis',
  'yuelral',
];

const archetypes = [
  'paladin-archetype-iomedaen-enforcer',
  'witch-archetype-rhetorician',
  'wizard-archetype-sword-binder',
  'sorcerer-archetype-stone-warder',
];

const items = [
  'staff-of-nethys',
  'icon-of-order',
  'amulet-of-courage',
  'book-of-written-whispers',
];

const anointings = [
  'alchemist-discovery-eldritch-enhancement',
  'alchemist-discovery-essence-booster',
  'alchemist-discovery-mercurial-oil',
  'alchemist-discovery-orichalcum-dust',
];

const spellbooks = [
  'arrowsongs-sorrow',
  'arrowsongs-sorrow-with-ritual',
  'calamaes-fragment',
  'cold-irony',
  'cold-irony-with-ritual',
  'cyrusian-codex',
  'cyrusian-codex-with-ritual',
  'erages-journeymans-manual',
  'erages-journeymans-manual-with-ritual',
  'galtan-cookbook',
  'galtan-cookbook-with-ritual',
  'nyzams-remedies',
  'nyzams-remedies-with-ritual',
  'runes-of-wealth',
  'runes-of-wealth-with-ritual',
  'sarinis-workbook',
  'sarinis-workbook-with-ritual',
  'songs-of-the-linnorm-kings',
  'songs-of-the-linnorm-kings-with-ritual',
  'the-guides-analects',
  'the-guides-analects-with-ritual',
  'the-last-azlantis-analects',
  'the-last-azlantis-analects-with-ritual',
  'the-swordsmans-analects',
  'the-swordsmans-analects-with-ritual',
  'tome-of-stone-wards',
  'tome-of-stone-wards-with-ritual',
  'wisdom-of-jatembe-nine-warriors',
  'wisdom-of-jatembe-nine-warriors-with-ritual',
  'wisdom-of-jatembe-six-warriors',
  'wisdom-of-jatembe-six-warriors-with-ritual',
  'wisdom-of-jatembe-three-warriors',
  'wisdom-of-jatembe-three-warriors-with-ritual',
  'the-prying-eye',
  'the-prying-eye-with-ritual',
];

function anthologyIds(kind: string) {
  return Object.entries(coreCatalog.sourceIdByKind[kind] ?? {})
    .filter(([, pack]) => pack === arcane || pack === divine)
    .map(([id]) => id);
}

it('loads the anthology records', () => {
  expect(anthologyIds('spells').sort()).toEqual(spells.map(([id]) => id).sort());
  const texts = allSpellTexts();
  for (const [id, pack, levels] of spells) {
    expect(coreCatalog.sourceIdByKind.spells[id]).toBe(pack);
    const derived = 'alchemist' in levels ? { investigator: levels.alchemist } : {};
    const { shaman: _shaman, ...own } = coreCatalog.spells.find((entry) => entry.id === id)?.levels ?? {};
    expect(own).toEqual({ ...levels, ...derived });
    expect(texts.get(id)?.description[0]).toBeTruthy();
  }
  expect(anthologyIds('feats').sort()).toEqual(feats.sort());
  expect(anthologyIds('subdomains').sort()).toEqual(subdomains.sort());
  expect(anthologyIds('deities').sort()).toEqual(deities.sort());
  expect(anthologyIds('items').sort()).toEqual([...items, ...spellbooks].sort());

  const options = new Set(anthologyIds('choice-options'));
  for (const [grantId, ids] of [
    ['character-traits', traits],
    ['alchemist-discovery', anointings],
  ] as const) {
    expect(coreCatalog.choiceOptions.filter((option) => option.grantId === grantId && options.has(option.id))
      .map(({ id }) => id).sort()).toEqual(ids.sort());
  }
  expect(coreCatalog.choiceOptions.filter((option) => option.archetype && options.has(option.id))
    .map(({ id }) => id).sort()).toEqual(archetypes.sort());
});

it('defaults the anthology sources off for new characters', () => {
  expect(createCharacter(coreCatalog).disabledSources).toEqual([
    'adventurers-armory', 'adventurers-armory-2', arcane, 'carrion-crown', divine, 'dungeoneers-handbook', 'inner-sea-gods',
  ]);
});

const advance = (classId: string, picks: Record<string, string[]> = {}) =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks, replacements: [] });
const levels = (classId: string, level: number) => Array.from({ length: level - 1 }, () => advance(classId));
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Neutral', favoredClassIds: [classId], disabledSources: [],
  baseScores: { str: 12, dex: 12, con: 12, int: 18, wis: 16, cha: 16 }, ...extra,
});
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const casting = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === choices.classId)?.casting;
const slots = (choices: CharacterChoices) => sheet(choices).choiceGroups.flatMap(({ slots }) => slots);
const levelSlots = (choices: CharacterChoices, nextLevel: number) => {
  const before = { ...choices, advancement: levels(choices.classId, nextLevel - 1) };
  const catalog = catalogOf(before);
  return evaluateAdvancement(catalog, before, evaluateCharacter(catalog, before), advance(before.classId))
    .groups.flatMap(({ slots }) => slots);
};
const option = (choices: CharacterChoices, slot: string, id: string) =>
  slots(choices).find((candidate) => candidate.id === slot)?.options.find((candidate) => candidate.id === id);
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id)!;

it('filters both anthology packs and keeps issues for saved selections', () => {
  const selected = character('cleric', {
    deityId: 'arqueros', alignment: 'Lawful Good', picks: { 'character-traits': ['dan-trait-eye-of-arqueros'] },
  });
  const choices = { ...selected, disabledSources: [arcane, divine, 'inner-sea-gods'] };
  const enabled = catalogOf(selected);
  expect(enabled.spells.some(({ id }) => id === 'force-sword')).toBe(true);
  expect(sheet(selected).deity?.id).toBe('arqueros');
  const disabled = catalogOf(choices);
  expect(disabled.spells.some(({ id }) => id === 'force-sword' || id === 'medusa-s-bane')).toBe(false);
  expect(disabled.deities.some(({ id }) => id === 'arqueros')).toBe(false);
  expect(sheet(choices).optionalConflicts).toContainEqual(expect.objectContaining({ field: 'deity', message: expect.stringContaining('turned off') }));
  expect(slots(choices).find(({ id }) => id === 'character-traits')?.selected[0]).toMatchObject({
    id: 'dan-trait-eye-of-arqueros', effective: false, reason: expect.stringContaining('turned off'),
  });
  expect(turnedOffMessage(disabled, ['items'], 'the-swordsmans-analects')).toContain('turned off');
});

it('keeps printed spell classifications and the oracle-only spell levels', () => {
  const texts = allSpellTexts();
  expect(spell('force-sword')).toMatchObject({ school: 'evocation', descriptors: ['force'] });
  expect(texts.get('force-sword')).toMatchObject({ castingTime: '1 standard action', effect: 'one sword-shaped weapon of force' });
  expect(spell('rite-of-bodily-purity')).toMatchObject({ descriptors: ['meditative'] });
  expect(texts.get('rite-of-bodily-purity')?.description[1]).toContain('Meditative spell');
  expect(learnableSpellLevel(spell('find-fault'), 'oracle', new Set())).toBe(3);
  expect(learnableSpellLevel(spell('find-fault'), 'cleric', new Set())).toBeUndefined();
});

it('groups feat variants and checks the patron deity and alignment', () => {
  const denial = coreCatalog.feats.find(({ id }) => id === 'spell-denial-abjuration')!;
  expect(denial.parameter).toMatchObject({ baseId: 'spell-denial', target: 'abjuration' });
  const mercy = coreCatalog.feats.find(({ id }) => id === 'divine-fighting-technique-sarenrae')!;
  expect(mercy.parameter).toMatchObject({ baseId: 'divine-fighting-technique', target: 'sarenrae' });
  expect(prerequisiteReason(coreCatalog, mercy.prerequisites[0], {})).toBe('Requires Sarenrae as your deity.');
  expect(prerequisiteReason(coreCatalog, mercy.prerequisites[0], { deityId: 'sarenrae' })).toBeUndefined();
  const alignment = coreCatalog.feats.find(({ id }) => id === 'divine-communion')!.prerequisites.find(({ kind }) => kind === 'deity-alignment')!;
  expect(prerequisiteReason(coreCatalog, alignment, { deityId: 'iomedae', alignment: 'Lawful Good' })).toBeUndefined();
  expect(prerequisiteReason(coreCatalog, alignment, { deityId: 'iomedae', alignment: 'Neutral Good' }))
    .toBe("Requires your alignment to match Iomedae's (Lawful Good).");
  expect(prerequisiteReason(coreCatalog, alignment, {})).toBe('Requires a deity whose alignment matches yours.');
  expect(coreCatalog.feats.find(({ id }) => id === 'crowd-control')?.note).toMatch(/^Teamwork feat\./);
});

it('applies Eye of Arqueros and the Arcane Scholar sub-choice', () => {
  const eye = 'dan-trait-eye-of-arqueros';
  const scholar = 'dan-trait-arcane-scholar';
  expect(option(character('cleric'), 'character-traits', eye)?.reason).toBe('Requires Arqueros as your deity.');
  const choice = character('fighter', {
    deityId: 'arqueros', alignment: 'Lawful Good', picks: {
      'character-traits': [eye, scholar], [`${scholar}-choice`]: [`${scholar}-spellcraft`],
    },
  });
  expect(sheet(choice).conditionals).toContainEqual(expect.objectContaining({ target: 'skill:perception', value: 3, vs: 'alone on guard duty' }));
  expect(slots(choice).find(({ id }) => id === `${scholar}-choice`)).toMatchObject({
    name: 'Arcane Scholar skill',
    options: expect.arrayContaining([expect.objectContaining({ name: 'Knowledge (arcana)' }), expect.objectContaining({ name: 'Spellcraft' })]),
  });
  expect(sheet(choice).skills.find(({ id }) => id === 'spellcraft')).toMatchObject({ classSkill: true });
});

it("adds command to a paladin's list through Oathkeeper's Vow", () => {
  const choices = character('paladin', {
    deityId: 'kols', alignment: 'Lawful Good', advancement: levels('paladin', 4),
    picks: { 'character-traits': ['dan-trait-oathkeepers-vow'] },
  });
  const catalog = catalogOf(choices);
  expect(casting(choices)?.spellLevels?.command).toBe(1);
  const context = prepContext(catalog, choices, sheet(choices).progression, 'paladin')!;
  expect(prepare([], 'command', { level: 1, slot: 'regular' }, {}, context).ok).toBe(true);
});

const acolyte = 'dan-trait-acolyte-of-apocrypha';
const clericDomain = 'cleric-domain:cleric:1';
const lightning = 'cleric-domain-lightning';

it('lists Lightning for Gozreh and explains the prerequisite failures in order', () => {
  const first = character('cleric', { deityId: 'gozreh' });
  const trait = { 'character-traits': [acolyte] };
  expect(option(first, clericDomain, lightning)?.reason).toBe('Requires Acolyte of Apocrypha.');
  expect(option({ ...first, deityId: 'calistria' }, clericDomain, lightning)?.reason).toBe('Requires Acolyte of Apocrypha.');
  expect(option({ ...first, picks: trait }, clericDomain, lightning)).toMatchObject({ reason: undefined, subdomainOf: 'cleric-domain-air' });
  expect(option({ ...first, deityId: 'calistria', picks: trait }, clericDomain, lightning)?.reason).toBe("Calistria doesn't grant the Air domain.");
  expect(option({ ...first, deityId: 'shelyn', picks: trait }, clericDomain, lightning)?.reason).toBe("Shelyn doesn't grant the Lightning subdomain.");
  expect(option(character('druid', { picks: trait }), 'druid-bond:druid:1', 'druid-bond-lightning')?.reason)
    .toBe('Requires a deity that grants the Lightning subdomain.');
  const disabled = { ...first, picks: trait, disabledSources: [divine] };
  expect(option(disabled, clericDomain, lightning)).toBeUndefined();
  expect(option(disabled, clericDomain, 'cleric-domain-cloud')).toMatchObject({ reason: undefined });
  expect(coreCatalog.deitySubdomains.gozreh.air).toEqual(['cloud', 'wind', 'lightning']);
});

it('replaces Lightning powers and spells and preserves Hubris spell alternatives', () => {
  const choices = character('cleric', {
    deityId: 'gozreh', advancement: levels('cleric', 8),
    picks: { 'character-traits': [acolyte], [clericDomain]: [lightning, 'cleric-domain-weather'] },
  });
  const result = sheet(choices);
  expect(result.features.find(({ id }) => id === 'domain-air-electricity-resistance')).toBeUndefined();
  expect(result.features.find(({ id }) => id === 'domain-subdomain-lightning')).toMatchObject({ name: 'Lightning Rod', usesMax: 1 });
  const context = prepContext(catalogOf(choices), choices, result.progression, 'cleric')!;
  expect(fillDomainSlots([], context)).toContainEqual(expect.objectContaining({ slotLevel: 1, domain: 'lightning', spellId: 'shocking-grasp' }));
  expect(domainSpellGrants(coreCatalog, 'lightning')[2]).toEqual([{ spellId: 'flame-blade', note: 'Deals electricity damage instead of fire.' }]);
  const hubris = character('cleric', {
    deityId: 'iomedae', alignment: 'Lawful Good',
    picks: { 'character-traits': [acolyte], [clericDomain]: ['cleric-domain-hubris-glory', 'cleric-domain-law'] },
  });
  expect(sheet(hubris).skills.find(({ id }) => id === 'intimidate')?.classSkill).toBe(true);
  expect(domainSpellGrants(coreCatalog, 'hubris-glory')[2]).toEqual([
    { spellId: 'bless-weapon', note: 'Non-evil only.' }, { spellId: 'aid', note: 'Evil only.' },
  ]);
});

it('combines Shizuru’s ordinary and apocryphal subdomains', () => {
  const choices = character('cleric', { deityId: 'shizuru', alignment: 'Lawful Good' });
  for (const id of ['heroism', 'honor']) expect(option(choices, clericDomain, `cleric-domain-${id}`)).toMatchObject({ reason: undefined });
  expect(option(choices, clericDomain, 'cleric-domain-legend')?.reason).toBe('Requires Acolyte of Apocrypha.');
  expect(option({ ...choices, picks: { 'character-traits': [acolyte] } }, clericDomain, 'cleric-domain-legend'))
    .toMatchObject({ reason: undefined });
  expect(coreCatalog.deities.find(({ id }) => id === 'kols')?.allowedAlignments).toEqual(['Lawful Neutral', 'Lawful Good', 'Neutral', 'Lawful Evil']);
});

const enforcer = (level: number) => character('paladin', {
  deityId: 'iomedae', alignment: 'Lawful Good', advancement: levels('paladin', level),
  picks: { 'paladin-archetype:paladin:1': ['paladin-archetype-iomedaen-enforcer'] },
});

it('applies the Iomedaen Enforcer features and smite state', () => {
  const choices = enforcer(4);
  const result = sheet(choices);
  expect(result.features).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Detect chaos' }), expect.objectContaining({ name: 'Smite chaos', usesMax: 2 }),
  ]));
  expect(result.features.some(({ name }) => ['Detect evil', 'Smite evil'].includes(name))).toBe(false);
  expect(result.states).toContainEqual(expect.objectContaining({ id: 'smite-chaos', name: 'Smiting' }));
  expect(sheet({ ...choices, activeStates: ['smite-chaos'] }).stats.ac).toBeGreaterThan(result.stats.ac!);
  expect(result.progression.classSkills.has('intimidate')).toBe(true);
  expect(result.progression.classSkills.has('knowledge-local')).toBe(true);
  expect(result.progression.classSkills.has('diplomacy')).toBe(false);
  expect(result.progression.classSkills.has('knowledge-nobility')).toBe(false);
  const advanced = sheet(enforcer(14));
  expect(advanced.features.some(({ name }) => name === 'Aura of order')).toBe(true);
  expect(advanced.features.some(({ name }) => name === 'Aura of faith')).toBe(false);
});

it('applies damage reduction against chaos for the Iomedaen Enforcer', () => {
  for (const [level, amount] of [[17, 5], [20, 10]]) {
    const defenses = sheet(enforcer(level)).defenses.map(({ label }) => label);
    expect(defenses).toContain(`DR ${amount}/chaos`);
    expect(defenses).not.toContain(`DR ${amount}/evil`);
    expect(defenses.some((label) => label.includes('compulsion'))).toBe(true);
  }
});

it('replaces the witch’s initial hex and patron spells as a Rhetorician', () => {
  const id = 'witch-archetype-rhetorician';
  const choices = character('witch', {
    advancement: levels('witch', 4), picks: {
      'witch-archetype:witch:1': [id], 'witch-patron:witch:1': ['witch-patron-strength'],
    },
  });
  expect(slots(choices).some(({ id }) => id === 'witch-hex:witch:1')).toBe(false);
  const result = sheet(choices);
  expect(result.features.map(({ name }) => name)).toEqual(expect.arrayContaining(['Debater', 'Public speaker']));
  expect(result.skills.filter(({ id }) => id.startsWith('perform-')).every(({ classSkill }) => classSkill)).toBe(true);
  expect(casting(choices)?.granted.map(({ id }) => id)).toEqual(expect.arrayContaining(['confusion-lesser', 'detect-thoughts']));
  for (const patron of ['witch-patron-strength', 'witch-patron-water']) {
    expect(witchPatronSpells(coreCatalog, 4, new Set([id, patron])).map(({ spell }) => spell)).toEqual(['confusion-lesser', 'detect-thoughts']);
  }
});

it('binds a sword and removes school, bond, opposition and the level 10 feat', () => {
  const choices = character('wizard', {
    advancement: levels('wizard', 4), picks: {
      'wizard-archetype:wizard:1': ['wizard-archetype-sword-binder'],
      'wizard-sword-binder-sword:wizard:1': ['wizard-sword-binder-sword-longsword'],
    },
  });
  const result = sheet(choices);
  expect(result.proficiencies.has('longsword')).toBe(true);
  expect(slots(choices).find(({ id }) => id === 'wizard-sword-binder-sword:wizard:1')?.name).toBe('Bonded sword');
  expect(slots(choices).some(({ id }) => /^wizard-(school|opposition|bond)/.test(id))).toBe(false);
  expect(casting(choices)?.slots.every(({ extra }) => extra === 0)).toBe(true);
  expect(result.features.find(({ name }) => name === 'Sword of the mage')?.usesMax).toBe(9);
  const withoutEquipment = catalogOf({ ...choices, disabledSources: ['ue'] });
  expect(turnedOffMessage(withoutEquipment, ['choice-options'], 'wizard-sword-binder-sword-katana')).toContain('Ultimate Equipment');
  const high = { ...choices, advancement: levels('wizard', 20) };
  expect(sheet(high).features.some(({ name }) => name === 'Telekinetic sword')).toBe(true);
  expect([5, 10, 15, 20].flatMap((level) => levelSlots(choices, level).filter(({ id }) => id.startsWith('wizard-bonus:')).map(({ id }) => id))).toEqual([
    'wizard-bonus:wizard:5', 'wizard-bonus:wizard:15', 'wizard-bonus:wizard:20',
  ]);
});

it('applies Stone Warder only with the listed bloodlines and removes just the level 3 spell', () => {
  const id = 'sorcerer-archetype-stone-warder';
  const grant = 'sorcerer-archetype:sorcerer:1';
  const base = character('sorcerer');
  expect(option(base, grant, id)?.reason).toBe('Requires an earth bloodline (copper draconic or earth elemental).');
  const picks = { 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-elemental'], 'sorcerer-element:sorcerer:1': ['sorcerer-element-earth'] };
  expect(option({ ...base, picks }, grant, id)?.reason).toBeUndefined();
  const choices = { ...base, advancement: levels('sorcerer', 5), picks: { ...picks, [grant]: [id] } };
  const result = sheet(choices);
  expect(result.features.some(({ name }) => /eschew materials/i.test(name))).toBe(false);
  expect(result.features.find(({ name }) => name === 'Rune of warding')?.usesMax).toBe(6);
  expect(result.features.find(({ name }) => name === 'Power of stone')?.values).toContainEqual(expect.objectContaining({ text: '+2' }));
  const bonus = casting(choices)?.granted.map(({ id }) => id);
  expect(bonus).toContain('scorching-ray');
  expect(bonus).not.toContain('burning-hands');
  const changedBloodline = sheet({ ...choices, picks: { ...choices.picks, 'sorcerer-bloodline:sorcerer:1': ['sorcerer-bloodline-arcane'] } });
  expect(changedBloodline.features.some(({ name }) => name === 'Eschew Materials')).toBe(true);
  expect(changedBloodline.features.some(({ name }) => name === 'Power of stone')).toBe(false);
  expect([7, 13, 19].flatMap((level) => levelSlots(choices, level).filter(({ id }) => id.startsWith('sorcerer-bloodline-feat:')).map(({ id }) => id))).toEqual([
    'sorcerer-bloodline-feat:sorcerer:13', 'sorcerer-bloodline-feat:sorcerer:19',
  ]);
});

it('sells the four magic items and exposes their activations on the sheet', () => {
  const ids = { id: 't1', key: 'purchased', at: '2026-12-04T00:00:00Z' };
  const shop = inventoryOf([], 20_000_000);
  for (const [itemId, price] of [
    ['staff-of-nethys', 13155000], ['icon-of-order', 2617000],
    ['amulet-of-courage', 600000], ['book-of-written-whispers', 600000],
  ] as const) {
    const bought = acquire(shop, coreCatalog, { itemId, quantity: 1, size: 'medium' }, ids);
    expect(bought).toMatchObject({ ok: true, inventory: { coins: shop.coins - price } });
  }
  expect(coreCatalog.items.find(({ id }) => id === 'icon-of-order')).toMatchObject({ type: 'shield', bonus: 2, fixed: { enhancement: 2 } });
  const inventory = inventoryOf([
    owned('staff-of-nethys', 'equipped', { grip: 'main' }),
    owned('icon-of-order'), owned('amulet-of-courage', 'equipped', { worn: 'neck' }),
    owned('book-of-written-whispers', 'carried'),
  ]);
  const powers = activationRows(coreCatalog, character('wizard', { inventory }));
  expect(powers).toEqual(expect.arrayContaining([
    expect.objectContaining({ power: 'arcane-sight', rules: expect.stringContaining('1 charge') }),
    expect.objectContaining({ power: 'prying-eyes', rules: expect.stringContaining('2 charges') }),
    expect.objectContaining({ power: 'protection-from-chaos', rules: expect.stringContaining('Once per day') }),
    expect.objectContaining({ power: 'remove-fear', trigger: expect.stringContaining('fear') }),
    expect.objectContaining({ power: 'send', resource: expect.stringContaining('25') }),
  ]));
});

it('requires alchemist level 8 for Essence Booster and shares the anointing pool', () => {
  const slot = 'alchemist-discovery:alchemist:2';
  const choices = character('alchemist', { advancement: [advance('alchemist', { [slot]: [anointings[0]] })] });
  expect(levelSlots(choices, 2).find(({ id }) => id === slot)?.options.find(({ id }) => id === 'alchemist-discovery-essence-booster')?.reason)
    .toBe('Requires Alchemist level 8.');
  expect(sheet(choices).features.find(({ id }) => id === 'alchemist-anointing')?.usesMax).toBe(5);
});

it('uses owned spellbooks to find Force Sword and Galtan Cookbook formulae', () => {
  const sword = 'the-swordsmans-analects';
  const inventory = inventoryOf([owned(sword, 'carried'), owned('galtan-cookbook', 'carried')], 50_000);
  expect(coreCatalog.items.find(({ id }) => id === sword)).toMatchObject({
    price: 25000, spellbook: { spells: expect.arrayContaining([{ id: 'force-sword', level: 2 }]) },
  });
  expect(coreCatalog.items.find(({ id }) => id === `${sword}-with-ritual`)).toMatchObject({
    price: 40000, spellbook: { ritual: { name: 'Shielding Weapon (Su)' } },
  });
  expect(ownedSpellbookSources(coreCatalog, inventory, 'force-sword')).toEqual(["The Swordsman's Analects"]);
  expect(ownedSpellbookSources(coreCatalog, inventory, 'arcane-sight')).toEqual(['Galtan Cookbook']);
  expect(ownedSpellbookSources(catalogOf(character('wizard', { disabledSources: [arcane] })), inventory, 'force-sword')).toEqual([]);
  expect(scribeCost(2)).toBe(4000);
  expect(scribe(inventory, coreCatalog, 'force-sword', 'spellbook', { book: new Set() }, {
    id: 't2', key: 'copied', at: '2026-12-04T00:00:00Z',
  })).toMatchObject({ ok: true, inventory: { coins: 46_000 } });
});
