import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import type { Catalog, Feat } from '../src/catalog/types';
import { abilityLines } from '../src/engine/ability-lines';
import { activationRows } from '../src/engine/activation';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { replacementNotes, replacementNoteText, slotReplacements } from '../src/engine/choices';
import { evaluateCompanion } from '../src/engine/companion';
import { eligibleSpells } from '../src/engine/crafting';
import { materialHint, materialHintText } from '../src/engine/material-hint';
import { evaluateAdvancement } from '../src/engine/progression';
import { alternateTraits } from '../src/engine/racial-traits';
import { familyCount } from '../src/engine/skill-allocation';
import { shareData } from '../src/sync/share';
import { entry, inventory, worn } from './seeds';

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, disabledSources: [], ...changes,
});
const evaluate = (choices: CharacterChoices, catalog: Catalog = characterCatalog(coreCatalog, choices)) => evaluateCharacter(catalog, choices);
const step = (classId: string, picks: Record<string, string[]> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 1, skillRanks: {}, picks, replacements: [] });

/** The Worked example: human barbarian 1 with Str 18 (racial +2) and Con 14. */
const barbarian = (changes: Partial<CharacterChoices> = {}) => base({
  raceId: 'human', classId: 'barbarian', favoredClassIds: ['barbarian'],
  baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
  picks: { 'human-adjustment': ['racial-str'] }, ...changes,
});

test('shows current abilities while raging', () => {
  const result = evaluate(barbarian({ activeStates: ['rage'] }));
  expect(result.abilities.str.score).toBe(18);
  expect(result.currentAbilities.str).toEqual({ score: 22, modifier: 6 });
  expect(result.currentAbilities.con).toEqual({ score: 18, modifier: 4 });
  expect(result.abilityEffects.str).toContainEqual({ source: 'Rage', value: 4 });
  expect(abilityLines(result)).toEqual({ str: '18 +4 Rage', con: '14 +4 Rage' });
  expect(abilityLines(evaluate(barbarian()))).toEqual({});
});

test('names permanent item bonuses in the dashboard score line', () => {
  const belted = barbarian({ inventory: inventory([worn('belt-of-giant-strength-4')]) });
  const name = coreCatalog.items.find(({ id }) => id === 'belt-of-giant-strength-4')!.name;
  expect(abilityLines(evaluate(belted))).toEqual({ str: `18 +4 ${name}` });
  expect(abilityLines(evaluate({ ...belted, activeStates: ['rage'] })).str).toBe(`18 +8 Rage, ${name}`);
});

test('counts the skills of a family', () => {
  expect(familyCount(Array.from({ length: 21 }, () => ({ rank: 0 })))).toBe('21 skills');
  expect(familyCount([...Array.from({ length: 8 }, () => ({ rank: 0 })), { rank: 1 }, { rank: 3 }])).toBe('10 skills, 2 ranked');
  expect(familyCount([{ rank: 0 }])).toBe('1 skill');
  expect(familyCount([{ rank: 2 }])).toBe('1 skill, 1 ranked');
});

