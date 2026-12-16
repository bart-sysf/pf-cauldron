import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, type AdvancementEntry } from '../src/engine/character';
import { defaultSnapshotName, deleteSnapshot, restoreSnapshot, saveSnapshot, snapshotSummary } from '../src/engine/snapshots';
import { temple } from './helpers';

const fighterLevel: AdvancementEntry = { classId: 'fighter', hitDieResult: 10, skillRanks: {}, picks: {}, replacements: [] };
const savedAt = '2026-12-01T10:00:00.000Z';
const keep = { name: 'Level 4', id: 's2', savedAt: '2026-12-02T10:00:00.000Z' };
const levelThree = () => ({
  ...createCharacter(), name: 'Valeros', raceId: 'human', classId: 'fighter',
  advancement: [fighterLevel, fighterLevel],
  inventory: { coins: 100000, entries: [], log: [] },
});
const afterLevelUp = () => {
  const before = levelThree();
  return {
    ...before, advancement: [...before.advancement, fighterLevel], inventory: { ...before.inventory, coins: 50000 },
    homebrew: [temple], snapshots: saveSnapshot(before, 'Level 3', 's1', savedAt)!,
  };
};

describe('character snapshots', () => {
  it('prefills the snapshot name with the current level', () => {
    expect(defaultSnapshotName(levelThree())).toBe('Level 3');
  });

  it('saves a trimmed copy without snapshots or homebrew', () => {
    const choices = { ...levelThree(), homebrew: [temple], snapshots: afterLevelUp().snapshots };
    const [snapshot] = saveSnapshot(choices, '  Level 3  ', 's2', savedAt)!;
    expect(snapshot).toEqual({ id: 's2', name: 'Level 3', savedAt, choices: levelThree() });
    choices.inventory.coins = 0;
    expect(snapshot.choices.inventory?.coins).toBe(100000);
  });

  it('summarises a snapshot as level and classes', () => {
    expect(snapshotSummary(coreCatalog, afterLevelUp().snapshots[0])).toBe('Level 3 · Fighter 3');
    const [multiclass] = saveSnapshot({
      ...levelThree(), advancement: [fighterLevel, { ...fighterLevel, classId: 'rogue' }],
    }, 'Multiclass', 's1', savedAt)!;
    expect(snapshotSummary(coreCatalog, multiclass)).toBe('Level 3 · Fighter 2 / Rogue 1');
    const [unstarted] = saveSnapshot(createCharacter(), 'Unstarted', 's1', savedAt)!;
    expect(snapshotSummary(coreCatalog, unstarted)).toBe('Level 1');
  });

  it('restores everything but homebrew and keeps the current state first', () => {
    const choices = afterLevelUp();
    const restored = restoreSnapshot(choices, 's1', keep)!;
    expect(restored).toEqual({ ...levelThree(), homebrew: [temple], snapshots: restored.snapshots });
    expect(restored.snapshots?.map(({ id }) => id)).toEqual(['s2', 's1']);
    expect(restored.snapshots?.[0].choices.advancement).toHaveLength(3);
    expect(restored.snapshots?.[0].choices.inventory?.coins).toBe(50000);
    expect(restored.snapshots?.[0].choices).not.toHaveProperty('homebrew');
    expect(restored.inventory).not.toBe(choices.snapshots[0].choices.inventory);
    expect(restored.homebrew).not.toBe(choices.homebrew);
  });

  it('restores the same snapshot again', () => {
    const restored = restoreSnapshot(afterLevelUp(), 's1', keep)!;
    expect(restoreSnapshot(restored, 's1')?.snapshots?.map(({ id }) => id)).toEqual(['s2', 's1']);
  });

  it('refuses blank, long, unknown and over-limit snapshots', () => {
    const choices = afterLevelUp();
    const full = { ...choices, snapshots: Array.from({ length: 5 }, (_, i) => ({ ...choices.snapshots[0], id: `s${i}` })) };
    expect(saveSnapshot(choices, '   ', 's2', savedAt)).toBeUndefined();
    expect(saveSnapshot(choices, 'x'.repeat(61), 's2', savedAt)).toBeUndefined();
    expect(saveSnapshot(full, 'Level 4', 's5', savedAt)).toBeUndefined();
    expect(restoreSnapshot(choices, 'nope')).toBeUndefined();
    expect(restoreSnapshot(full, 's1', keep)).toBeUndefined();
    expect(restoreSnapshot(full, 's1')?.advancement).toHaveLength(2);
  });

  it('replaces the snapshot with the same name, also when the list is full', () => {
    const choices = afterLevelUp();
    const [other] = saveSnapshot(choices, 'Before the dungeon', 's0', savedAt)!;
    const full = {
      ...choices,
      snapshots: [...Array.from({ length: 4 }, (_, i) => ({ ...other, id: `o${i}`, name: `Other ${i}` })), choices.snapshots[0]],
    };
    const saved = saveSnapshot(full, ' level 3 ', 's2', keep.savedAt);
    expect(saved?.map(({ id }) => id)).toEqual(['s2', 'o0', 'o1', 'o2', 'o3']);
    expect(saved?.[0]).toMatchObject({ name: 'level 3', savedAt: keep.savedAt });
    expect(saved?.[0].choices.advancement).toHaveLength(3);
  });

  it('can keep the current state under the name of the snapshot being restored', () => {
    const restored = restoreSnapshot(afterLevelUp(), 's1', { ...keep, name: 'Level 3' })!;
    expect(restored.advancement).toHaveLength(2);
    expect(restored.snapshots?.map(({ id }) => id)).toEqual(['s2']);
    expect(restored.snapshots?.[0].choices.advancement).toHaveLength(3);
  });

  it('drops the list when the last snapshot is deleted', () => {
    expect(deleteSnapshot(afterLevelUp(), 's1')).toBeUndefined();
  });
});
