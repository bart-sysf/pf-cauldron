import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { disabledSourceMatches } from '../src/catalog/source-search';

describe('searching disabled rules sources', () => {
  const catalog = characterCatalog(coreCatalog, { disabledSources: ['apg', 'carrion-crown'] });

  it('shows source names on search and keeps the active catalog untouched', () => {
    expect(disabledSourceMatches(catalog, ' ', { feats: 'general', traits: true })).toEqual([]);
    expect(disabledSourceMatches(catalog, "Teacher's Pet", { traits: true })).toEqual([
      expect.objectContaining({ id: 'cc-trait-teachers-pet', sourceIds: ['carrion-crown'], contextLabel: 'Character trait' }),
    ]);
    expect(disabledSourceMatches(catalog, 'Additional Traits', { feats: 'general' })).toEqual([
      expect.objectContaining({ id: 'additional-traits', sourceIds: ['apg'] }),
    ]);
    expect(disabledSourceMatches(catalog, 'Additional Traits', { feats: 'combat' })).toEqual([]);
    expect(disabledSourceMatches(catalog, 'Ice', { domainGrant: 'cleric-domain' })).toContainEqual(
      expect.objectContaining({ id: 'cleric-domain-ice', sourceIds: ['apg'], contextLabel: 'Water subdomain' }),
    );
    expect(catalog.choiceOptions.some(({ id }) => id === 'cleric-domain-ice')).toBe(false);
  });

  it('reports a source for a cross-book spell only in an applicable spell list', () => {
    expect(disabledSourceMatches(catalog, 'Hydraulic Push', { spells: { classId: 'magus', accepts: ({ levels }) => levels.magus === 1 } }))
      .toEqual([expect.objectContaining({ id: 'hydraulic-push', sourceIds: ['apg'] })]);
    expect(disabledSourceMatches(catalog, 'Hydraulic Push', { spells: { classId: 'cleric', accepts: ({ levels }) => levels.cleric === 1 } })).toEqual([]);
    expect(disabledSourceMatches(characterCatalog(coreCatalog, {}), 'Hydraulic Push', { spells: { classId: 'magus', accepts: () => true } })).toEqual([]);
  });
});

it('lists every disabled book that supplies a reprinted trait', () => {
  const withReprint = characterCatalog(coreCatalog, { disabledSources: ['apg'] });
  expect(disabledSourceMatches(withReprint, 'Reactionary', { traits: true }).some(({ id }) => id === 'apg-trait-reactionary')).toBe(false);
  const disabled = characterCatalog(coreCatalog, { disabledSources: ['apg', 'uca'] });
  expect(disabledSourceMatches(disabled, 'Reactionary', { traits: true })).toContainEqual(expect.objectContaining({
    id: 'apg-trait-reactionary', sourceIds: ['apg', 'uca'],
    sourceLabels: ["Pathfinder RPG Advanced Player's Guide", 'Pathfinder RPG Ultimate Campaign'],
  }));
});
