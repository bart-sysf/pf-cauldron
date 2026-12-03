import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { dashboardActions } from '../src/engine/dashboard-actions';
import { extendedCatalog, inventoryOf, owned } from './helpers';

function dwarfFighter(): CharacterChoices {
  return {
    ...createCharacter(),
    generation: { method: 'manual' as const },
    name: 'Lena',
    raceId: 'dwarf',
    classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 12, cha: 8 },
    skillRanks: { climb: 1, ride: 1 },
    picks: { 'level-one': ['iron-will'], 'fighter-bonus': ['test-resolute'], 'favored-benefit': ['favored-hp'] },
    inventory: inventoryOf([owned('test-gauntlets')]),
  };
}
const slot = (choices: CharacterChoices) => {
  const result = evaluateCharacter(characterCatalog(extendedCatalog, choices), choices);
  return { result, slot: result.choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'fighter-bonus')! };
};

describe('turned-off sources', () => {
  it('applies a source by default', () => {
    const { result, slot: entry } = slot(dwarfFighter());
    expect(entry.selected[0]).toMatchObject({ id: 'test-resolute', effective: true });
    expect(result.mechanicalIssues.filter(({ field }) => field.startsWith('inventory:'))).toEqual([]);
  });

  it('turns every choice made from a turned-off source into an open action', () => {
    const on = slot(dwarfFighter());
    const choices = { ...dwarfFighter(), disabledSources: ['test-training'] };
    const off = slot(choices);
    expect(off.slot.selected[0]).toMatchObject({
      id: 'test-resolute', name: 'Test Resolute', effective: false,
      reason: 'Test Resolute comes from Test Training Notes, which is turned off for this character. Remove or change it, or turn Test Training Notes back on from the Sources page.',
    });
    expect(off.slot.options.map(({ id }) => id)).not.toContain('test-resolute');
    expect(off.result.stats.will).toBe(on.result.stats.will! - 1);
    expect(off.result.mechanicalIssues).toContainEqual({
      field: 'inventory:e0',
      message: 'Test Gauntlets comes from Test Training Notes, which is turned off for this character. Remove it from the inventory, or turn Test Training Notes back on from the Sources page.',
    });
    expect(dashboardActions(off.result).find(({ field }) => field === 'inventory:e0')).toMatchObject({
      section: 'inventory', conflict: true, label: 'Inventory',
    });
  });

  it('ignores core', () => {
    const on = slot(dwarfFighter()).result;
    const off = slot({ ...dwarfFighter(), disabledSources: ['core'] }).result;
    expect(off.stats).toEqual(on.stats);
    expect(off.mechanicalIssues).toEqual(on.mechanicalIssues);
  });
});
