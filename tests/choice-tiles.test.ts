import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter } from '../src/engine/character';
import { choiceTiles, showsTileDetails, usesTiles } from '../src/engine/choice-tiles';
import type { EvaluatedChoiceSlot } from '../src/engine/choices';

function slot(overrides: Partial<EvaluatedChoiceSlot>): EvaluatedChoiceSlot {
  return {
    id: 'cleric-domain', name: 'Cleric domains', poolKind: 'options', source: 'Cleric', used: 0, allowed: 2,
    replaceable: false, field: 'cleric-domain', options: [], selected: [], ...overrides,
  };
}
const option = (id: string, extra = {}) => ({ id, name: id, source: '', detail: [], ...extra });
const pick = (id: string, index: number, extra = {}) => ({
  id, name: id, detail: [], field: `cleric-domain:${index}`, effective: true, index, ...extra,
});

describe('choiceTiles', () => {
  const options = [option('healing'), option('sun'), option('war', { reason: 'Not a domain of Sarenrae' })];

  it('derives checked, disabled and unavailable state', () => {
    const tiles = choiceTiles(slot({ used: 1, options, selected: [pick('healing', 0)] }));
    expect(tiles[0]).toMatchObject({ id: 'healing', checked: true, pickIndex: 0, disabled: false, effective: true, unavailable: false });
    expect(tiles[1]).toMatchObject({ id: 'sun', checked: false, disabled: false, unavailable: false });
    expect(tiles[2]).toMatchObject({ id: 'war', disabled: true, unavailable: true, reason: 'Not a domain of Sarenrae' });
  });

  it('disables eligible tiles once the slot is full', () => {
    const tiles = choiceTiles(slot({ used: 2, options, selected: [pick('healing', 0), pick('sun', 1)] }));
    expect(tiles[2]).toMatchObject({ disabled: true, unavailable: true, reason: 'Not a domain of Sarenrae' });
    const extra = choiceTiles(slot({ used: 2, options: [...options, option('fire')], selected: [pick('healing', 0), pick('sun', 1)] }));
    expect(extra[3]).toMatchObject({ disabled: true, unavailable: false, reason: 'All 2 picks are used. Clear one first.' });
  });

  it('keeps single-pick slots selectable when full', () => {
    const tiles = choiceTiles(slot({ allowed: 1, used: 1, options, selected: [pick('healing', 0)] }));
    expect(tiles[1].disabled).toBe(false);
  });

  it('marks automatic options', () => {
    const tiles = choiceTiles(slot({ options: [option('auto', { automatic: true })] }));
    expect(tiles[0]).toMatchObject({ automatic: true, disabled: true });
  });

  it('appends orphan picks', () => {
    const tiles = choiceTiles(slot({ used: 1, options, selected: [pick('gone', 0)] }));
    expect(tiles.at(-1)).toMatchObject({ id: 'gone', checked: true, pickIndex: 0 });
    expect(tiles).toHaveLength(4);
  });

  it('flags ineffective picks', () => {
    const tiles = choiceTiles(slot({
      used: 1, options: [option('war', { reason: 'Nope' })],
      selected: [pick('war', 0, { effective: false, reason: 'Nope' })],
    }));
    expect(tiles[0]).toMatchObject({ checked: true, effective: false, reason: 'Nope', unavailable: false, disabled: false });
  });
});

describe('usesTiles', () => {
  const groupsFor = (raceId: string, classId = 'fighter') => {
    const choices = { ...createCharacter(), raceId, classId, generation: { method: 'manual' as const } };
    return evaluateCharacter(coreCatalog, choices).choiceGroups;
  };
  const find = (groups: ReturnType<typeof groupsFor>, id: string) => groups.find((group) => group.id === id)!;

  it('uses tiles for the human racial adjustment without details', () => {
    const group = find(groupsFor('human'), 'racial-adjustment');
    expect(usesTiles(group)).toBe(true);
    expect(group.slots[0].options).toHaveLength(6);
    expect(showsTileDetails(group.slots[0], group.slots[0].options[0].id)).toBe(false);
  });

  it('uses tiles for the favored class benefit', () => {
    expect(usesTiles(find(groupsFor('human'), 'favored-benefit'))).toBe(true);
  });

  it('keeps the list for half-elf Adaptability and for feats', () => {
    const groups = groupsFor('half-elf');
    expect(usesTiles(find(groups, 'half-elf-adaptability'))).toBe(false);
    expect(usesTiles(find(groupsFor('human'), 'level-feat'))).toBe(false);
  });

  it('always uses tiles for class features and never for empty groups', () => {
    expect(usesTiles({ id: 'class-features', slots: [] })).toBe(true);
    expect(usesTiles({ id: 'other', slots: [] })).toBe(false);
  });

  it('shows details only for option pools with a detail list', () => {
    const withDetail = slot({ poolKind: 'options', options: [option('a', { detail: ['x'] }), option('b')] });
    expect(showsTileDetails(withDetail, 'a')).toBe(true);
    expect(showsTileDetails(withDetail, 'b')).toBe(false);
    expect(showsTileDetails({ ...withDetail, poolKind: 'languages' }, 'a')).toBe(false);
  });
});
