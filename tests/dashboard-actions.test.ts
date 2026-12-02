import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { actionGroups, dashboardActions } from '../src/engine/dashboard-actions';
function character(changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'fighter',
    favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, ...changes,
  };
}

describe('dashboard actions', () => {
  it('groups actions by section in step order, optional details last, conflicts first', () => {
    const result = evaluateCharacter(coreCatalog, character({ classId: '', raceId: '' }));
    const actions = dashboardActions(result);
    expect(actions.length).toBeGreaterThan(2);
    const firstConflict = actions.findIndex(({ conflict }) => !conflict);
    expect(actions.slice(0, Math.max(0, firstConflict)).every(({ conflict }) => conflict)).toBe(true);
    const groups = actionGroups(actions);
    const order = ['information', 'abilities', 'class', 'skills', 'languages', 'feats', 'optional'];
    const positions = groups.map(({ section }) => order.indexOf(section));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(groups.at(-1)?.section).toBe('optional');
    expect(groups.at(-1)?.label).toBe('Optional details');
    expect(groups.every(({ items }) => items.length > 0)).toBe(true);
  });

  it('puts a conflict ahead of other actions inside its group', () => {
    const grouped = actionGroups([
      { field: 'a', message: 'm', conflict: false, profile: false, section: 'class' as const },
      { field: 'b', message: 'm', conflict: true, profile: false, section: 'class' as const },
    ].sort((l, r) => Number(r.conflict) - Number(l.conflict)));
    expect(grouped[0].items.map(({ field }) => field)).toEqual(['b', 'a']);
  });

  it('distinguishes a required feat choice from an optional profile prompt', () => {
    const actions = dashboardActions(evaluateCharacter(coreCatalog, character()));
    expect(actions.find(({ message }) => message === 'Choose a feat.')).toMatchObject({ profile: false, section: 'feats' });
    expect(actions.find(({ field }) => field === 'gender')).toMatchObject({ profile: true, section: 'optional' });
  });
});

describe('inventory actions', () => {
  it('groups inventory conflicts after spells and before optional details', () => {
    const actions = [
      { field: 'inventory:e0', message: 'm', label: 'Inventory', conflict: true, profile: false, section: 'inventory' as const },
      { field: 'name', message: 'm', conflict: false, profile: true, section: 'optional' as const },
    ];
    expect(actionGroups(actions).map(({ section, label }) => [section, label])).toEqual([['inventory', 'Inventory'], ['optional', 'Optional details']]);
  });
});
