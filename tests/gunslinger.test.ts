import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { combatSummary } from '../src/engine/progression';
import { inventoryOf, owned } from './helpers';

const advance = (classId: string, picks: Record<string, string[]> = {}) =>
  ({ classId, hitDieResult: 6, skillRanks: {}, picks, replacements: [] });

function character(classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId, raceId: 'human', favoredClassIds: [classId],
    baseScores: { str: 10, dex: 18, con: 12, int: 10, wis: 14, cha: 8 },
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'] },
    ...extra,
  };
}

const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);

it('offers Gunslinger at creation and grants Gunsmithing at first class level', () => {
  const result = sheet(character('gunslinger'));
  expect(result.characterClass).toMatchObject({ id: 'gunslinger', hitDie: 10, skillRanks: 4 });
  expect(result.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'gunslinger-starter:gunslinger:1')?.options.map(({ id }) => id))
    .toEqual(expect.arrayContaining(['gunslinger-starter-blunderbuss', 'gunslinger-starter-musket', 'gunslinger-starter-pistol']));
});

it('adds Dexterity damage and limits the broken misfire penalty only for the trained pistol', () => {
  const choices = character('gunslinger', {
    advancement: [advance('gunslinger'), advance('gunslinger'), advance('gunslinger'),
      advance('gunslinger', { 'gunslinger-training:gunslinger:5': ['gunslinger-training-pistol'] })],
    inventory: inventoryOf([
      owned('pistol', 'equipped', { grip: 'main', broken: true }),
      owned('musket', 'carried', { broken: true }),
    ]),
  });
  const result = combatSummary(characterCatalog(coreCatalog, choices), choices, sheet(choices).progression);
  expect(result.equipment.weapons.find(({ key }) => key === 'e0')).toMatchObject({
    damage: '1d8+2', firearm: { misfire: '1–3 (5 ft.)' },
  });
  expect(result.equipment.weapons.find(({ key }) => key === 'e1')?.firearm?.misfire).toBe('1–6 (5 ft.)');
});

it('keeps the first Extra Grit copy effective for an amateur and rejects a second copy', () => {
  const choices = character('fighter');
  choices.picks['level-one'] = ['amateur-gunslinger'];
  choices.picks['human-bonus'] = ['extra-grit'];
  choices.advancement = [advance('fighter'), advance('fighter', { 'level-feat:character:3': ['extra-grit'] })];
  const result = sheet(choices);
  expect(result.progression.ownedFeatIds.has('amateur-gunslinger')).toBe(true);
  expect(result.progression.state.purchasedFeats.filter(({ id }) => id === 'extra-grit')).toHaveLength(1);
  expect(result.progression.grit).toEqual({ points: 3, daily: 3, maximum: 4 });
});

it('retains an inactive rarity selection and restores it when the setting returns', () => {
  const choices = character('gunslinger', { house: { firearms: 'everywhere' } });
  choices.picks['gunslinger-starter:gunslinger:1'] = ['gunslinger-starter-musket'];
  choices.picks['gunslinger-training:gunslinger:1'] = ['gunslinger-training-pistol'];
  const everywhere = sheet(choices);
  expect(everywhere.progression.ownedFeatIds.has('gunsmithing')).toBe(false);
  expect(everywhere.progression.state.selected.has('gunslinger-training-pistol')).toBe(true);
  const emerging = sheet({ ...choices, house: {} });
  expect(emerging.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(emerging.progression.state.selected.has('gunslinger-starter-musket')).toBe(true);
  expect(emerging.progression.state.selected.has('gunslinger-training-pistol')).toBe(false);
  expect(sheet({ ...choices, disabledSources: ['uc'] }).progression.grit).toBeUndefined();
  expect(sheet(choices).progression.state.selected.has('gunslinger-training-pistol')).toBe(true);
});

it('exchanges a valid Amateur feat when taking Gunslinger at character level 2', () => {
  const choices = character('fighter');
  choices.picks['level-one'] = ['amateur-gunslinger'];
  choices.picks['gunslinger-amateur:character:1:level-one'] = ['gunslinger-deed-quick-clear'];
  const fighter = sheet(choices);
  expect(fighter.progression.state.selected.has('gunslinger-amateur-deed-quick-clear')).toBe(true);
  expect(fighter.progression.grit).toEqual({ points: 1, maximum: 2, daily: 1 });
  const multiclass = sheet({ ...choices, advancement: [advance('gunslinger', {
    'gunslinger-amateur-exchange:gunslinger:1': ['gunslinger-exchange-extra-grit'],
  })] });
  expect(multiclass.progression.ownedFeatIds.has('gunsmithing')).toBe(true);
  expect(multiclass.progression.state.purchasedFeats.filter(({ id }) => id === 'extra-grit')).toHaveLength(1);
  expect(multiclass.progression.grit).toEqual({ points: 4, maximum: 4, daily: 4 });
});

it('lets Gunslingers buy Extra Grit again with a class bonus feat', () => {
  const choices = character('gunslinger', { advancement: [advance('gunslinger'), advance('gunslinger'), advance('gunslinger', {
    'gunslinger-bonus:gunslinger:4': ['extra-grit'],
  })] });
  choices.picks['level-one'] = ['extra-grit'];
  choices.picks['human-bonus'] = ['amateur-gunslinger'];
  const result = sheet(choices);
  expect(result.progression.ownedFeatIds.has('amateur-gunslinger')).toBe(false);
  expect(result.progression.grit).toEqual({ points: 6, maximum: 6, daily: 6 });
});
