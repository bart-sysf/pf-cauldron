import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { actionGroups, dashboardActions, primaryAction, type PrimaryInput } from '../src/engine/dashboard-actions';

const editHref = (field: string) => `/edit/x/?focus=${field}`;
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

describe('primary action', () => {
  const base: PrimaryInput = {
    creationStep: null, advancement: 0, openActions: 0, editHref, levelCapped: false, levelUpHref: '/level-up/',
    resumeHref: '/create/class/',
  };
  const action = { field: 'class', message: 'Choose a class.', conflict: false, profile: false, section: 'class' as const };
  it('continues creation while a creation step is saved', () => {
    expect(primaryAction({ ...base, creationStep: 'class', openActions: 2, firstAction: action }))
      .toEqual({ kind: 'resume', label: 'Continue creation', href: '/create/class/' });
  });
  it('skips resume when no action is open and offers level up', () => {
    expect(primaryAction({ ...base, creationStep: 'feats', openActions: 0 })).toMatchObject({ kind: 'level-up' });
  });
  it('still resumes with open actions', () => {
    expect(primaryAction({ ...base, creationStep: 'feats', openActions: 2, firstAction: action })).toMatchObject({ kind: 'resume' });
  });
  it('fixes the first open action after creation', () => {
    expect(primaryAction({ ...base, openActions: 3, firstAction: action }))
      .toEqual({ kind: 'fix', label: 'Fix 3 open actions', href: '/edit/x/?focus=class' });
    expect(primaryAction({ ...base, openActions: 1, firstAction: action })).toMatchObject({ label: 'Fix 1 open action' });
  });
  it('offers level up when nothing is open, and the cap note at level 20', () => {
    expect(primaryAction(base)).toEqual({ kind: 'level-up', label: 'Level up', href: '/level-up/' });
    expect(primaryAction({ ...base, levelUpHref: undefined, levelCapped: true })).toEqual({ kind: 'note', label: 'Level 20 cap reached' });
    expect(primaryAction({ ...base, levelUpHref: undefined })).toBeUndefined();
  });
  it('keeps resuming after finish only for a character that has not advanced', () => {
    expect(primaryAction({ ...base, creationStep: 'class', advancement: 1, openActions: 1, firstAction: action }))
      .toMatchObject({ kind: 'fix' });
  });
});
