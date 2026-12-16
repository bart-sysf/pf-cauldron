import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import type { AbilityId, Prerequisite } from '../src/catalog/types';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { prerequisiteReason, type RuleContext } from '../src/engine/prerequisites';

const book = 'Pathfinder RPG Ultimate Intrigue';
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Lawful Good', deityId: 'iomedae', favoredClassIds: [classId],
  baseScores: { str: 12, dex: 12, con: 12, int: 16, wis: 16, cha: 14 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const advance = (classId: string, picks: CharacterChoices['picks'] = {}) => ({
  classId, hitDieResult: 5, skillRanks: {}, picks, replacements: [],
});
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id);
const feat = (id: string) => coreCatalog.feats.find((entry) => entry.id === id)!;
const learned = (choices: CharacterChoices) =>
  sheet(choices).progression.classHistory.find(({ id }) => id === choices.classId)?.casting?.learned.map(({ id }) => id);
const scores = (values: Partial<Record<AbilityId, number>>) => Object.fromEntries(
  (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((id) => [id, { score: values[id] ?? 10 }]),
) as NonNullable<RuleContext['abilities']>;
const reason = (rule: Parameters<typeof prerequisiteReason>[1], classId: string, level: number, abilities: Partial<Record<AbilityId, number>>, extra: RuleContext = {}) =>
  prerequisiteReason(coreCatalog, rule, { classId, classLevels: new Map([[classId, level]]), abilities: scores(abilities), ...extra });

it('bundles Ultimate Intrigue on by default', () => {
  expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({ id: 'ui', name: 'Ultimate Intrigue catalog', book }));
  expect(createCharacter(coreCatalog).disabledSources).toEqual(['adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'carrion-crown', 'divine-anthology', 'dungeoneers-handbook', 'inner-sea-gods']);
});

it('turns off saved UI spell picks and prepared rows and restores them', () => {
  const choices = character('inquisitor', { picks: { 'spells:inquisitor:1:1': ['detect-the-faithful'] }, disabledSources: ['ui'] });
  expect(sheet(choices).issues).toContainEqual(expect.objectContaining({
    field: 'choice:spells:inquisitor:1:1:0',
    message: expect.stringContaining(`Detect the Faithful comes from ${book}, which is turned off`),
  }));
  expect(learned({ ...choices, disabledSources: [] })).toContain('detect-the-faithful');
  const prepared = [{ spellId: 'absolution', slotLevel: 4, slot: 'regular' as const }];
  const cleric = character('cleric', {
    baseScores: { str: 12, dex: 12, con: 12, int: 12, wis: 16, cha: 12 }, disabledSources: ['ui'],
    advancement: Array.from({ length: 6 }, () => advance('cleric')),
    spells: { favorites: [], classes: { cleric: { prepared: [...prepared], saved: [] } } },
  });
  expect(sheet(cleric).issues).toContainEqual(expect.objectContaining({ field: 'spells:cleric:4' }));
  expect(cleric.spells?.classes.cleric?.prepared).toEqual(prepared);
});

it('lists aphasia and gives oracles cleric levels', () => {
  expect(spell('aphasia')?.levels).toMatchObject({ wizard: 1, bard: 1, sorcerer: 1, witch: 1 });
  expect(spell('absolution')?.levels.cleric).toBe(4);
  expect(spell('break-greater')?.components?.note).toBe(
    'Material component, tracked manually: an unbroken platinum tuning fork worth 100 gp.');
  expect(spell('false-resurrection')?.components?.materials).toEqual([{ item: 'diamond-10000' }]);
});

it('checks castable spell levels', () => {
  const brilliant = { kind: 'castable-spell-level', value: 3, prepared: true } as const;
  expect(reason(brilliant, 'wizard', 5, { int: 16 })).toBeUndefined();
  expect(reason(brilliant, 'wizard', 4, { int: 18 })).toBe('Requires the ability to prepare 3rd-level spells.');
  expect(reason(brilliant, 'sorcerer', 6, { cha: 16 })).toBe('Requires the ability to prepare 3rd-level spells.');
  expect(reason({ kind: 'castable-spell-level', value: 3 }, 'sorcerer', 6, { cha: 16 })).toBeUndefined();
  expect(reason({ kind: 'castable-spell-level', value: 3 }, 'alchemist', 7, { int: 16 })).toBe('Requires the ability to cast 3rd-level spells.');
});

it('checks castable spells', () => {
  const darkness: Prerequisite = { kind: 'castable-spell', ids: ['darkness'], label: 'darkness' };
  expect(reason(darkness, 'wizard', 3, { int: 14 })).toBeUndefined();
  expect(reason(darkness, 'fighter', 5, { str: 14 })).toBe('Requires the ability to cast darkness.');
  expect(reason(darkness, 'oracle', 4, { cha: 14 })).toBeUndefined();
  const scrying = feat('superior-scryer').prerequisites.find(({ kind }) => kind === 'castable-spell')!;
  expect(reason(scrying, 'wizard', 5, { int: 16 })).toBeUndefined();
  expect(reason(scrying, 'wizard', 3, { int: 16 })).toBe('Requires the ability to cast a scrying spell.');
  const off = characterCatalog(coreCatalog, character('wizard', { disabledSources: ['ui'] }));
  expect(prerequisiteReason(off, scrying, { classLevels: new Map([['wizard', 7]]), abilities: scores({ int: 18 }) })).toBeUndefined();
});

it('blocks Call Truce and applies feat effects', () => {
  const rules = feat('call-truce').prerequisites;
  const ctx = { abilities: scores({ cha: 15 }), skillRanks: { diplomacy: 5 }, feats: new Set<string>() };
  expect(rules.map((rule) => prerequisiteReason(coreCatalog, rule, ctx)).find(Boolean)).toBe('Requires Persuasive.');
  expect(prerequisiteReason(coreCatalog, rules[0]!, { ...ctx, abilities: scores({ cha: 13 }) })).toBe('Requires Charisma 15.');
  expect(coreCatalog.feats.filter(({ id }) => coreCatalog.sourceIdByKind.feats[id] === 'ui')).toHaveLength(96 + 32);
  for (const [id, metamagic] of [['fleeting-spell', 0], ['studied-spell', 2], ['stylized-spell', 1], ['tenacious-spell', 1]] as const) {
    expect(feat(id).metamagic).toBe(metamagic);
  }
});

it('offers teamwork options with their own prerequisites', () => {
  for (const id of ['cooperative-disabling', 'my-blade-is-yours', 'timely-coordination']) {
    for (const cls of ['inquisitor', 'cavalier']) {
      expect(coreCatalog.choiceOptions.find((option) => option.id === `${cls}-teamwork-${id}`)?.effects)
        .toContainEqual({ kind: 'grant-feat', id });
    }
  }
  const option = coreCatalog.choiceOptions.find(({ id }) => id === 'inquisitor-teamwork-cooperative-disabling')!;
  const rule = option.prerequisites.find(({ kind }) => kind === 'class-feature')!;
  expect(prerequisiteReason(coreCatalog, rule, { features: new Set() })).toBe('Requires trapfinding.');
});

it('has the three style stances', () => {
  for (const id of ['fox-style', 'owl-style', 'street-style']) {
    expect(coreCatalog.features.find((entry) => entry.id === id)?.state).toMatchObject({ id, encounter: true, stance: true });
  }
});

it('replaces Crane Style with Owl Style and applies Street Smarts', () => {
  const base = character('monk', {
    picks: { 'monk-bonus-feat:monk:1': ['monk-bonus-feat-dodge'], 'human-bonus': ['skill-focus-stealth'], 'favored-benefit': ['favored-hp'] },
    baseScores: { str: 15, dex: 15, con: 12, int: 13, wis: 15, cha: 8 },
    advancement: [
      advance('fighter', { 'fighter-bonus:fighter:1': ['crane-style'] }),
      advance('fighter', { 'fighter-bonus:fighter:2': ['owl-style'] }),
    ],
  });
  base.advancement[0]!.skillRanks = { stealth: 1 };
  const active = (states: string[]) => sheet({ ...base, activeStates: states }).states.filter((s) => s.active).map((s) => s.id);
  expect(active(['crane-style', 'owl-style'])).toEqual(['owl-style']);
  const smart = character('rogue', { skillRanks: { 'knowledge-local': 1, 'sense-motive': 1 }, picks: { 'human-bonus': ['street-smarts'] } });
  const skill = (choices: CharacterChoices, id: string) => sheet(choices).skills.find((entry) => entry.id === id)!;
  for (const id of ['knowledge-local', 'sense-motive']) {
    expect(skill(smart, id).total).toBe(skill({ ...smart, disabledSources: ['ui'] }, id).total! + 2);
  }
});

it('offers the three UI teamwork feats at inquisitor 3', () => {
  const choices = character('inquisitor', { advancement: [advance('inquisitor')] });
  const third = evaluateAdvancement(coreCatalog, choices, sheet(choices), advance('inquisitor'));
  const slot = third.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'inquisitor-teamwork-feat:inquisitor:3');
  for (const id of ['cooperative-disabling', 'my-blade-is-yours', 'timely-coordination']) {
    expect(slot?.options.some((option) => option.id === `inquisitor-teamwork-${id}`)).toBe(true);
  }
  const blocked = slot?.options.find(({ id }) => id === 'inquisitor-teamwork-cooperative-disabling');
  expect(blocked?.reason).toMatch(/^Requires /);
});
