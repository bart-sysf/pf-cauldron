import { describe, expect, it } from 'vitest';
import { choiceTiles } from '../src/engine/choice-tiles';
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
