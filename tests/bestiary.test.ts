import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';

const sources = [
  ['bestiary', 'Pathfinder RPG Bestiary', ['cyclops', 'dark-folk', 'necril', 'sphinx', 'treant', 'vegepygmy']],
  ['bestiary-2', 'Pathfinder RPG Bestiary 2', ['protean']],
  ['bestiary-6', 'Pathfinder RPG Bestiary 6', ['rougarou']],
] as const;

function character(disabledSources: string[] = []): CharacterChoices {
  return {
    ...createCharacter(),
    generation: { method: 'manual' as const },
    raceId: 'dwarf', classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 12, wis: 10, cha: 8 },
    skillRanks: { linguistics: 1 },
    picks: { 'linguistics-languages': ['rougarou'] },
    disabledSources,
  };
}
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);

it('registers the three Bestiary language sources as default-on rulebooks', () => {
  for (const [id, book, languages] of sources) {
    const manifest = coreCatalog.manifests.find((entry) => entry.id === id)!;
    expect(manifest).toMatchObject({ category: 'rulebook', book, version: '1.0.0', license: 'OGL-1.0a' });
    expect(manifest.defaultOff).toBeFalsy();
    for (const language of languages) expect(coreCatalog.sourceIdByKind.languages[language]).toBe(id);
  }
});

it('removes a turned-off Bestiary language and reports a saved pick by name', () => {
  const on = characterCatalog(coreCatalog, character());
  expect(on.languages.some(({ id }) => id === 'rougarou')).toBe(true);
  const choices = character(['bestiary-6']);
  const off = characterCatalog(coreCatalog, choices);
  expect(off.languages.some(({ id }) => id === 'rougarou')).toBe(false);
  const pick = sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'linguistics-languages')!.selected[0];
  expect(pick).toMatchObject({
    id: 'rougarou', name: 'Rougarou', effective: false,
    reason: 'Rougarou comes from Pathfinder RPG Bestiary 6, which is turned off for this character. Remove or change it, or turn Pathfinder RPG Bestiary 6 back on from the Sources page.',
  });
  expect(sheet(choices).languages.validChoices).toEqual([]);
  expect(sheet(character()).languages.validChoices).toEqual(['rougarou']);
});
