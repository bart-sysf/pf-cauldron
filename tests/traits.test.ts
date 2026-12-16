import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { choiceGroupsForSection } from '../src/engine/character-sections';
import { startingGold, startingWealthAdjustment } from '../src/engine/inventory';

const character = (traits: string[] = [], extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'fighter',
  raceId: 'human', alignment: 'Lawful Good', favoredClassIds: ['fighter'],
  baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 8 },
  picks: { 'character-traits': traits }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const slot = (result: ReturnType<typeof sheet>, id = 'character-traits') =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const option = (result: ReturnType<typeof sheet>, id: string) => slot(result)?.options.find((entry) => entry.id === id);

it('defaults Carrion Crown off when creating a character with the bundled catalog', () => {
  expect(createCharacter(coreCatalog).disabledSources).toEqual(['adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'carrion-crown', 'divine-anthology', 'dungeoneers-handbook', 'inner-sea-gods']);
  expect(createCharacter().disabledSources).toBeUndefined();
});

it('hides disabled campaign traits and explains saved campaign picks', () => {
  const result = sheet(character(['cc-trait-chance-savior'], { disabledSources: ['carrion-crown'] }));
  expect(slot(result)?.options.some(({ id }) => id.startsWith('cc-trait-'))).toBe(false);
  expect(slot(result)?.selected[0]).toMatchObject({
    effective: false,
    reason: "Chance Savior comes from Carrion Crown Player's Guide, which is turned off for this character. Remove or change it, or turn Carrion Crown Player's Guide back on from the Sources page.",
  });
});

it('offers Carrion Crown campaign traits to a cleric with APG turned off', () => {
  const result = sheet(character(['cc-trait-chance-savior'], { classId: 'cleric', disabledSources: ['apg', 'uca'] }));
  expect(slot(result)).toMatchObject({ allowed: 2, used: 1, selected: [{ effective: true }] });
  expect(option(result, 'cc-trait-teachers-pet')).toMatchObject({ traitList: 'campaign' });
  expect(option(result, 'apg-trait-reactionary')).toBeUndefined();
  const bothOff = sheet(character(['cc-trait-chance-savior'], { disabledSources: ['apg', 'uca', 'carrion-crown', 'adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'divine-anthology', 'inner-sea-gods'] }));
  expect(slot(bothOff)?.poolKind).toBe('unavailable');
});

it('hides empty feat categories and keeps saved trait conflicts reachable', () => {
  const result = sheet(character());
  const groups = choiceGroupsForSection(result.choiceGroups, 'feats');
  expect(groups.map(({ id }) => id)).not.toContain('character-trait-choices');
  expect(groups.every(({ allowed, used, granted }) => allowed || used || granted.length)).toBe(true);
  const withConflict = sheet(character([], {
    picks: { 'cc-trait-teachers-pet-choice': ['cc-trait-teachers-pet-knowledge-history'] },
  }));
  expect(choiceGroupsForSection(withConflict.choiceGroups, 'feats').find(({ id }) => id === 'character-trait-choices'))
    .toMatchObject({ used: 1, allowed: 0 });
});

it('uses the first pick in each trait list and prevents the second from taking effect', () => {
  const result = sheet(character(['apg-trait-reactionary', 'apg-trait-anatomist']));
  const reason = 'You already have a combat trait: Reactionary.';
  expect(option(result, 'apg-trait-reactionary')?.detail[0]).toBe('Combat trait');
  expect(option(result, 'apg-trait-anatomist')?.reason).toBe(reason);
  expect(slot(result)?.selected[1]).toMatchObject({ effective: false, reason });
  expect(result.features).toContainEqual(expect.objectContaining({ id: 'trait-reactionary', group: 'Traits' }));
  expect(result.features.some(({ id }) => id === 'trait-anatomist')).toBe(false);
});

it('lets Adopted bypass the race prerequisite for a race trait', () => {
  const dwarf = { raceId: 'dwarf' };
  expect(option(sheet(character([], dwarf)), 'apg-trait-warrior-of-old')?.reason).toBe('Requires Elf as your race.');
  expect(slot(sheet(character(['apg-trait-adopted', 'apg-trait-warrior-of-old'], dwarf)))?.selected[1].effective).toBe(true);
});

it('requires the named deity for religion traits', () => {
  expect(option(sheet(character()), 'apg-trait-starchild')?.reason).toBe('Requires Desna as your deity.');
  expect(option(sheet(character([], { deityId: 'desna' })), 'apg-trait-starchild')?.reason).toBeUndefined();
});

it("offers ten Knowledge choices for Teacher's Pet and applies the selected skill", () => {
  const id = 'cc-trait-teachers-pet-choice';
  const choices = character([], {
    skillRanks: { 'knowledge-history': 1 },
    picks: { 'character-traits': ['cc-trait-teachers-pet'], [id]: ['cc-trait-teachers-pet-knowledge-history'] },
  });
  const result = sheet(choices);
  expect(slot(result, id)?.options).toHaveLength(10);
  expect(result.skills.find((skill) => skill.id === 'knowledge-history')).toMatchObject({ classSkill: true, total: 6 });
  expect(slot(sheet(character()), id)).toBeUndefined();
  const leftover = sheet(character([], { picks: { [id]: ['cc-trait-teachers-pet-knowledge-history'] } }));
  expect(slot(leftover, id)?.reason).toBe("Requires Teacher's Pet. Clear this choice.");

  const inactive = [
    { ...choices, disabledSources: ['carrion-crown'] },
    { ...choices, picks: { ...choices.picks, 'character-traits': ['cc-trait-chance-savior', 'cc-trait-teachers-pet'] } },
  ];
  for (const character of inactive) {
    const result = sheet(character);
    expect(slot(result, id)?.selected[0].effective).toBe(false);
    expect(result.skills.find((skill) => skill.id === 'knowledge-history')?.classSkill).toBe(false);
  }
});

it('allows four distinct trait lists with Additional Traits', () => {
  const picks = ['apg-trait-reactionary', 'cc-trait-chance-savior', 'apg-trait-rich-parents', 'apg-trait-starchild'];
  const result = sheet(character([], { deityId: 'desna', picks: { 'character-traits': picks, 'level-one': ['additional-traits'] } }));
  expect(slot(result)?.allowed).toBe(4);
  expect(slot(result)?.selected.filter(({ effective }) => effective).map(({ id }) => id)).toEqual(picks);
});

it('adds two picks when the character takes Additional Traits at a later level', () => {
  const baseLevel = { classId: 'fighter', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [] };
  const choices = character(['apg-trait-reactionary'], {
    advancement: [baseLevel, { ...baseLevel, picks: { 'level-feat:character:3': ['additional-traits'] } }],
  });
  const result = sheet(choices);
  expect(slot(result)).toMatchObject({ allowed: 4, used: 1 });
  expect(result.features).toContainEqual(expect.objectContaining({ id: 'trait-reactionary', group: 'Traits' }));
});

it('uses only the higher initiative trait bonus when two traits apply', () => {
  const result = sheet(character(['apg-trait-reactionary', 'cc-trait-chance-savior']));
  expect(result.stats.initiative).toBe(sheet(character()).stats.initiative! + 2);
});

it('shows Courageous as situational without adjusting saving throws', () => {
  const result = sheet(character(['apg-trait-courageous']));
  const base = sheet(character());
  expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'saves', vs: 'fear effects', value: 2 }));
  expect([result.stats.fort, result.stats.ref, result.stats.will]).toEqual([base.stats.fort, base.stats.ref, base.stats.will]);
});

it.each([
  [['cc-trait-on-the-payroll'], 32500, ['On the Payroll']],
  [['apg-trait-rich-parents'], 90000, ['Rich Parents']],
  [['apg-trait-rich-parents', 'cc-trait-on-the-payroll'], 105000, ['Rich Parents', 'On the Payroll']],
] satisfies [string[], number, string[]][])('applies starting wealth from %j', (traits, expected, names) => {
  const result = sheet(character(traits));
  const { bonusCp, fixedCp, sources } = startingWealthAdjustment(result.progression.owned);
  expect((fixedCp ?? startingGold(coreCatalog, 'fighter')!.averageCp) + bonusCp).toBe(expected);
  expect(sources).toEqual(expect.arrayContaining(names));
  expect(sources).toHaveLength(names.length);
});
