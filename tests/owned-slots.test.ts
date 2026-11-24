import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';

const slots = (raceId: string, classId: string, picks: Record<string, string[]> = {}) =>
  evaluateCharacter(coreCatalog, { ...createCharacter(), raceId, classId, picks })
    .choiceGroups.flatMap(({ id, slots }) => slots.map((slot) => ({ ...slot, groupId: id })));

describe('choice slots owned by another race or class', () => {
  it.each(coreCatalog.races.map(({ id }) => id))('shows a %s only its own race slots', (raceId) => {
    const foreign = slots(raceId, 'fighter').filter(({ reason }) => reason && /as your race/.test(reason));
    expect(foreign.map(({ id }) => id)).toEqual([]);
  });

  it('shows a human exactly one racial ability adjustment slot', () => {
    expect(slots('human', 'fighter').filter(({ groupId }) => groupId === 'racial-adjustment').map(({ id, allowed }) => [id, allowed]))
      .toEqual([['human-adjustment', 1]]);
  });

  it('shows a dwarf only its fixed adjustments, without an empty-category message', () => {
    expect(slots('dwarf', 'fighter').filter(({ groupId }) => groupId === 'racial-adjustment')).toEqual([]);
    const group = evaluateCharacter(coreCatalog, { ...createCharacter(), raceId: 'dwarf', classId: 'fighter' })
      .choiceGroups.find(({ id }) => id === 'racial-adjustment')!;
    expect(group.granted.map(({ name }) => name)).toEqual(['+2 Constitution', '+2 Wisdom', '-2 Charisma']);
    expect(group.reason).toBeUndefined();
  });

  it('shows a rogue no slots of other classes', () => {
    const foreign = slots('human', 'rogue').filter(({ reason }) => reason && /as your class/.test(reason));
    expect(foreign.map(({ id }) => id)).toEqual([]);
  });

  it('keeps a foreign slot that still holds a pick so it can be cleared', () => {
    const kept = slots('dwarf', 'fighter', { 'human-adjustment': ['racial-str'] }).find(({ id }) => id === 'human-adjustment');
    expect(kept).toMatchObject({ allowed: 0, reason: expect.stringMatching(/Human as your race/) });
    expect(kept?.selected.map(({ id }) => id)).toEqual(['racial-str']);
  });
});
