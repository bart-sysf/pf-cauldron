import { describe, expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { formatCoins } from '../src/engine/coins';
import { customName, customPrice, entryWeight, validateCustomization, type CustomEntry } from '../src/engine/customization';

const entry = (itemId: string, custom: Partial<CustomEntry> = {}): CustomEntry => ({ itemId, size: 'medium', ...custom });

describe('market prices (worked examples)', () => {
  const rows: [string, CustomEntry, number, string][] = [
    ['masterwork chainmail', entry('chainmail', { masterwork: true }), 30000, '300 gp'],
    ['+1 longsword', entry('longsword', { enhancement: 1 }), 231500, '2,315 gp'],
    ['+1 flaming longsword', entry('longsword', { enhancement: 1, abilities: ['flaming'] }), 831500, '8,315 gp'],
    ['+2 shadow full plate', entry('full-plate', { enhancement: 2, abilities: ['shadow'] }), 940000, '9,400 gp'],
    ['mithral chain shirt', entry('chain-shirt', { material: 'mithral' }), 110000, '1,100 gp'],
    ['+1 mithral chain shirt', entry('chain-shirt', { material: 'mithral', enhancement: 1 }), 210000, '2,100 gp'],
    ['adamantine full plate', entry('full-plate', { material: 'adamantine' }), 1650000, '16,500 gp'],
    ['darkwood heavy wooden shield', entry('heavy-wooden-shield', { material: 'darkwood' }), 25700, '257 gp'],
    ['+1 cold iron longsword', entry('longsword', { material: 'cold-iron', enhancement: 1 }), 433000, '4,330 gp'],
    ['masterwork alchemical silver dagger', entry('dagger', { material: 'alchemical-silver', masterwork: true }), 32200, '322 gp'],
    ['+1 arrow', entry('arrows', { enhancement: 1 }), 4605, '46 gp 5 cp'],
    ['+1/+1 quarterstaff', entry('quarterstaff', { enhancement: 1, second: { enhancement: 1 } }), 460000, '4,600 gp'],
    ['dragonhide breastplate', entry('breastplate', { material: 'dragonhide' }), 70000, '700 gp'],
    ['spiked scale mail', entry('scale-mail', { spikes: true }), 10000, '100 gp'],
  ];
  it.each(rows)('%s', (_name, custom, cp, text) => {
    expect(customPrice(coreCatalog, custom)).toBe(cp);
    expect(formatCoins(cp)).toBe(text);
  });
  it('keeps plain items at their base price', () => {
    expect(customPrice(coreCatalog, entry('longsword'))).toBe(1500);
  });
  it('prices composite bow ratings through the base price', () => {
    expect(customPrice(coreCatalog, entry('composite-longbow', { strengthRating: 2, masterwork: true }))).toBe(10000 + 20000 + 30000);
  });
  it('prices each end of a double weapon separately', () => {
    expect(customPrice(coreCatalog, entry('quarterstaff', { enhancement: 1, second: { enhancement: 2 } })))
      .toBe(60000 + 200000 + 800000);
  });
  it('charges the masterwork price on top of darkwood', () => {
    expect(customPrice(coreCatalog, entry('quarterstaff', { material: 'darkwood' }))).toBe(60000 + 4000);
  });
});

describe('validation', () => {
  const check = (itemId: string, custom: Partial<CustomEntry>) => validateCustomization(coreCatalog, entry(itemId, custom));
  it('accepts a legal customization', () => {
    expect(check('longsword', { enhancement: 2, abilities: ['flaming', 'keen'] })).toBeUndefined();
  });
  it('needs the ability requirement', () => {
    expect(check('club', { enhancement: 1, abilities: ['keen'] })).toBe('Keen needs a piercing or slashing weapon.');
  });
  it('limits the total bonus', () => {
    expect(check('longsword', { enhancement: 5, abilities: ['vorpal', 'keen'] })).toBe("The total bonus can't exceed +10; this is +11.");
  });
  it('needs an enhancement for abilities', () => {
    expect(check('longsword', { abilities: ['flaming'] })).toBe('Special abilities need at least a +1 enhancement.');
  });
  it('refuses a burst with its base ability', () => {
    expect(check('longsword', { enhancement: 3, abilities: ['flaming', 'flaming-burst'] })).toMatch(/can't be combined/);
  });
  it('refuses a material that does not fit', () => {
    expect(check('longsword', { material: 'darkwood' })).toBe('Darkwood needs a wooden item.');
    expect(check('quarterstaff', { material: 'adamantine' })).toBe('Adamantine needs a metal item.');
  });
  it('needs the required choices', () => {
    expect(check('longsword', { enhancement: 1, abilities: ['bane'] })).toBe('Bane needs a creature type.');
    expect(check('longsword', { enhancement: 1, abilities: ['bane'], choices: { bane: 'undead' } })).toBeUndefined();
    expect(check('chain-shirt', { enhancement: 1, abilities: ['energy-resistance'] })).toBe('Energy resistance needs an energy type.');
  });
  it('refuses abilities of the wrong item kind', () => {
    expect(check('longsword', { enhancement: 1, abilities: ['shadow'] })).toBe('Shadow only fits armor.');
    expect(check('scale-mail', { enhancement: 1, abilities: ['flaming'] })).toBe('Flaming only fits weapons and ammunition.');
  });
  it('limits spikes to armor and light or heavy shields', () => {
    expect(check('longsword', { spikes: true })).toBe('Spikes need armor or a light or heavy shield.');
    expect(check('tower-shield', { spikes: true })).toBe('Spikes need armor or a light or heavy shield.');
    expect(check('heavy-steel-shield', { spikes: true })).toBeUndefined();
  });
  it('limits the enhancement to +5', () => {
    expect(check('longsword', { enhancement: 6 })).toBe('The enhancement must be between +0 and +5.');
  });
  it('checks the other end of a double weapon', () => {
    expect(check('quarterstaff', { enhancement: 1, second: { abilities: ['flaming'] } })).toBe('Special abilities need at least a +1 enhancement.');
    expect(check('longsword', { second: { enhancement: 1 } })).toBe('Only a double weapon has a second end.');
  });
  it('rejects ability placement rules', () => {
    expect(check('light-steel-shield', { enhancement: 1, abilities: ['bashing'] })).toBeUndefined();
    expect(check('tower-shield', { enhancement: 2, abilities: ['animated'] })).toBe('Animated needs a shield that is not a tower shield.');
    expect(check('longsword', { enhancement: 1, abilities: ['throwing'] })).toBeUndefined();
    expect(check('javelin', { enhancement: 1, abilities: ['throwing'] })).toBe('Throwing needs a melee weapon without a range increment.');
  });
});

describe('names and weight', () => {
  const name = (itemId: string, custom: Partial<CustomEntry>) => customName(coreCatalog, entry(itemId, custom));
  it('names customized entries', () => {
    expect(name('longsword', { enhancement: 1, abilities: ['flaming'] })).toBe('+1 flaming longsword');
    expect(name('chain-shirt', { enhancement: 2, abilities: ['shadow'], material: 'mithral' })).toBe('+2 shadow mithral chain shirt');
    expect(name('longsword', { masterwork: true, material: 'cold-iron' })).toBe('Masterwork cold iron longsword');
    expect(name('heavy-wooden-shield', { material: 'darkwood' })).toBe('Darkwood heavy wooden shield');
    expect(name('scale-mail', { spikes: true })).toBe('Spiked scale mail');
    expect(name('quarterstaff', { enhancement: 1, second: { enhancement: 2 } })).toBe('+1/+2 quarterstaff');
    expect(name('longsword', {})).toBe('Longsword');
    expect(name('longsword', { enhancement: 1, abilities: ['bane'], choices: { bane: 'undead' } })).toBe('+1 undead bane longsword');
    expect(name('arrows', { enhancement: 1 })).toBe('+1 arrows');
  });
  it('halves the weight of mithral and darkwood and adds spikes', () => {
    expect(entryWeight(coreCatalog, entry('chain-shirt', { material: 'mithral' }))).toBe(12.5);
    expect(entryWeight(coreCatalog, entry('heavy-wooden-shield', { material: 'darkwood' }))).toBe(5);
    expect(entryWeight(coreCatalog, entry('scale-mail', { spikes: true }))).toBe(40);
    expect(entryWeight(coreCatalog, entry('scale-mail', { spikes: true, size: 'small' }))).toBe(20);
    expect(entryWeight(coreCatalog, entry('heavy-steel-shield', { spikes: true }))).toBe(20);
  });
});

describe('catalog loading', () => {
  const files = () => ({ ...import.meta.glob<string>('../src/data/pf1e/*/*.yaml', { query: '?raw', import: 'default', eager: true }) });
  it('loads the materials, abilities and magic items', () => {
    expect(coreCatalog.materials.filter(({ id }) => coreCatalog.sourceIdByKind['item-materials'][id] === 'core').map(({ id }) => id).sort())
      .toEqual(['adamantine', 'alchemical-silver', 'cold-iron', 'darkwood', 'dragonhide', 'mithral']);
    expect(coreCatalog.itemAbilities.length).toBeGreaterThan(50);
    expect(coreCatalog.items.some(({ id }) => id === 'ring-of-protection-1')).toBe(true);
    expect(coreCatalog.items.some(({ id }) => id === 'locked-gauntlet')).toBe(true);
  });
  it('rejects an unknown excluded ability', () => {
    const input = files();
    const key = Object.keys(input).find((path) => path.endsWith('item-abilities.yaml'))!;
    input[key] = input[key].replace('excludes: [flaming]', 'excludes: [flaming-bolt]');
    expect(() => loadCatalog(input)).toThrow(/unknown reference flaming-bolt/);
  });
  it('rejects a duplicate ability ID', () => {
    const input = files();
    const key = Object.keys(input).find((path) => path.endsWith('item-abilities.yaml'))!;
    input[key] = input[key].replace('id: keen', 'id: flaming');
    expect(() => loadCatalog(input)).toThrow(/duplicate ID flaming/);
  });
});