test('explains the alternate racial traits Plagueborn makes unavailable', () => {
  const choices = base({
    raceId: 'half-orc', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    picks: { 'half-orc-adjustment': ['racial-str'], 'apg-half-orc-alternate-traits': ['apg-half-orc-plagueborn'] },
    // The Advanced Race Guide adds options to the same pool, so the APG-only count needs it off.
    disabledSources: ['arg'],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluate(choices, catalog);
  const slot = result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'apg-half-orc-alternate-traits')!;
  expect(slot).toBeDefined();
  const traits = alternateTraits(catalog, choices.raceId, choices.picks);
  expect(replacementNotes(catalog, slot, traits)).toEqual([{ trait: 'Plagueborn', replaced: ['Intimidating', 'Orc ferocity'], blocked: 8 }]);
  expect(replacementNotes(catalog, slot, slotReplacements(catalog, slot))).toEqual(replacementNotes(catalog, slot, traits));
  expect(replacementNotes(catalog, slot, traits).map(replacementNoteText)).toEqual(
    ['Plagueborn replaces Intimidating and Orc ferocity. 8 other traits replace one of those and are unavailable.']);
  const plagueborn = slot.selected.find(({ id }) => id === 'apg-half-orc-plagueborn');
  expect(plagueborn?.detail[0]).toBe('Replaces: Intimidating, Orc ferocity');
  const option = slot.options.find(({ id }) => id === 'apg-half-orc-plagueborn');
  expect(option?.detail[0]).toBe('Replaces: Intimidating, Orc ferocity');
});

test('matches special materials named in a shop search', () => {
  const materials = coreCatalog.materials;
  expect(materialHint(materials, 'mithral')).toEqual(['Mithral']);
  expect(materialHint(materials, '  Mithral shirt ')).toEqual(['Mithral']);
  expect(materialHint(materials, 'silver')).toEqual(['Alchemical silver']);
  expect(new Set(materialHint(materials, 'steel'))).toEqual(new Set(['Singing steel', 'Fire-forged steel', 'Frost-forged steel', 'Living steel']));
  expect(materialHint(materials, 'mi')).toBeUndefined();
  expect(materialHintText(['Mithral'])).toBe(
    'Looking for Mithral armor or weapons? Search for the base armor or weapon, then use Customize to make it Mithral. The material\'s price and weight are added.');
  expect(materialHintText(['Adamantine', 'Mithral', 'Darkwood'])).toMatch(/^Looking for Adamantine, Mithral or Darkwood armor or weapons\? .* make it Adamantine, Mithral or Darkwood\./);
});

test('shares the link inside the text', () => {
  expect(shareData('Valeros', 'https://cauldron.test/c/1#w', 'edit')).toEqual({
    title: 'Valeros in Cauldron', text: 'Valeros in Cauldron (edit link): https://cauldron.test/c/1#w',
  });
  expect(shareData('Valeros', 'https://cauldron.test/v/1', 'view').text).toBe('Valeros in Cauldron (read-only link): https://cauldron.test/v/1');
});

test('gives a cleric and inquisitor with Animal domains one companion', () => {
  const choices = base({
    raceId: 'human', classId: 'cleric', favoredClassIds: ['cleric'], deityId: 'erastil', alignment: 'Lawful Neutral',
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    picks: { 'cleric-domain:cleric:1': ['cleric-domain-animal', 'cleric-domain-plant'] },
    advancement: [
      step('cleric'), step('cleric'), step('cleric', { 'cleric-companion:cleric:4': ['cleric-companion-wolfdog'] }),
      step('inquisitor', { 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-animal'] }), step('inquisitor'), step('inquisitor'), step('inquisitor'),
    ],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluate(choices, catalog);
  expect(result.issues.map(({ message }) => message).filter((message) => message.includes('companion'))).toEqual([]);
  expect(evaluateCompanion(catalog, choices, result)).toMatchObject({ entryId: 'wolfdog', level: 2, levelParts: ['Cleric 4', 'Inquisitor 4'] });
});

test('gives an inquisitor who later takes the cleric Animal domain one companion', () => {
  const choices = base({
    raceId: 'human', classId: 'inquisitor', favoredClassIds: ['inquisitor'], deityId: 'erastil', alignment: 'Lawful Neutral',
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    picks: { 'inquisitor-domain:inquisitor:1': ['inquisitor-domain-animal'] },
    advancement: [
      step('inquisitor'), step('inquisitor'), step('inquisitor', { 'inquisitor-companion:inquisitor:4': ['inquisitor-companion-wolfdog'] }),
      step('cleric', { 'cleric-domain:cleric:1': ['cleric-domain-animal', 'cleric-domain-plant'] }), step('cleric'), step('cleric'), step('cleric'),
    ],
  });
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluate(choices, catalog);
  expect(result.issues.map(({ message }) => message).filter((message) => message.includes('companion'))).toEqual([]);
  expect(evaluateCompanion(catalog, choices, result)).toMatchObject({ entryId: 'wolfdog', level: 2, levelParts: ['Inquisitor 4', 'Cleric 4'] });
});

const wearer = (alignment: string) => base({
  raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], alignment,
  baseScores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 }, picks: { 'human-adjustment': ['racial-int'] },
  inventory: inventory([worn('mail-of-malevolence')]),
});
const rows = (choices: CharacterChoices) => activationRows(characterCatalog(coreCatalog, choices), choices);

test('gives a Mail of malevolence wearer the unrighteous power only when evil', () => {
  expect(rows(wearer('Neutral Evil')).find(({ propertyId }) => propertyId === 'unrighteous')).toMatchObject({ power: 'might', entryKey: 'e0' });
  expect(rows(wearer('Neutral')).filter(({ entryKey }) => entryKey === 'e0')).toEqual([]);
});

test('gives Cutthroat\'s apprentice its own Dance and no core dancing row', () => {
  const choices = { ...wearer('Neutral'), inventory: inventory([worn('cutthroats-apprentice', 'main')]) };
  const powers = rows(choices).filter(({ entryKey }) => entryKey === 'e0');
  expect(powers.map(({ power, propertyId }) => [power, propertyId])).toEqual([['dance', undefined]]);
  expect(powers[0]).toMatchObject({ name: 'Dance' });
  const item = coreCatalog.items.find(({ id }) => id === 'cutthroats-apprentice')!;
  expect(item.activationResources).toEqual({ 'dance-uses': { kind: 'uses', capacity: 2, reset: 'rest' } });
  expect(item.activations?.[0]).toMatchObject({ id: 'dance', spend: { resource: 'dance-uses', amount: 1 } });
  expect(item.activations?.[0]?.rules).toContain('Flanks with you.');
  expect(item.activations?.[0]?.outcomes[0]?.effects?.[0]?.duration).toEqual({ kind: 'rounds', rounds: 8 });
});

test('offers bestow curse as a 3rd-level Fey Spell Versatility pick', () => {
  expect(coreCatalog.spells.find(({ id }) => id === 'bestow-curse')?.descriptors).toEqual(['curse']);
  const before = base({
    raceId: 'human', classId: 'ranger', favoredClassIds: ['ranger'], alignment: 'Neutral',
    skillRanks: { spellcraft: 1 }, baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 13 },
    advancement: Array.from({ length: 3 }, () => entry('ranger')),
  });
  const catalog = characterCatalog(coreCatalog, before);
  const draft = evaluateAdvancement(catalog, before, evaluate(before, catalog), entry('ranger', { 'level-feat:character:5': ['fey-spell-versatility'] }));
  const slot = draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'spells:ranger:fey:3');
  expect(slot?.options.map(({ id }) => id)).toContain('bestow-curse');
});

/** Human druid 5 with Scribe Scroll; Fey Spell Lore at 3 unless left out, and a test feat needing charm person at 5. */
const castableFeat: Feat = {
  id: 'test-charmer', name: 'Test charmer', category: 'general', effects: [],
  prerequisites: [{ kind: 'castable-spell', ids: ['charm-person'], label: 'charm person' }],
} as unknown as Feat;
const druid = (lore: boolean, level = 5) => base({
  raceId: 'human', classId: 'druid', favoredClassIds: ['druid'], alignment: 'Neutral',
  baseScores: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 13 }, skillRanks: { spellcraft: 1 },
  picks: { 'human-adjustment': ['racial-wis'], 'level-one': ['scribe-scroll'], 'druid-bond:druid:1': ['druid-bond-animal'] },
  advancement: Array.from({ length: level - 1 }, (_, index) => entry('druid', {
    ...(index === 1 ? { 'level-feat:character:3': [lore ? 'fey-spell-lore' : 'alertness'] } : {}),
    ...(index === 3 ? { 'level-feat:character:5': ['test-charmer'] } : {}),
  })),
});

test('counts Fey Spell Lore for castable-spell prerequisites', () => {
  const issues = (choices: CharacterChoices) => {
    const catalog = characterCatalog(coreCatalog, choices);
    const extended = { ...catalog, feats: [...catalog.feats, castableFeat] } as typeof catalog;
    return evaluate(choices, extended).issues.map(({ message }) => message).filter((message) => message.includes('charm person'));
  };
  expect(issues(druid(false))).not.toEqual([]);
  expect(issues(druid(true))).toEqual([]);
});

test('lists Fey Spell Lore spells among the spells a druid can scribe', () => {
  const choices = druid(true, 3);
  const catalog = characterCatalog(coreCatalog, choices);
  const result = evaluate(choices, catalog);
  expect(eligibleSpells(catalog, choices, result, 'scroll', 'druid').find(({ spell }) => spell.id === 'charm-person')).toMatchObject({ level: 2 });
});
