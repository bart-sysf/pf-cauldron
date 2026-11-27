import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { homebrewSourceSchema } from '../src/catalog/homebrew-schema';
import { extendedCatalog, temple } from './helpers';

describe('characterCatalog', () => {
  it('returns one stable object when nothing changes', () => {
    expect(characterCatalog(coreCatalog, {})).toBe(characterCatalog(coreCatalog, {}));
    expect(characterCatalog(coreCatalog, { disabledSources: ['core'] })).toBe(characterCatalog(coreCatalog, {}));
    expect(characterCatalog(coreCatalog, {}).turnedOff).toEqual({});
    expect(characterCatalog(coreCatalog, {}).races).toBe(coreCatalog.races);
  });

  it('returns the same object for equal inputs', () => {
    const a = characterCatalog(coreCatalog, { homebrew: [temple], disabledSources: ['x'] });
    const b = characterCatalog(coreCatalog, { homebrew: structuredClone([temple]), disabledSources: ['x'] });
    expect(a).toBe(b);
    expect(a).not.toBe(coreCatalog);
  });

  it('drops the entries of a turned-off source and lists them', () => {
    const catalog = characterCatalog(extendedCatalog, { disabledSources: ['test-training'] });
    expect(catalog.feats.map(({ id }) => id)).not.toContain('test-resolute');
    expect(catalog.items.map(({ id }) => id)).not.toContain('phylactery-of-the-twin-sun');
    expect(catalog.classes.map(({ id }) => id)).not.toContain('test-savant');
    expect(catalog.choiceGrants.map(({ id }) => id)).not.toContain('test-initiation');
    expect(catalog.turnedOff['feats:test-resolute']).toEqual({ name: 'Test Resolute', source: 'Test Training Notes' });
    expect(catalog.turnedOff['items:phylactery-of-the-twin-sun']).toBeDefined();
    expect(catalog.turnedOff['classes:test-savant']).toBeDefined();
    expect(catalog.turnedOff['choice-grants:test-initiation']).toEqual({ name: 'Savant initiation', source: 'Test Training Notes' });
    expect(catalog.choiceGroups).toEqual(extendedCatalog.choiceGroups);
    expect(catalog.feats.length).toBeGreaterThan(0);
  });

  it('converts homebrew into items and features', () => {
    expect(homebrewSourceSchema.safeParse(temple).success).toBe(true);
    const catalog = characterCatalog(coreCatalog, { homebrew: [temple] });
    expect(catalog.items.find(({ id }) => id === 'hb-dawnamulet')).toEqual({
      type: 'wondrous', id: 'hb-dawnamulet', name: 'Amulet of the Dawn', slot: 'neck', price: 0, weight: 0,
      effects: temple.entries[1].effects,
    });
    expect(catalog.items.find(({ id }) => id === 'hb-lantern001')).toEqual({
      type: 'gear', section: 'adventuring', id: 'hb-lantern001', name: 'Dawn Lantern', price: 500, weight: 2, effects: [],
      note: 'Never goes out.',
    });
    expect(catalog.features.find(({ id }) => id === 'hb-sunblessed')).toEqual({
      id: 'hb-sunblessed', name: 'Sun-blessed', source: { kind: 'homebrew', sourceId: 'hb-sarenrae01', sourceName: 'Temple of Sarenrae' },
      summary: 'Chosen by the dawnflower.', uses: { amount: 3, per: 'day' }, effects: temple.entries[0].effects,
    });
    expect(catalog.sourceById['hb-dawnamulet']).toBe('Temple of Sarenrae');
    expect(catalog.sourceByKind.items['hb-dawnamulet']).toBe('Temple of Sarenrae');
    const off = characterCatalog(coreCatalog, { homebrew: [temple], disabledSources: ['hb-sarenrae01'] });
    expect(off.items.some(({ id }) => id.startsWith('hb-'))).toBe(false);
    expect(off.features.some(({ id }) => id.startsWith('hb-'))).toBe(false);
    expect(off.turnedOff['items:hb-dawnamulet']).toEqual({ name: 'Amulet of the Dawn', source: 'Temple of Sarenrae' });
    expect(off.turnedOff['features:hb-sunblessed']).toBeDefined();
  });
});
