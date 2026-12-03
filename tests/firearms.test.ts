import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import type { Ammunition, Weapon } from '../src/catalog/types';
import {
  createCharacter, evaluateCharacter, type CharacterChoices, type InventoryEntry,
} from '../src/engine/character';
import { abilityProblem, customPrice, type CustomEntry } from '../src/engine/customization';
import { allowedGrips, acquire, claimGunsmithStarter, customize, discard, sell, setBroken, startInventory, undoLast } from '../src/engine/inventory';
import {
  finishGunsmithUpgrade, gunsmithingItems, gunsmithingQuote, logGunsmithingDay, repairFirearm, startGunsmithing, startGunsmithUpgrade, type CraftOutcome,
} from '../src/engine/crafting';
import { equippedGear } from '../src/engine/equipment';
import { combatSummary } from '../src/engine/progression';
import { inventoryOf, owned } from './helpers';

let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-11-28T00:00:${String(counter % 60).padStart(2, '0')}Z` });
const ok = <T extends { ok: boolean }>(outcome: T) => {
  if (!outcome.ok) throw new Error((outcome as { message?: string }).message);
  return outcome as Extract<T, { ok: true }>;
};
const item = (id: string) => coreCatalog.items.find((value) => value.id === id)!;
const weaponOf = (id: string) => item(id) as Weapon;
const ammoOf = (id: string) => item(id) as Ammunition;
const feat = (id: string) => coreCatalog.feats.find((value) => value.id === id);

function shooter(entries: Omit<InventoryEntry, 'key'>[], options: {
  feats?: string[]; house?: CharacterChoices['house']; level1?: string; disabledSources?: string[]; cls?: string; coins?: number;
} = {}): CharacterChoices {
  const [first, second] = options.feats ?? [];
  const cls = options.cls ?? 'fighter';
  return {
    ...createCharacter(), creationStep: null, generation: { method: 'manual' as const },
    raceId: 'human', classId: cls, favoredClassIds: [cls],
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
    picks: {
      'human-adjustment': ['racial-con'],
      ...(first ? { 'human-bonus': [first] } : {}),
      ...(second && cls === 'fighter' ? { 'fighter-bonus:fighter:1': [second] } : {}),
      ...(cls === 'fighter' ? { 'level-one': [options.level1 ?? 'toughness'] } : {}),
    },
    inventory: inventoryOf(entries, options.coins ?? 0),
    ...(options.house ? { house: options.house } : {}),
    ...(options.disabledSources ? { disabledSources: options.disabledSources } : {}),
  };
}
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheetOf = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const lines = (choices: CharacterChoices) => {
  const catalog = catalogOf(choices);
  return combatSummary(catalog, choices, evaluateCharacter(catalog, choices).progression).equipment.weapons;
};
const held = (id: string, extra: Partial<InventoryEntry> = {}) => owned(id, 'equipped', { grip: 'two-handed', ...extra });
const ewp = ['exotic-weapon-proficiency-firearms'];

describe('firearm data', () => {
  it('lists 21 firearms, 14 kinds of ammunition and the firearm gear', () => {
    // Named pistols (Ultimate Equipment) copy the pistol's firearm fields but aren't extra kinds of firearm.
    const guns = coreCatalog.items.filter((value) => value.type === 'weapon' && value.firearm && !value.fixed);
    expect(guns.filter((gun) => (gun as Weapon).firearm!.kind === 'early')).toHaveLength(16);
    expect(guns.filter((gun) => (gun as Weapon).firearm!.kind === 'advanced')).toHaveLength(5);
    expect(coreCatalog.items.filter((value) => value.type === 'ammunition' && value.firearm)).toHaveLength(14);
    for (const id of ['gunsmiths-kit', 'powder-horn', 'gunslingers-kit']) expect(item(id)).toBeDefined();
    expect(weaponOf('musket')).toMatchObject({ price: 150000, proficiency: 'exotic', groups: ['firearms'] });
    expect(item('pistol').price).toBe(100000);
    expect(item('revolver').price).toBe(400000);
    expect(item('fire-lance').price).toBe(2500);
    expect(item('black-powder').price).toBe(1000);
    expect(coreCatalog.sourceByKind.items.musket).toBe('Pathfinder RPG Ultimate Combat');
    expect(feat('weapon-focus-musket')).toBeDefined();
    expect(coreCatalog.itemAbilities.map(({ id }) => id)).toEqual(expect.arrayContaining(['dry-load', 'lucky', 'lucky-greater', 'reliable', 'reliable-greater']));
  });

  it('removes every firearm entry with UC off, and drops the gunslinger kit with UE off', () => {
    const off = characterCatalog(coreCatalog, { disabledSources: ['uc'] });
    // Ultimate Equipment's named pistols stay with their own source.
    expect(off.items.filter((value) => value.type === 'weapon' && value.firearm).map(({ id }) => id)).toEqual(['firedrake-pistol', 'pistol-of-the-infinite-sky']);
    expect(off.items.some((value) => value.id === 'gunsmiths-kit' || value.id === 'powder-horn')).toBe(false);
    expect(off.feats.some(({ id }) => id === 'gunsmithing' || id === 'weapon-focus-musket')).toBe(false);
    expect(off.itemAbilities.some(({ id }) => id === 'reliable')).toBe(false);
    const noUe = characterCatalog(coreCatalog, { disabledSources: ['ue'] });
    expect(noUe.items.some(({ id }) => id === 'gunslingers-kit')).toBe(false);
    expect(noUe.items.some(({ id }) => id === 'gunsmiths-kit')).toBe(true);
    expect(noUe.turnedOff['items:gunslingers-kit']).toBeDefined();
    expect(characterCatalog(coreCatalog, {}).items.some(({ id }) => id === 'gunslingers-kit')).toBe(true);
  });

  it('rejects firearm data the loader cannot resolve', () => {
    const yaml = (body: string) => ({ '../src/data/pf1e/core/zz-test-guns.yaml': `kind: items\nentries:\n${body}` });
    const gun = (extra: string) => `  - id: gun\n    name: Gun\n    type: weapon\n    price: 100\n    weight: 1\n    proficiency: exotic\n    category: ranged\n    damage: { small: "1d6", medium: "1d8" }\n    critical: { threat: 20, multiplier: 4 }\n    range: 20\n    damageType: B\n    special: []\n    hands: 1\n    strength: none\n    groups: [firearms]\n    made: [metal]\n${extra}`;
    const base = Object.fromEntries(Object.entries(import.meta.glob<string>('../src/data/pf1e/core/*.yaml', { query: '?raw', import: 'default', eager: true })));
    expect(() => loadCatalog({ ...base, ...yaml(gun('    firearm: { kind: advanced, misfire: 1, burst: 5, capacity: 6 }\n')) })).toThrow(/burst is for early firearms/);
    expect(() => loadCatalog({ ...base, ...yaml(gun('    firearm: { kind: early, misfire: 1, burst: 5, capacity: 1, melee: nothing }\n')) })).toThrow(/unknown reference nothing/);
  });
});

describe('firearm proficiency and feats', () => {
  it('needs Exotic Weapon Proficiency (Firearms) under emerging guns', () => {
    const without = lines(shooter([held('musket')]));
    expect(without[0].notes).toContain('Not proficient');
    const proficient = lines(shooter([held('musket')], { feats: ewp }));
    expect(proficient[0].notes).not.toContain('Not proficient');
    expect(feat('exotic-weapon-proficiency-firearms')!.name).toContain('Firearms');
  });

  it('adds Weapon Focus (Musket) to the musket only', () => {
    const choices = shooter([held('musket'), owned('pistol', 'carried', { grip: undefined })], { feats: ewp, level1: 'weapon-focus-musket' });
    const [musket, pistol] = lines(choices);
    const plain = lines(shooter([held('musket')], { feats: ewp }))[0];
    expect(musket.hit).toBe(plain.hit + 1);
    expect(pistol.hit).toBe(plain.hit);
  });

  it('offers Firearms as a fighter weapon training group', () => {
    expect(coreCatalog.choiceOptions.some(({ id }) => id === 'fighter-weapon-training-firearms')).toBe(true);
  });
});

describe('firearm lines', () => {
  const bullets = owned('firearm-bullet', 'carried', { quantity: 20 });
  const musket = (entries: Omit<InventoryEntry, 'key'>[] = [], extra: Partial<InventoryEntry> = {}, options: Parameters<typeof shooter>[1] = { feats: ewp }) =>
    lines(shooter([held('musket', extra), ...entries], options))[0];

  it('shows misfire, capacity, range and loading', () => {
    const line = musket([bullets, owned('paper-cartridge', 'carried', { quantity: 10 }), owned('black-powder', 'carried', { quantity: 10 })]);
    expect(line.firearm).toMatchObject({
      misfire: '1–2 (5 ft.)', capacity: 1, range: 'Touch AC within 40 ft. · Max range 200 ft.', load: 'Load: full-round action per barrel',
      powder: { doses: 10, shots: 10 },
    });
    expect(line.firearm!.loads).toContainEqual({
      name: 'Paper cartridge', quantity: 10, misfire: '1–3 (5 ft.)', load: 'loads as a standard action',
    });
    expect(line.firearm!.loads).toContainEqual(expect.objectContaining({ name: 'Firearm bullets', quantity: 20, misfire: '1–2 (5 ft.)' }));
    expect(line.ammo).toBeUndefined();
  });

  it('says so when no firearm ammunition is carried and ignores stored ammunition', () => {
    expect(musket().firearm!.loads).toEqual([]);
    expect(musket([{ ...bullets, location: 'stored' }]).firearm!.loads).toEqual([]);
  });

  it('computes misfire values from broken, proficiency, ability and load', () => {
    const misfireOf = (id: string, loadId: string, extra: Partial<InventoryEntry> = {}, options: Parameters<typeof shooter>[1] = { feats: ewp }) =>
      lines(shooter([held(id, extra), owned(loadId, 'carried', { quantity: 5 })], options))[0].firearm!.loads[0].misfire;
    expect(misfireOf('musket', 'firearm-bullet')).toBe('1–2 (5 ft.)');
    expect(misfireOf('musket', 'paper-cartridge')).toBe('1–3 (5 ft.)');
    expect(misfireOf('musket', 'firearm-bullet', { broken: true })).toBe('1–6 (5 ft.)');
    expect(misfireOf('musket', 'firearm-bullet', { broken: true, enhancement: 1, abilities: ['reliable'] })).toBe('1–5 (5 ft.)');
    expect(misfireOf('pistol', 'firearm-bullet', { enhancement: 1, abilities: ['reliable-greater'] })).toBe('none');
    expect(misfireOf('pistol', 'firearm-bullet', {}, {})).toBe('1–5 (5 ft.)');
    expect(misfireOf('blunderbuss', 'flare-cartridge')).toBe('1–3 (10 ft.)');
    expect(misfireOf('musket', 'flare-cartridge')).toBe('1–4 (5 ft.)');
    expect(misfireOf('revolver', 'metal-cartridge')).toBe('1');
  });

  it('applies Rapid Reload and gives scatter and explosion notes', () => {
    const rapid = lines(shooter([held('musket')], { feats: ewp, level1: 'rapid-reload-musket' }))[0];
    expect(rapid.firearm!.load).toBe('Load: standard action per barrel');
    expect(musket().firearm!.notes).toContain('One hand: −4 on attack rolls');
  });

  it('shows scatter weapons, the fire lance and combination firearms', () => {
    const scatter = lines(shooter([held('blunderbuss')], { feats: ewp }))[0].firearm!;
    expect(scatter.notes.some((note) => note.startsWith('Scatter:'))).toBe(true);
    const lance = lines(shooter([held('fire-lance')], { feats: ewp }))[0].firearm!;
    expect(lance.range).toBe('Max range 50 ft.');
    expect(lance.usesAmmo).toBe(false);
    expect(lance.notes.some((note) => note.startsWith('A misfire makes it explode'))).toBe(true);
    const combo = lines(shooter([held('axe-musket')], { feats: ewp }));
    expect(combo.map(({ key }) => key)).toContain('e0:melee');
    expect(combo.find(({ key }) => key === 'e0:melee')!.name).toBe('Axe musket (battleaxe)');
  });

  it('applies the broken condition to attack, damage and critical', () => {
    const choices = (extra: Partial<InventoryEntry>) => shooter([held('musket', extra)], { feats: ewp });
    const fine = lines(choices({}))[0];
    const broken = lines(choices({ broken: true }))[0];
    expect(broken.hit).toBe(fine.hit - 2);
    expect(broken.notes).toContain('Broken');
    expect(broken.critical).toBe('×2');
    expect(broken.damage).toBe('1d12-2');
    expect(broken.breakdown.attack).toContainEqual({ label: 'Broken', value: -2 });
    expect(broken.firearm!.notes.some((note) => note.startsWith('A misfire makes it explode: 5-ft. burst'))).toBe(true);
    expect(broken.firearm!.broken).toBe(true);
  });

  it('counts an equipped buckler gun as a buckler', () => {
    const inventory = inventoryOf([owned('buckler-gun', 'equipped', { grip: 'off' })]);
    expect(equippedGear(inventory, coreCatalog).shield?.bonus).toBe(1);
    const withShield = inventoryOf([owned('buckler-gun', 'equipped', { grip: 'off' }), owned('heavy-steel-shield', 'equipped')]);
    expect(equippedGear(withShield, coreCatalog).shield?.id).toBe('heavy-steel-shield');
  });

  it('limits the hands each firearm can use', () => {
    expect(allowedGrips(weaponOf('pistol'))).toEqual(['main', 'off']);
    expect(allowedGrips(weaponOf('musket'))).toEqual(['two-handed']);
    expect(allowedGrips(weaponOf('buckler-gun'))).toEqual(['off']);
  });
});

describe('firearm rarity', () => {
  const priceIn = (id: string, house?: CharacterChoices['house']) => characterCatalog(coreCatalog, { ...(house ? { house } : {}) }).items.find((value) => value.id === id)!.price;
  it('changes prices', () => {
    const table: [string, number, number, number][] = [
      ['pistol', 100000, 25000, 10000], ['revolver', 400000, 400000, 40000], ['dagger-pistol', 74000, 18500, 7400],
      ['fire-lance', 2500, 625, 250], ['firearm-bullet', 100, 25, 10], ['paper-cartridge', 1200, 300, 120],
      ['black-powder', 1000, 250, 100], ['metal-cartridge', 1500, 1500, 150], ['gunsmiths-kit', 1500, 1500, 1500],
    ];
    for (const [id, emerging, commonplace, everywhere] of table) {
      expect(priceIn(id)).toBe(emerging);
      expect(priceIn(id, { firearms: 'commonplace' })).toBe(commonplace);
      expect(priceIn(id, { firearms: 'everywhere' })).toBe(everywhere);
    }
  });

  it('changes proficiency', () => {
    const proficient = (id: string, cls: string, house?: CharacterChoices['house']) =>
      !lines(shooter([held(id)], { cls, house }))[0].notes.includes('Not proficient');
    expect(proficient('pistol', 'fighter')).toBe(false);
    expect(proficient('pistol', 'fighter', { firearms: 'commonplace' })).toBe(true);
    expect(proficient('revolver', 'fighter', { firearms: 'commonplace' })).toBe(true);
    expect(proficient('musket', 'cleric', { firearms: 'everywhere' })).toBe(true);
    expect(proficient('musket', 'wizard', { firearms: 'everywhere' })).toBe(false);
  });
});

describe('firearm customization', () => {
  const entry = (itemId: string, custom: Partial<CustomEntry>): CustomEntry => ({ itemId, size: 'medium', ...custom });
  const ability = (id: string) => coreCatalog.itemAbilities.find((value) => value.id === id)!;
  it('places abilities', () => {
    expect(abilityProblem(coreCatalog, ability('reliable'), item('musket'))).toBeUndefined();
    expect(abilityProblem(coreCatalog, ability('reliable'), item('longbow'))).toBe('Reliable needs a firearm.');
    expect(abilityProblem(coreCatalog, ability('lucky'), item('pistol'))).toBeUndefined();
    expect(abilityProblem(coreCatalog, ability('dry-load'), item('metal-cartridge'))).toBeUndefined();
    expect(abilityProblem(coreCatalog, ability('dry-load'), item('paper-cartridge'))).toBeUndefined();
    expect(abilityProblem(coreCatalog, ability('dry-load'), item('firearm-bullet'))).toBe('Dry load needs an alchemical or metal cartridge.');
    expect(abilityProblem(coreCatalog, ability('conserving'), item('musket'))).toBe("Conserving can't go on a firearm.");
    expect(abilityProblem(coreCatalog, ability('conserving'), item('longbow'))).toBeUndefined();
  });

  it('prices them', () => {
    expect(customPrice(coreCatalog, entry('musket', { enhancement: 1, abilities: ['reliable'] }))).toBe(980000);
    expect(customPrice(coreCatalog, entry('musket', { enhancement: 1 }))).toBe(380000);
    expect(customPrice(coreCatalog, entry('metal-cartridge', { enhancement: 1, abilities: ['dry-load'] }))).toBe(9100);
  });
});

describe('broken firearms', () => {
  const inventory = (entries: Omit<InventoryEntry, 'key'>[]) => inventoryOf(entries);
  it('splits one firearm off a stack and merges it back', () => {
    const start = inventory([owned('pistol', 'carried', { quantity: 2 })]);
    const broken = ok(setBroken(start, coreCatalog, 'e0', true, ids()));
    expect(broken.inventory.entries.map(({ quantity, broken: flag }) => [quantity, flag])).toEqual([[1, undefined], [1, true]]);
    const key = broken.inventory.entries.find(({ broken: flag }) => flag)!.key;
    const repaired = ok(setBroken(broken.inventory, coreCatalog, key, false, ids()));
    expect(repaired.inventory.entries).toHaveLength(1);
    expect(repaired.inventory.entries[0].quantity).toBe(2);
  });

  it('refuses a non-firearm', () => {
    const outcome = setBroken(inventory([owned('longsword', 'carried')]), coreCatalog, 'e0', true, ids());
    expect(outcome).toEqual({ ok: false, message: 'Only firearms can be broken.' });
  });
});

describe('Gunsmithing', () => {
  const gunsmith = (extra: Parameters<typeof shooter>[1] = {}, entries: Omit<InventoryEntry, 'key'>[] = [owned('gunsmiths-kit', 'carried')]) =>
    shooter(entries, { feats: ['gunsmithing'], coins: 1000000, ...extra });
  const quote = (id: string, quantity: number, house?: CharacterChoices['house']) => gunsmithingQuote(characterCatalog(coreCatalog, { ...(house ? { house } : {}) }), id, quantity)!;

  it('quotes price, materials and time', () => {
    expect(quote('pistol', 1)).toMatchObject({ priceCp: 100000, materialsCp: 50000, days: 1 });
    expect(quote('musket', 1)).toMatchObject({ priceCp: 150000, materialsCp: 75000, days: 2 });
    expect(quote('firearm-bullet', 30)).toMatchObject({ priceCp: 3000, materialsCp: 300, days: 1 });
    expect(quote('paper-cartridge', 10)).toMatchObject({ priceCp: 12000, materialsCp: 6000, days: 1, needsAlchemy: true });
    expect(quote('revolver', 1)).toMatchObject({ priceCp: 400000, materialsCp: 200000, days: 4, discretion: true });
    expect(quote('pistol', 1, { firearms: 'commonplace' })).toMatchObject({ priceCp: 25000, materialsCp: 12500 });
    expect(gunsmithingItems(coreCatalog).some(({ id }) => id === 'musket')).toBe(true);
  });

  it('needs the feat, the kit and Craft (alchemy) for cartridges', () => {
    const run = (choices: CharacterChoices, itemId: string, quantity = 1): CraftOutcome =>
      startGunsmithing(catalogOf(choices), choices, sheetOf(choices), { itemId, quantity }, ids());
    expect(run(gunsmith({}, []), 'pistol')).toEqual({ ok: false, message: "You need a gunsmith's kit in your inventory." });
    expect(run(shooter([owned('gunsmiths-kit', 'carried')], { coins: 1000000 }), 'pistol')).toEqual({ ok: false, message: 'You need the Gunsmithing feat.' });
    expect(run(gunsmith(), 'paper-cartridge', 10)).toEqual({ ok: false, message: 'Alchemical cartridges need 1 rank in Craft (alchemy).' });
    expect(run(gunsmith(), 'pistol', 0)).toEqual({ ok: false, message: 'Choose a quantity from 1 to 999.' });
  });

  it('runs a project to a crafted firearm, then repairs one', () => {
    const choices = gunsmith();
    const catalog = catalogOf(choices);
    const started = ok(startGunsmithing(catalog, choices, sheetOf(choices), { itemId: 'pistol', quantity: 1 }, ids()));
    expect(started.choices.inventory!.coins).toBe(1000000 - 50000);
    expect(started.choices.crafting?.project).toMatchObject({ kind: 'gunsmithing', itemId: 'pistol', daysNeeded: 1, daysDone: 0 });
    const second = startGunsmithing(catalog, started.choices, sheetOf(started.choices), { itemId: 'musket', quantity: 1 }, ids());
    expect(second.ok).toBe(false);
    const done = ok(logGunsmithingDay(catalog, started.choices, ids()));
    expect(done.message).toBe('Crafted Pistol');
    expect(done.choices.crafting?.project).toBeUndefined();
    expect(done.choices.crafting?.history[0]).toMatchObject({ outcome: 'crafted' });
    expect(done.choices.inventory!.entries.some(({ itemId }) => itemId === 'pistol')).toBe(true);

    const broken = gunsmith({}, [owned('gunsmiths-kit', 'carried'), owned('musket', 'carried', { broken: true })]);
    const fixed = ok(repairFirearm(catalogOf(broken), broken, sheetOf(broken), 'e1', ids()));
    expect(fixed.message).toBe('Repaired Musket');
    expect(fixed.choices.inventory!.entries.find(({ itemId }) => itemId === 'musket')!.broken).toBeUndefined();
  });
});

describe('buying firearms', () => {
  it('unpacks the gunslinger kit with its gunsmith kit and powder horn', () => {
    const start = inventoryOf([], 1000000);
    const bought = ok(acquire(start, coreCatalog, { itemId: 'gunslingers-kit', quantity: 1, size: 'medium' }, ids()));
    const have = bought.inventory.entries.map(({ itemId }) => itemId);
    expect(have).toEqual(expect.arrayContaining(['gunsmiths-kit', 'powder-horn', 'mess-kit']));
    expect(bought.inventory.entries).toHaveLength(12);
  });

  it('keeps firearm ammunition out of the free ammunition rule', () => {
    const choices = shooter([held('musket'), owned('firearm-bullet', 'carried', { quantity: 5 })], { feats: ewp, house: { freeAmmo: true } });
    expect(lines(choices)[0].firearm!.loads[0].quantity).toBe(5);
  });
});

describe('battered starting firearms', () => {
  function gunslinger() {
    const choices = shooter([], { cls: 'gunslinger' });
    choices.raceId = 'halfling';
    choices.picks['gunslinger-starter:gunslinger:1'] = ['gunslinger-starter-pistol'];
    choices.inventory = ok(startInventory(200000, 'Starting gold', ids())).inventory;
    return choices;
  }
  function claim(choices = gunslinger()) {
    return claimGunsmithStarter(catalogOf(choices), choices, sheetOf(choices).progression, ids());
  }

  it('claims one size-matched, separate firearm and allows a new claim after Undo', () => {
    const choices = gunslinger();
    choices.inventory!.entries.push({ key: 'normal', ...owned('pistol', 'carried', { size: 'small' }) });
    const inventory = ok(claim(choices)).inventory;
    expect(inventory.entries).toHaveLength(2);
    expect(inventory.entries[1]).toMatchObject({ itemId: 'pistol', battered: true, quantity: 1, location: 'carried', size: 'small' });
    expect(inventory.log.at(-1)).toMatchObject({ kind: 'gunsmith-award', cp: 0, quantity: 1 });
    expect(claim({ ...choices, inventory }).ok).toBe(false);
    const undone = ok(undoLast(inventory, catalogOf(choices))).inventory;
    expect(undone.entries).toEqual(choices.inventory!.entries);
    expect(claim({ ...choices, inventory: undone }).ok).toBe(true);
    expect(claim({ ...choices, inventory: undefined }).ok).toBe(false);
    expect(claim({ ...choices, house: { firearms: 'everywhere' } }).ok).toBe(false);
  });

  it('sells for the rolled amount and keeps claim and misfire provenance on Undo', () => {
    const choices = { ...gunslinger(), house: { firearms: 'commonplace' as const } };
    const catalog = catalogOf(choices);
    const claimed = ok(claim(choices)).inventory;
    const key = claimed.entries[0].key;
    const broken = ok(setBroken(claimed, catalog, key, true, ids())).inventory;
    const misfire = ok(setBroken(broken, catalog, key, true, ids(), 'misfire')).inventory;
    expect(misfire.entries[0]).toMatchObject({ broken: true, breakCause: 'misfire', battered: true });
    expect(sell(misfire, catalog, key, 1, ids(), { scrapGp: 3 }).ok).toBe(false);
    expect(sell(misfire, catalog, key, 1, ids(), { scrapGp: 41 }).ok).toBe(false);
    const sold = ok(sell({ ...misfire, sellPercent: 0 }, catalog, key, 1, ids(), { scrapGp: 22 })).inventory;
    expect(sold.coins - claimed.coins).toBe(2200);
    expect(claim({ ...choices, inventory: sold }).ok).toBe(false);
    expect(ok(undoLast(sold, catalog)).inventory.entries[0]).toEqual(misfire.entries[0]);
    expect(ok(setBroken(misfire, catalog, key, false, ids())).inventory.entries[0].breakCause).toBeUndefined();
  });

  it('restores in one day, locking removal and customization until completion', () => {
    const choices = gunslinger();
    const catalog = catalogOf(choices);
    const inventory = ok(claim(choices)).inventory;
    const { key } = inventory.entries[0];
    inventory.entries = [{ ...inventory.entries[0], grip: 'main', location: 'equipped', broken: true, breakCause: 'misfire' },
      { key: 'kit', ...owned('gunsmiths-kit', 'carried') }];
    const equipped = { ...choices, inventory };
    const started = ok(startGunsmithUpgrade(catalog, equipped, sheetOf(equipped), key, ids())).choices;
    expect(started.inventory!.coins).toBe(inventory.coins - 30_000);
    const { crafting } = started;
    expect(sell(started.inventory!, catalog, key, 1, ids(), { crafting, scrapGp: 22 }).ok).toBe(false);
    expect(discard(started.inventory!, catalog, key, 1, ids(), { crafting }).ok).toBe(false);
    expect(customize(started.inventory!, catalog, key, { masterwork: true }, { crafting }, ids()).ok).toBe(false);
    const off = { ...started, disabledSources: ['uc'] };
    expect(finishGunsmithUpgrade(catalogOf(off), off, sheetOf(off), ids()).ok).toBe(false);
    const done = ok(finishGunsmithUpgrade(catalog, started, sheetOf(started), ids())).choices;
    expect(done.inventory!.entries[0]).toEqual({ key, itemId: 'pistol', quantity: 1, size: 'small', grip: 'main', location: 'equipped', masterwork: true });
    expect(done.crafting?.project).toBeUndefined();
    expect(undoLast(done.inventory!, catalog).ok).toBe(false);
    expect(claim(done).ok).toBe(false);
  });
});
