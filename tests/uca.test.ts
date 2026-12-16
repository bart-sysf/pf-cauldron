import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const character = (traits: string[] = [], extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'fighter',
  raceId: 'human', alignment: 'Lawful Good', favoredClassIds: ['fighter'],
  baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 8 },
  picks: { 'character-traits': traits }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const slot = (result: ReturnType<typeof sheet>, id = 'character-traits') =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const option = (result: ReturnType<typeof sheet>, id: string, slotId = 'character-traits') =>
  slot(result, slotId)?.options.find((entry) => entry.id === id);

// Requirement 1
it('bundles Ultimate Campaign on by default', () => {
  expect(coreCatalog.manifests).toContainEqual({
    id: 'uca', name: 'Ultimate Campaign catalog', book: 'Pathfinder RPG Ultimate Campaign', category: 'rulebook',
    version: '1.0.0', ruleset: 'pf1e', license: 'OGL-1.0a', sourceUrl: 'https://aonprd.com/Traits.aspx',
  });
  expect(createCharacter(coreCatalog).disabledSources).toEqual(['adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'carrion-crown', 'divine-anthology', 'dungeoneers-handbook', 'inner-sea-gods']);
});

// Requirement 2
it('hides Ultimate Campaign entries and explains saved picks when the source is off', () => {
  const choices = character(['uca-trait-seeker'], { disabledSources: ['uca'] });
  const result = sheet(choices);
  expect(slot(result)?.options.some(({ id }) => id.startsWith('uca-trait-'))).toBe(false);
  expect(slot(result)?.selected[0]).toMatchObject({
    effective: false,
    reason: 'Seeker comes from Pathfinder RPG Ultimate Campaign, which is turned off for this character. Remove or change it, or turn Pathfinder RPG Ultimate Campaign back on from the Sources page.',
  });
  expect(slot(result, 'drawbacks')).toBeUndefined();
  const catalog = characterCatalog(coreCatalog, choices);
  expect(catalog.feats.some(({ id }) => id.endsWith('-story'))).toBe(false);
});

// Requirement 4
it('keeps reprinted APG traits while either book is on', () => {
  const apgOff = sheet(character(['apg-trait-reactionary'], { disabledSources: ['apg'] }));
  expect(option(apgOff, 'apg-trait-reactionary')).toMatchObject({ source: 'Pathfinder RPG Ultimate Campaign' });
  expect(slot(apgOff)?.selected[0]).toMatchObject({ effective: true });
  expect(apgOff.stats.initiative).toBe(sheet(character()).stats.initiative! + 2);
  expect(apgOff.features).toContainEqual(expect.objectContaining({ id: 'trait-reactionary', group: 'Traits' }));
  const temple = sheet(character([], { disabledSources: ['apg'] }));
  expect(slot(temple, 'apg-trait-child-of-the-temple-choice')).toBeUndefined();
  const withTemple = sheet(character(['apg-trait-child-of-the-temple'], { disabledSources: ['apg'] }));
  expect(slot(withTemple, 'apg-trait-child-of-the-temple-choice')?.options).toHaveLength(2);

  const ucaOff = sheet(character([], { disabledSources: ['uca'] }));
  expect(option(ucaOff, 'apg-trait-reactionary')).toMatchObject({ source: "Pathfinder RPG Advanced Player's Guide" });

  const bothOff = sheet(character(['apg-trait-reactionary'], { disabledSources: ['apg', 'uca'] }));
  expect(option(bothOff, 'apg-trait-reactionary')).toBeUndefined();
  expect(slot(bothOff)?.selected[0]).toMatchObject({
    effective: false,
    reason: "Reactionary comes from Pathfinder RPG Advanced Player's Guide, which is turned off for this character. Remove or change it, or turn Pathfinder RPG Advanced Player's Guide back on from the Sources page.",
  });
  const catalog = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(catalog.feats.some(({ id }) => id === 'additional-traits')).toBe(false);
});

// Requirement 9
it('lets a drawback add one trait pick', () => {
  const none = sheet(character());
  expect(slot(none)?.allowed).toBe(2);
  const paranoid = character(['apg-trait-reactionary', 'apg-trait-rich-parents', 'uca-trait-seeker'], {
    picks: {
      'character-traits': ['apg-trait-reactionary', 'apg-trait-rich-parents', 'uca-trait-seeker'],
      drawbacks: ['uca-drawback-paranoid'],
    },
  });
  expect(slot(sheet(paranoid))).toMatchObject({ allowed: 3, used: 3 });
  const both = character([], {
    picks: { 'character-traits': [], drawbacks: ['uca-drawback-paranoid'], 'level-one': ['additional-traits'] },
  });
  expect(slot(sheet(both))?.allowed).toBe(5);
  const removed = sheet({ ...paranoid, picks: { ...paranoid.picks, drawbacks: [] } });
  expect(slot(removed)).toMatchObject({ allowed: 2, used: 3 });
});

// Requirement 12
it('applies the Unforgotten completion benefit only when the goal is completed', () => {
  const picks = { 'level-one': ['unforgotten-story'] };
  const open = sheet(character([], { picks }));
  const base = sheet(character());
  expect(open.stats.will).toBe(base.stats.will! + 1);
  expect(open.stats.fort).toBe(base.stats.fort);
  const done = sheet(character([], { picks, activeStates: ['unforgotten-story-goal'] }));
  expect(done.stats.fort).toBe(base.stats.fort! + 1);
  expect(done.stats.ref).toBe(base.stats.ref! + 1);
  expect(done.stats.will).toBe(base.stats.will! + 1);
});

const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!;
const baseline = sheet(character());

// Requirement 5
it('offers the new traits with their list, source and prerequisites', () => {
  const result = sheet(character());
  const traits = slot(result)!.options.filter(({ id }) => id.startsWith('uca-trait-'));
  expect(traits).toHaveLength(138);
  expect(traits.every(({ source }) => source === 'Pathfinder RPG Ultimate Campaign')).toBe(true);
  expect(option(result, 'uca-trait-seeker')).toMatchObject({ traitList: 'social' });
  expect(option(result, 'uca-trait-almost-human')?.reason).toBe('Requires Half-Orc as your race.');
  expect(option(sheet(character([], { raceId: 'half-orc' })), 'uca-trait-almost-human')?.reason).toBeUndefined();
  expect(option(result, 'uca-trait-corpse-cannibal')?.reason).toBe('Requires Urgathoa as your deity.');
  const second = sheet(character(['uca-trait-seeker', 'uca-trait-bastard']));
  expect(option(second, 'uca-trait-bastard')?.reason).toBe('You already have a social trait: Seeker.');
});

// Requirement 6
it('applies the effects of the new traits', () => {
  const seeker = sheet(character(['uca-trait-seeker']));
  expect(skill(seeker, 'perception')).toMatchObject({ classSkill: true, total: skill(baseline, 'perception').total! + 1 });
  expect(seeker.features).toContainEqual(expect.objectContaining({
    id: 'uca-trait-seeker', group: 'Traits', summary: '+1 trait bonus on Perception, which is always a class skill.',
  }));
  const temper = sheet(character(['uca-trait-arcane-temper']));
  expect(temper.stats.initiative).toBe(baseline.stats.initiative! + 1);
  const both = sheet(character(['uca-trait-arcane-temper', 'apg-trait-reactionary']));
  expect(slot(both)?.selected.every(({ effective }) => effective)).toBe(true);
  expect(both.stats.initiative).toBe(baseline.stats.initiative! + 2);
  expect(sheet(character(['uca-trait-air-touched'])).defenses.map(({ label }) => label))
    .toContain('DR 1/— against air creatures and air attacks');
  expect(sheet(character(['uca-trait-ordinary'])).conditionals).toContainEqual(
    expect.objectContaining({ target: 'skill:stealth', value: 4, vs: 'to hide in a crowd' }));
  expect(skill(sheet(character(['uca-trait-principled'])), 'bluff').total).toBe(skill(baseline, 'bluff').total! - 2);
});

// Requirement 7
it('opens the trait choices and applies each option', () => {
  const pick = (trait: string, option: string, extra: Partial<CharacterChoices> = {}) => sheet(character([trait], {
    ...extra, picks: { 'character-traits': [trait], [`${trait}-choice`]: [option] },
  }));
  const influence = pick('uca-trait-influence', 'uca-trait-influence-diplomacy');
  expect(skill(baseline, 'diplomacy').classSkill).toBe(false);
  expect(skill(influence, 'diplomacy')).toMatchObject({ classSkill: true, total: skill(baseline, 'diplomacy').total! + 1 });
  const sleight = pick('uca-trait-criminal', 'uca-trait-criminal-sleight-of-hand');
  expect(skill(sleight, 'sleight-of-hand').classSkill).toBe(true);
  const dragons = pick('uca-trait-blood-of-dragons', 'uca-trait-blood-of-dragons-low-light-vision');
  expect(dragons.progression.ownedFeatureIds.has('low-light-vision')).toBe(true);
  expect(baseline.progression.ownedFeatureIds.has('low-light-vision')).toBe(false);
  const linguist = pick('uca-trait-unintentional-linguist', 'uca-trait-unintentional-linguist-celestial');
  expect(linguist.languages.automatic).toContain('celestial');
  const sizes = Object.fromEntries(['mentored', 'artisan', 'simple-disciple', 'talented'].map((trait) => [
    trait, slot(sheet(character([`uca-trait-${trait}`])), `uca-trait-${trait}-choice`)?.options.length,
  ]));
  expect(sizes).toEqual({ mentored: 62, artisan: 21, 'simple-disciple': 53, talented: 9 });
  expect(slot(sheet(character()), 'uca-trait-mentored-choice')).toBeUndefined();
});

// Requirements 8 and 10
it('offers 17 drawbacks and lists the chosen one under Traits', () => {
  const result = sheet(character());
  expect(slot(result, 'drawbacks')).toMatchObject({ name: 'Drawback', allowed: 1, poolKind: 'options' });
  expect(slot(result, 'drawbacks')!.options).toHaveLength(17);
  expect(result.choiceGroups.find(({ id }) => id === 'drawbacks')).toMatchObject({ name: 'Drawbacks' });
  const apgOff = sheet(character([], { disabledSources: ['apg'] }));
  expect(slot(apgOff, 'drawbacks')?.options).toHaveLength(17);
  const sentimental = sheet(character([], { picks: { drawbacks: ['uca-drawback-sentimental'] } }));
  expect(sentimental.features).toContainEqual(expect.objectContaining({ id: 'uca-drawback-sentimental', group: 'Traits' }));
  expect(sentimental.conditionals).toContainEqual(expect.objectContaining({ target: 'skill:perception', value: -2, vs: 'to avoid being surprised' }));
  expect(sentimental.conditionals).toContainEqual(expect.objectContaining({ target: 'ref', value: -2, vs: 'traps and hazards' }));
  const doubt = sheet(character([], { picks: { drawbacks: ['uca-drawback-pride'] } }));
  expect(doubt.conditionals).toContainEqual(expect.objectContaining({ target: 'skill:diplomacy', value: -2 }));
});

// Requirement 11
it('lists story feats with their goal and checks the structured prerequisites', () => {
  const feats = (extra: Partial<CharacterChoices> = {}) => slot(sheet(character([], extra)), 'level-one')!.options;
  const vengeance = feats().find(({ id }) => id === 'vengeance-story')!;
  expect(vengeance.source).toBe('Pathfinder RPG Ultimate Campaign');
  expect(vengeance.detail.slice(0, 2)).toEqual(['Story feat', 'Goal: Thwart the chosen foe.']);
  expect(feats().filter(({ id }) => id.endsWith('-story'))).toHaveLength(26);
  expect(feats().find(({ id }) => id === 'stronghold-story')?.reason).toBe('Requires Leadership.');
  expect(feats().find(({ id }) => id === 'prophet-story')?.reason).toBe('Requires the ability to cast divine spells.');
  expect(feats({ classId: 'cleric' }).find(({ id }) => id === 'prophet-story')?.reason).toBeUndefined();
  const bonus = sheet(character([], { classId: 'fighter' })).choiceGroups.flatMap(({ slots }) => slots)
    .find(({ id }) => id.includes('fighter') && id.includes('feat'));
  expect(bonus?.options.some(({ id }) => id.endsWith('-story'))).not.toBe(true);
});

// Requirement 12
it('shows each story feat with a Goal completed state and applies it when switched on', () => {
  const picks = { 'level-one': ['vengeance-story'] };
  const open = sheet(character([], { picks }));
  const feature = open.features.find(({ id }) => id === 'vengeance-story')!;
  expect(feature).toMatchObject({
    group: 'Vengeance', state: { id: 'vengeance-story-goal', name: 'Goal completed', active: false, story: true },
    values: [{ label: 'Goal', text: 'Thwart the chosen foe.' }, { label: 'Completion', text: expect.stringContaining('+1 on all saving throws') }],
  });
  expect(open.states.find(({ id }) => id === 'vengeance-story-goal')).toMatchObject({ story: true, active: false });
  expect(open.stats.fort).toBe(baseline.stats.fort);
  const done = sheet(character([], { picks, activeStates: ['vengeance-story-goal'] }));
  expect(done.stats.fort).toBe(baseline.stats.fort! + 1);
  expect(done.stats.ref).toBe(baseline.stats.ref! + 1);
  expect(done.stats.will).toBe(baseline.stats.will! + 1);
  expect(done.features.find(({ id }) => id === 'vengeance-story')?.state?.active).toBe(true);
  expect(done.conditionals).toContainEqual(expect.objectContaining({ target: 'saves', vs: 'against your chosen foe and its minions', value: 1 }));
  const arisen = (activeStates: string[]) => sheet(character([], { picks: { 'level-one': ['arisen-story'] }, activeStates }));
  expect(arisen([]).conditionals.some(({ vs }) => vs === 'death and fear effects')).toBe(false);
  expect(arisen(['arisen-story-goal']).conditionals).toContainEqual(expect.objectContaining({ target: 'saves', value: 2, vs: 'death and fear effects' }));
  const off = sheet(character(['uca-trait-seeker'], { picks, activeStates: ['vengeance-story-goal'], disabledSources: ['uca'] }));
  expect(off.stats.fort).toBe(baseline.stats.fort);
});

// Requirement 13
it('warns about a second uncompleted story feat without blocking it', () => {
  const feats = (picks: string[], activeStates: string[] = []) => sheet(character([], {
    picks: { 'level-one': picks.slice(0, 1), 'level-feat:character:3': picks.slice(1) }, activeStates,
  }));
  const owned = feats(['vengeance-story']);
  const candidates = slot(owned, 'level-one')!.options;
  expect(candidates.find(({ id }) => id === 'liberator-story')).toMatchObject({ reason: undefined });
  expect(candidates.find(({ id }) => id === 'liberator-story')?.detail[0])
    .toBe('Warning: Vengeance is not completed yet. Ultimate Campaign allows one uncompleted story feat at a time.');
  expect(candidates.find(({ id }) => id === 'vengeance-story')?.detail[0]).toBe('Story feat');
  expect(candidates.find(({ id }) => id === 'power-attack')?.detail[0]).not.toMatch(/^Warning/);
  const completed = sheet(character([], { picks: { 'level-one': ['vengeance-story'] }, activeStates: ['vengeance-story-goal'] }));
  expect(slot(completed, 'level-one')!.options.find(({ id }) => id === 'liberator-story')?.detail[0]).toBe('Story feat');
});

it('adds a note to every open story feature when two are open', () => {
  const baseLevel = { classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] };
  const choices = character([], {
    picks: { 'level-one': ['vengeance-story'] },
    advancement: [baseLevel, { ...baseLevel, picks: { 'level-feat:character:3': ['liberator-story'] } }],
  });
  const result = sheet(choices);
  const note = { label: 'Note', text: 'Ultimate Campaign allows one uncompleted story feat at a time.' };
  const stories = result.features.filter(({ id }) => id.endsWith('-story'));
  expect(stories.map(({ id }) => id).sort()).toEqual(['liberator-story', 'vengeance-story']);
  for (const feature of stories) expect(feature.values).toContainEqual(note);
  const one = sheet({ ...choices, activeStates: ['vengeance-story-goal'] });
  expect(one.features.filter(({ id }) => id.endsWith('-story')).some(({ values }) => values.some(({ label }) => label === 'Note'))).toBe(false);
});
