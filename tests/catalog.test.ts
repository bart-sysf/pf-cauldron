import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { yamlFiles, root, files, apgRoot, ueRoot, ucRoot, umRoot, uiRoot, uwRoot, argRoot, acgRoot, carrionCrownRoot, bestiaryRoot, bestiary2Root, bestiary6Root, ucaRoot, dungeoneersRoot, armoryRoot, armory2Root, arcaneAnthologyRoot, divineAnthologyRoot, innerSeaGodsRoot, ui, coreOnly } from './catalog-files';

describe('catalog', () => {
  it('can serialize the full catalog without losing data', () => {
    expect(JSON.parse(JSON.stringify(coreCatalog))).toStrictEqual(coreCatalog);
  });

  it('merges spell texts from the rules sources', () => {
    expect(allSpellTexts().get('fireball')?.description.length).toBeGreaterThan(0);
  });

  it('loads the APG Oracle choice roster under the APG manifest', () => {
    expect(coreCatalog.sourceIdByKind.classes.oracle).toBe('apg');
    const options = Object.entries(coreCatalog.sourceIdByKind['choice-options'])
      .filter(([, source]) => source === 'apg').map(([id]) => id);
    expect(options.filter((id) => id.startsWith('oracle-mystery-'))).toHaveLength(10);
    expect(options.filter((id) => id.startsWith('oracle-curse-'))).toHaveLength(6);
    expect(options.filter((id) => id.startsWith('oracle-revelation-'))).toHaveLength(100);
    const rows = Object.entries(coreCatalog.spellGrants.oracle).filter(([id]) => id.startsWith('oracle-mystery-')).flatMap(([, rows]) => rows);
    expect(rows).toHaveLength(90);
    expect(coreCatalog.sourceIdByKind['spell-grants:oracle']['oracle-mystery-life']).toBe('apg');
  });

  it.each([
    ['oracle-option-missing', '{ spell: heal, level: 4, at: 8, basis: oracle }', /unknown choice option oracle-option-missing/],
    ['fighter-weapon-training-axes', '{ spell: spell-missing, level: 4, at: 8, basis: oracle }', /unknown reference spell-missing/],
    ['fighter-weapon-training-axes', '{ spell: heal, level: 10, at: 8, basis: oracle }', /oracle.*level/],
    ['fighter-weapon-training-axes', '{ spell: heal, level: 4, at: 0, basis: curse }', /oracle.*at/],
    ['fighter-weapon-training-axes', '{ spell: heal, level: 4, at: 8, basis: oracle }, { spell: heal, level: 5, at: 9, basis: oracle }', /duplicate spell heal/],
  ])('validates Oracle spell grants for %s with %s', (option, rows, error) => {
    expect(() => loadCatalog({ ...files(), 'oracle.yaml': `kind: spell-grants\noracle: { ${option}: [${rows}] }\n` })).toThrow(error);
  });

  it('rejects a duplicate Oracle spell-grant key across documents', () => {
    const grant = 'kind: spell-grants\noracle: { fighter-weapon-training-axes: [{ spell: heal, level: 4, at: 8, basis: oracle }] }\n';
    expect(() => loadCatalog({ ...files(), 'oracle.yaml': grant, 'oracle-duplicate.yaml': grant })).toThrow(/duplicate spell grant fighter-weapon-training-axes/);
  });

  it('loads every Core class, race and skill family', () => {
    const catalog = coreOnly();
    expect(catalog.races.map(({ id }) => id)).toEqual(['human', 'dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling']);
    expect(catalog.classes.map(({ id }) => id)).toEqual(['arcane-trickster', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'wizard']);
    expect(catalog.classes.filter(({ prestige }) => !prestige).every(({ progression }) => progression?.levels.length === 20)).toBe(true);
    expect(catalog.classes.find(({ id }) => id === 'arcane-trickster')?.progression?.levels).toHaveLength(10);
    expect(catalog.skills.filter(({ id }) => id.startsWith('knowledge-'))).toHaveLength(10);
    expect(catalog.feats.find(({ id }) => id === 'weapon-focus-longsword')).toMatchObject({
      parameter: { kind: 'weapon', baseId: 'weapon-focus', target: 'longsword' },
    });
    expect(catalog.spells.find(({ id }) => id === 'magic-missile')).toMatchObject({
      levels: { wizard: 1, sorcerer: 1 },
    });
    expect(catalog.deities.map(({ name }) => name)).toEqual([
      'Abadar', 'Asmodeus', 'Calistria', 'Cayden Cailean', 'Desna', 'Erastil', 'Gorum', 'Gozreh',
      'Iomedae', 'Irori', 'Lamashtu', 'Nethys', 'Norgorber', 'Pharasma', 'Rovagug', 'Sarenrae',
      'Shelyn', 'Torag', 'Urgathoa', 'Zon-Kuthon',
    ]);
    expect(catalog.manifests.map(({ id }) => id)).toEqual(['core']);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });
  const bundled = () => ({
      ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ueRoot, 'ue/'),
      ...yamlFiles(ucRoot, 'uc/'), ...yamlFiles(carrionCrownRoot, 'carrion-crown/'), ...yamlFiles(bestiaryRoot, 'bestiary/'), ...yamlFiles(bestiary2Root, 'bestiary-2/'), ...yamlFiles(bestiary6Root, 'bestiary-6/'), ...yamlFiles(umRoot, 'um/'), ...yamlFiles(ucaRoot, 'uca/'),
      ...yamlFiles(uiRoot, 'ui/'), ...yamlFiles(uwRoot, 'uw/'), ...yamlFiles(argRoot, 'arg/'), ...yamlFiles(acgRoot, 'acg/'), ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
      ...yamlFiles(armoryRoot, 'adventurers-armory/'), ...yamlFiles(armory2Root, 'adventurers-armory-2/'),
      ...yamlFiles(arcaneAnthologyRoot, 'arcane-anthology/'), ...yamlFiles(divineAnthologyRoot, 'divine-anthology/'),
      ...yamlFiles(innerSeaGodsRoot, 'inner-sea-gods/'),
  });
  it('loads the bundled catalog through the same YAML entry point', () => {
    expect(coreCatalog).toEqual(loadCatalog(bundled()));
  }, 10_000);
  // 96 book feats, plus 32 weapon feats for the wrist launchers and the spring blade.
  it('owns 100 spells and 128 feats in the Ultimate Intrigue source', () => {
    const owned = (kind: 'spells' | 'feats') => Object.values(coreCatalog.sourceIdByKind[kind]).filter((id) => id === 'ui');
    expect(owned('spells')).toHaveLength(100);
    expect(owned('feats')).toHaveLength(128);
  });
  it('rejects Shaman spirit data that breaks the loader checks', () => {
    const input = bundled;
    const edit = (path: string, from: string, to: string) => {
      const files = input();
      expect(files[path], path).toContain(from);
      return { ...files, [path]: files[path].replace(from, to) };
    };
    expect(() => loadCatalog(edit('acg/spell-grants-shaman.yaml', '    - { level: 7, spell: control-weather }\n', ''))).toThrow(/spirit magic needs exactly one spell at level 7/);
    expect(() => loadCatalog(edit('acg/spell-grants-shaman.yaml', '  shaman-spirit-battle:', '  shaman-spirit-nowhere:'))).toThrow(/unknown Shaman spirit shaman-spirit-nowhere/);
  });
  it('rejects a shamanSpirit feature with a level gate', () => {
    const files = bundled();
    const path = 'acg/features-shaman.yaml';
    const from = '    shamanSpirit: ability\n';
    expect(files[path]).toContain(from);
    expect(() => loadCatalog({ ...files, [path]: files[path].replace(from, `${from}    minLevel: 3\n`) })).toThrow(/minLevel.*gated by its tier/);
  });
  it('rejects a castable-spell prerequisite naming an unknown spell', () => {
    const input = ui();
    input['ui/feats.yaml'] = input['ui/feats.yaml'].replace('ids: [darkness]', 'ids: [spell-missing]');
    expect(() => loadCatalog(input)).toThrow(/ui\/feats.yaml.*unknown reference spell-missing/);
  });
  it('loads the item effects from their owning books', () => {
    const core = coreOnly();
    const remedies = coreCatalog;
    expect(core.items.find(({ id }) => id === 'antitoxin')?.onUse).toEqual({ condition: 'item-antitoxin' });
    expect(core.conditions.filter(({ itemOnly }) => itemOnly).map(({ id }) => id)).toEqual([
      'item-antitoxin', 'item-elixir-of-hiding', 'item-elixir-of-swimming', 'item-elixir-of-tumbling', 'item-elixir-of-vision',
      'item-salve-of-slipperiness', 'item-candle-of-invocation']);
    for (const id of ['antiplague', 'meditation-tea', 'soothe-syrup', 'twitch-tonic', 'wismuth-salix']) {
      expect(remedies.items.find((item) => item.id === id)?.onUse).toEqual({ condition: `item-${id}` });
      expect(remedies.conditions.find((condition) => condition.id === `item-${id}`)).toMatchObject({
        category: 'buff', itemOnly: true, effects: [{ kind: 'stat-modifier', bonusType: 'alchemical' }],
      });
      expect(remedies.sourceIdByKind.conditions?.[`item-${id}`]).toBe('ue');
    }
  });
  it.each([
    [{ condition: 'missing' }, true, /onUse.condition.*unknown reference missing/],
    [{ condition: 'item-antitoxin', rounds: 0 }, true, /onUse.rounds/],
    [{ condition: 'item-antitoxin', rounds: 1.5 }, true, /onUse.rounds/],
    [{ condition: 'item-antitoxin', rounds: 14401 }, true, /onUse.rounds/],
    [{ condition: 'item-antitoxin' }, false, /onUse.*requires a consumable or tracked uses/],
  ] as const)('validates item on-use metadata %j', (onUse, consumable, error) => {
    const yaml = `kind: items\nentries:\n  - { id: test-item, name: Test, type: gear, section: substance, price: 1, weight: 0${consumable ? ', consumable: true' : ''}, onUse: ${JSON.stringify(onUse)} }\n`;
    expect(() => loadCatalog({ ...files(), 'test-item.yaml': yaml })).toThrow(error);
  });
  it.each([
    ['category: two-handed, hands: 2', true],
    ['category: one-handed, hands: 2', true],
    ['category: ranged, hands: 1', true],
    ['category: light, hands: 1', false],
  ] as const)('checks worn weapons: %s', (fields, rejected) => {
    const yaml = `kind: items\nentries:\n  - { id: test-worn, name: Test, type: weapon, price: 1, weight: 1, proficiency: martial, ${fields}, damage: { small: "1d3", medium: "1d4" }, critical: { threat: 20, multiplier: 2 }, damageType: B, special: [], strength: full, groups: [], made: [metal], wornAttack: feet }\n`;
    const load = () => loadCatalog({ ...files(), 'test-worn.yaml': yaml });
    if (rejected) expect(load).toThrow(/wornAttack.*worn weapon/);
    else expect(load).not.toThrow();
  });
  it('keeps class feature names free of leftover sentences', () => {
    for (const entry of coreOnly().classes) {
      expect(entry.features.filter((name) => name.includes('\n') || name.endsWith('.')), entry.id).toEqual([]);
    }
  });
});
