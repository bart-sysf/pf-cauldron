import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';

describe('equipment catalog', () => {
  const coreItems = coreCatalog.items.filter(({ id }) => coreCatalog.sourceIdByKind.items[id] === 'core');
  const count = (predicate: (item: typeof coreItems[number]) => boolean) => coreItems.filter(predicate).length;
  it('has the Core goods', () => {
    // Includes 26 specific weapons and 4 pieces of specific ammunition.
    expect(count(({ type }) => type === 'weapon')).toBe(105);
    expect(count(({ type }) => type === 'ammunition')).toBe(10);
    // Includes the Mithral full plate of speed, 6 specific armors and the 2 named builds, and 5 specific shields.
    expect(count(({ type }) => type === 'armor')).toBe(21);
    expect(count(({ type }) => type === 'shield')).toBe(11);
    expect(count((item) => item.type === 'gear' && item.section === 'adventuring')).toBe(118);
    expect(count((item) => item.type === 'gear' && item.section === 'substance')).toBe(11);
    expect(count((item) => item.type === 'gear' && item.section === 'component')).toBe(66);
    expect(count((item) => item.type === 'gear' && item.section === 'tool')).toBe(18);
    expect(count((item) => item.type === 'gear' && item.section === 'clothing')).toBe(12);
  });

  it('gives the eight Core alchemical items their Craft (alchemy) DC', () => {
    const dcs = Object.fromEntries(coreItems.flatMap((item) => item.type === 'gear' && item.craft && item.section !== 'poison' ? [[item.id, item.craft.dc]] : []));
    expect(dcs).toEqual({
      acid: 15, 'alchemists-fire': 20, smokestick: 20, tindertwig: 20,
      antitoxin: 25, sunrod: 25, 'tanglefoot-bag': 25, thunderstone: 25,
    });
    const holy = coreCatalog.items.find(({ id }) => id === 'holy-water');
    expect(holy && 'craft' in holy).toBe(false);
  });

  it('has a weapon item for every Weapon Focus target', () => {
    const skipped = new Set(['ray', 'grapple', 'bomb', 'unarmed-strike', 'light-shield', 'heavy-shield', 'light-spiked-shield', 'heavy-spiked-shield', 'spiked-armor']);
    const weapons = new Set(coreCatalog.items.filter(({ type }) => type === 'weapon').map(({ id }) => id));
    const targets = coreCatalog.feats.flatMap(({ parameter }) => parameter?.baseId === 'weapon-focus' ? [parameter.target] : []);
    expect(targets.length).toBeGreaterThan(70);
    for (const target of targets) if (!skipped.has(target)) expect(weapons.has(target), target).toBe(true);
  });
});

describe('item loading', () => {
  const files = () => import.meta.glob<string>('../src/data/pf1e/*/*.yaml', { query: '?raw', import: 'default', eager: true });
  it.each([
    ['items-weapons', 'countsAs: arrows', 'countsAs: longsword', /countsAs.*unknown reference longsword/],
    ['item-materials', 'items: [arrows, blunt-arrows', 'items: [missing-item, blunt-arrows', /fits.*items.*unknown reference missing-item/],
    ['item-materials', 'checkPenaltyItems: { studded-leather:', 'checkPenaltyItems: { missing-item:', /checkPenaltyItems.*unknown reference missing-item/],
    ['item-abilities', 'items: [composite-longbow,', 'items: [missing-item,', /requires.items.*unknown reference missing-item/],
    ['items-gear', '{ item: backpack }', '{ item: missing-item }', /kit\.\d+\.item.*unknown reference missing-item/],
    ['items-gear', 'spell: cure-light-wounds', 'spell: missing-spell', /kit\..*\.spell.*unknown reference missing-spell/],
    ['items-gear', 'spell: cure-light-wounds', 'spell: raise-dead', /kit\..*\.spell.*available as potions/],
  ] as const)('validates item references in %s', (file, original, replacement, error) => {
    const input = { ...files() };
    const key = Object.keys(input).find((path) => path.endsWith(`/ue/${file}.yaml`))!;
    input[key] = input[key].replace(original, replacement);
    expect(() => loadCatalog(input)).toThrow(error);
  });
  it('rejects an unknown ammunition reference', () => {
    const input = { ...files() };
    const key = Object.keys(input).find((path) => path.endsWith('/core/items-weapons.yaml'))!;
    input[key] = input[key].replace('ammo: arrows', 'ammo: longsword');
    expect(() => loadCatalog(input)).toThrow(/ammo.*unknown reference longsword/);
  });
  it('rejects an unknown weapon group', () => {
    const input = { ...files() };
    const key = Object.keys(input).find((path) => path.endsWith('/core/items-weapons.yaml'))!;
    input[key] = input[key].replace('groups: [heavy-blades]', 'groups: [swords]');
    expect(() => loadCatalog(input)).toThrow(/items-weapons.yaml/);
  });
  it('rejects ability bonuses that depend on equipment', () => {
    const input = { ...files() };
    const key = Object.keys(input).find((path) => path.endsWith('core/features-classes.yaml'))!;
    input[key] = input[key].replace('{ kind: ability-bonus, ability: str, value: 4, bonusType: morale, when: rage }',
      '{ kind: ability-bonus, ability: str, value: 4, bonusType: morale, when: equipment-unarmored }');
    expect(() => loadCatalog(input)).toThrow(/ability bonuses cannot depend on equipment states/);
  });

  it('says where worn mundane gear goes', () => {
    const gear = coreCatalog.items.filter((item) => item.type === 'gear')
      .filter((item) => item.section !== 'wondrous' && coreCatalog.sourceIdByKind.items[item.id] === 'core');
    for (const item of gear.filter((entry) => entry.section === 'clothing')) expect(item.wear, item.id).toBe('body');
    expect(Object.fromEntries(gear.filter((item) => item.wear && item.section !== 'clothing').map((item) => [item.id, item.wear]))).toEqual({
      'wooden-holy-symbol': 'neck', 'silver-holy-symbol': 'neck', 'signal-whistle': 'neck', 'signet-ring': 'ring', 'locked-gauntlet': 'hands',
    });
  });
});
