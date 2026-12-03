import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts, parseSpellTexts } from '../src/catalog/spell-texts';
const root = new URL('../src/data/pf1e/core/', import.meta.url);
const yamlFiles = (directory: URL, prefix = '') => Object.fromEntries(
  readdirSync(directory).filter((path) => path.endsWith('.yaml'))
    .map((path) => [prefix + path, readFileSync(new URL(path, directory), 'utf8')]),
);
const files = () => yamlFiles(root);
const apgRoot = new URL('../src/data/pf1e/apg/', import.meta.url);
const ueRoot = new URL('../src/data/pf1e/ue/', import.meta.url);
const ucRoot = new URL('../src/data/pf1e/uc/', import.meta.url);
const umRoot = new URL('../src/data/pf1e/um/', import.meta.url);
const uiRoot = new URL('../src/data/pf1e/ui/', import.meta.url);
const uwRoot = new URL('../src/data/pf1e/uw/', import.meta.url);
const argRoot = new URL('../src/data/pf1e/arg/', import.meta.url);
const acgRoot = new URL('../src/data/pf1e/acg/', import.meta.url);
const carrionCrownRoot = new URL('../src/data/pf1e/carrion-crown/', import.meta.url);
const ucaRoot = new URL('../src/data/pf1e/uca/', import.meta.url);
const dungeoneersRoot = new URL('../src/data/pf1e/dungeoneers-handbook/', import.meta.url);
const coreBook = 'Pathfinder RPG Core Rulebook';
const isCore = (kind: 'spells' | 'feats', id: string) => coreCatalog.sourceByKind[kind][id] === coreBook;
const ui = () => ({
  ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ueRoot, 'ue/'), ...yamlFiles(ucRoot, 'uc/'),
  ...yamlFiles(umRoot, 'um/'), ...yamlFiles(ucaRoot, 'uca/'), ...yamlFiles(uiRoot, 'ui/'), ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
});
const extension = () => yamlFiles(new URL('./fixtures/catalog/extension/', import.meta.url), 'extension/');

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
    const catalog = loadCatalog(files());
    expect(catalog.races.map(({ id }) => id)).toEqual(['human', 'dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling']);
    expect(catalog.classes.map(({ id }) => id)).toEqual(['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'wizard']);
    expect(catalog.classes.every(({ progression }) => progression?.levels.length === 20)).toBe(true);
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
  it('loads the bundled catalog through the same YAML entry point', () => {
    expect(coreCatalog).toEqual(loadCatalog({
      ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ueRoot, 'ue/'),
      ...yamlFiles(ucRoot, 'uc/'), ...yamlFiles(carrionCrownRoot, 'carrion-crown/'), ...yamlFiles(umRoot, 'um/'), ...yamlFiles(ucaRoot, 'uca/'),
      ...yamlFiles(uiRoot, 'ui/'), ...yamlFiles(uwRoot, 'uw/'), ...yamlFiles(argRoot, 'arg/'), ...yamlFiles(acgRoot, 'acg/'), ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
    }));
  }, 10_000);
  // 94 book feats, plus 32 weapon feats for the wrist launchers and the spring blade.
  it('owns 100 spells and 126 feats in the Ultimate Intrigue source', () => {
    const owned = (kind: 'spells' | 'feats') => Object.values(coreCatalog.sourceIdByKind[kind]).filter((id) => id === 'ui');
    expect(owned('spells')).toHaveLength(100);
    expect(owned('feats')).toHaveLength(126);
  });
  it('rejects a castable-spell prerequisite naming an unknown spell', () => {
    const input = ui();
    input['ui/feats.yaml'] = input['ui/feats.yaml'].replace('ids: [darkness]', 'ids: [spell-missing]');
    expect(() => loadCatalog(input)).toThrow(/ui\/feats.yaml.*unknown reference spell-missing/);
  });
  it('loads the item effects from their owning books', () => {
    const core = loadCatalog(files());
    const remedies = coreCatalog;
    expect(core.items.find(({ id }) => id === 'antitoxin')?.onUse).toEqual({ condition: 'item-antitoxin' });
    expect(core.conditions.filter(({ itemOnly }) => itemOnly).map(({ id }) => id)).toEqual(['item-antitoxin']);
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
    [{ condition: 'item-antitoxin', rounds: 1001 }, true, /onUse.rounds/],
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
    for (const entry of loadCatalog(files()).classes) {
      expect(entry.features.filter((name) => name.includes('\n') || name.endsWith('.')), entry.id).toEqual([]);
    }
  });
  it.each([
    ['unknown-trait', '{ kind: race, raceId: gnome }', /trait: unknown racial trait unknown-trait/],
    ['dwarf-stonecunning', '{ kind: race, raceId: gnome }', /trait: unknown racial trait dwarf-stonecunning/],
    ['test-race-power', '{ kind: race, raceId: gnome }', /trait: unknown racial trait test-race-power/],
    ['gnome-gnome-magic', '{ kind: class, classId: fighter, level: 1 }', /trait: unknown racial trait gnome-gnome-magic/],
  ])('validates a linked racial trait %s from %s', (trait, source, error) => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: ${source}
    trait: ${trait}
    summary: A test power.
    effects: []
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml })).toThrow(error);
  });

  it('rejects a minimum ability gate on a feature with effects', () => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: { kind: race, raceId: gnome }
    minimumAbility: { ability: cha, value: 11 }
    summary: A test power.
    effects: [{ kind: skill-modifier, skill: stealth, value: 2 }]
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml }))
      .toThrow(/minimumAbility only gates uses; move effects to another feature/);
  });

  it('rejects a natural attack suppressed by an unknown state', () => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: { kind: race, raceId: gnome }
    summary: A test power.
    effects:
      - { kind: natural-attack, id: bite, name: Bite, damage: { small: 1d3, medium: 1d4 }, damageType: B/P/S, unless: missing-state }
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml })).toThrow(/unless: unknown state missing-state/);
  });

  it('rejects duplicate IDs with file and field', () => {
    expect(() => loadCatalog({...files(), 'z-duplicate.yaml': 'kind: languages\nentries:\n  - id: common\n    name: Duplicate\n'})).toThrow(/z-duplicate.yaml.*entries.0.id.*duplicate.*languages.yaml/i);
  });
  it('rejects a without-class-feature prerequisite for an unknown option', () => {
    const input = files();
    input['class-choice-grants.yaml'] = input['class-choice-grants.yaml']!.replace('ids: [ranger-bond-animal]', 'ids: [unknown-bond]');
    expect(() => loadCatalog(input)).toThrow(/class-choice-grants.yaml.*prerequisites.1.ids.*unknown-bond/);
  });
  it('reserves ids that start with hb- for homebrew', () => {
    expect(() => loadCatalog({ ...files(), 'z-reserved.yaml': 'kind: languages\nentries:\n  - id: hb-reserved\n    name: Reserved\n' }))
      .toThrow(/z-reserved.yaml.*IDs starting with hb- are reserved for homebrew/);
  });
  it('rejects unknown references with file and field', () => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('climb', 'unknown-skill');
    expect(() => loadCatalog(input)).toThrow(/classes.yaml.*classSkills.*unknown-skill/);
  });
  it.each([
    ['missing-mount', /companion.*unknown reference missing-mount/],
    ['horse', /druid-companion-horse is already listed by horse/],
  ])('rejects an invalid companion reference %s', (id, error) => {
    const input = files();
    input['class-choice-options.yaml'] = input['class-choice-options.yaml']!.replace(
      '  - id: druid-companion-horse', `  - id: druid-companion-horse
    companion: ${id}`,
    );
    expect(() => loadCatalog(input)).toThrow(error);
  });
  it.each([
    ['missing-class', /alternateOf.*unknown reference missing-class/],
    ['fighter', /alternateOf.*cannot itself be an alternate class/],
  ])('rejects an invalid alternate class reference %s', (id, error) => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('  - id: fighter', `  - id: fighter
    alternateOf: ${id}`);
    expect(() => loadCatalog(input)).toThrow(error);
  });
  it('rejects a state ID shared by unrelated classes', () => {
    const input = files();
    input['features-classes.yaml'] += `
  - id: test-fighter-state
    name: Test fighter state
    summary: Test state.
    source: { kind: class, classId: fighter, featureId: bravery }
    state: { id: rage, name: Raging }
    effects: []
`;
    expect(() => loadCatalog(input)).toThrow(/duplicate state ID rage/);
  });
  it('rejects malformed effects with their source path', () => {
    expect(() => loadCatalog({...files(), 'fixtures/malformed.yaml': readFileSync(new URL('./fixtures/catalog/malformed.yaml', import.meta.url), 'utf8')})).toThrow(/fixtures\/malformed.yaml.*effects.0.kind/);
  });
  it('loads a YAML-only extension through the same entry point', () => {
    const catalog = loadCatalog({ ...files(), ...extension() });
    expect(catalog.manifests.map(({ id }) => id)).toEqual(['core', 'test-training']);
    expect(catalog.sourceById['test-resolute']).toBe('Test Training Notes');
    expect(catalog.feats.find(f => f.id === 'test-resolute')).toMatchObject({category:'combat', prerequisites:[{kind:'minimum-ability',ability:'wis',value:13}],effects:[{kind:'stat-modifier',stat:'will',value:1}]});
  });
  it('rejects unsupported prerequisites with their field', () => {
    const input = files();
    input['feats.yaml'] = input['feats.yaml']!.replace('minimum-ability', 'unknown-prerequisite');
    expect(() => loadCatalog(input)).toThrow(/feats.yaml.*prerequisites.\d+.kind/);
  });
  it('rejects duplicate slot IDs', () => {
    const input = files();
    input['races.yaml'] = input['races.yaml']!.replace('human-bonus', 'fighter-bonus');
    expect(() => loadCatalog(input)).toThrow(/races.yaml.*effects.0.id.*duplicate slot/);
  });
  it('rejects duplicate YAML keys rather than silently replacing content', () => {
    expect(() => loadCatalog({...files(), 'broken.yaml':'kind: feats\nkind: skills\nentries: []\n'})).toThrow(/broken.yaml.*unique/i);
  });
  it('rejects invalid numeric fields', () => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('hitDie: 10', 'hitDie: -1');
    expect(() => loadCatalog(input)).toThrow(/classes.yaml.*hitDie/);
  });
});

describe('choice catalog validation', () => {
  it('checks cross-source references after grouping documents by manifest', () => {
    const input = { ...files(), ...extension() };
    input['extension/grants.yaml'] = input['extension/grants.yaml'].replace('id: dwarf', 'id: missing-race');
    expect(() => loadCatalog(input)).toThrow(/extension\/grants.yaml.*owner.*unknown reference missing-race/);
  });

  it('requires exactly one manifest per source directory', () => {
    const extra = extension();
    const manifest = extra['extension/manifest.yaml'];
    delete extra['extension/manifest.yaml'];
    expect(() => loadCatalog({ ...files(), ...extra })).toThrow(/extension\/.*missing manifest/);
    expect(() => loadCatalog({ ...files(), ...extension(), 'extension/second.yaml': manifest }))
      .toThrow(/extension\/second.yaml.*duplicate manifest.*extension\/manifest.yaml/);
  });

  it('rejects repeated group and grant keys between sources', () => {
    const extra = extension();
    expect(() => loadCatalog({
      ...files(), ...extra, 'extension/groups.yaml': extra['extension/groups.yaml'].replace('test-racial-training', 'level-feat'),
    })).toThrow(/extension\/groups.yaml.*duplicate group ID level-feat.*choice-groups.yaml/);
    expect(() => loadCatalog({
      ...files(), ...extra, 'extension/grants.yaml': extra['extension/grants.yaml'].replace('test-stone-hall', 'level-one'),
    })).toThrow(/extension\/grants.yaml.*duplicate slot ID level-one.*choice-grants.yaml/);
  });

  it('rejects malformed or cyclic choice operations, disabled grants and wrong pool references', () => {
    const input = { ...files(), ...extension() };
    const options = input['extension/options.yaml'];
    const grants = input['extension/grants.yaml'];
    expect(() => loadCatalog({ ...input, 'extension/options.yaml': options.replace('stat-modifier', 'unsupported') }))
      .toThrow(/extension\/options.yaml.*effects.0.kind/);
    expect(() => loadCatalog({ ...input, 'extension/options.yaml': options.replace('kind: stat-modifier, stat: fort', 'kind: ability-adjustment, ability: wis') }))
      .toThrow(/extension\/options.yaml.*ability adjustment pool/);
    expect(() => loadCatalog({ ...input, 'extension/grants.yaml': grants.replace('count: 1', 'count: 0') }))
      .toThrow(/extension\/grants.yaml.*allowance.count/);
    expect(() => loadCatalog({ ...input, 'extension/options.yaml': options.replace('groupId: test-racial-training', 'groupId: missing-group') }))
      .toThrow(/extension\/options.yaml.*groupId.*missing-group/);
  }, 15_000); // Four complete catalog parses also run alongside the other test files.

  describe('features', () => {
    const feature = (extra: string) => `kind: features
entries:
  - id: test-feature
    name: Test feature
    summary: A test feature.
    source: { kind: race, raceId: dwarf }
    effects: []
${extra}`;
    const load = (text: string) => () => loadCatalog({ ...files(), 'z-features.yaml': text });
    const replace = (from: string, to: string) => feature('').replace(from, to);

    it('loads a valid feature with its state', () => {
      const catalog = loadCatalog({
        ...files(),
        'z-features.yaml': replace('effects: []', 'state: { id: test-state, name: Testing }\n    effects:\n      - { kind: stat-modifier, stat: ac, value: 1, when: test-state }'),
      });
      expect(catalog.features.find(({ id }) => id === 'test-feature')?.state).toEqual({ id: 'test-state', name: 'Testing' });
      expect(catalog.features.find(({ id }) => id === 'barbarian-rage')?.state).toMatchObject({ id: 'rage', name: 'Raging' });
    });

    it.each([
      ['an unknown class', replace('{ kind: race, raceId: dwarf }', '{ kind: class, classId: nope, level: 1 }'), /z-features.yaml: entries.0.source.classId.*unknown reference nope/],
      ['an unknown race', replace('raceId: dwarf', 'raceId: nope'), /entries.0.source.raceId.*unknown reference nope/],
      ['an unknown feat', replace('{ kind: race, raceId: dwarf }', '{ kind: feat, featId: nope }'), /entries.0.source.featId.*unknown reference nope/],
      ['an unknown option', replace('{ kind: race, raceId: dwarf }', '{ kind: option, optionIds: [nope], levelOf: [] }'), /entries.0.source.optionIds.0.*unknown reference nope/],
      ['an unknown featureId', replace('{ kind: race, raceId: dwarf }', '{ kind: class, classId: barbarian, featureId: nope }'), /entries.0.source.featureId.*unknown reference nope/],
      ['an unknown granted feat', replace('effects: []', 'effects: [{ kind: grant-feat, id: nope }]'), /entries.0.effects.0.id.*unknown reference nope/],
      ['an unknown language', replace('effects: []', 'effects: [{ kind: language, id: nope }]'), /entries.0.effects.0.id.*unknown reference nope/],
      ['an unknown skill', replace('effects: []', 'effects: [{ kind: skill-modifier, skill: nope, value: 1 }]'), /entries.0.effects.0.skill.*unknown reference nope/],
      ['an unknown state', replace('effects: []', 'effects: [{ kind: stat-modifier, stat: ac, value: 1, when: nope }]'), /entries.0.effects.0.when.*unknown state nope/],
      ['a level above 20', replace('summary:', 'minLevel: 21\n    summary:'), /entries.0.minLevel/],
    ])('rejects %s', (_name, text, message) => {
      expect(load(text)).toThrow(message);
    });

    it('rejects a duplicate state ID', () => {
      const text = `kind: features
entries:
  - { id: first, name: First, summary: One, source: { kind: race, raceId: dwarf }, state: { id: dup, name: Dup }, effects: [] }
  - { id: second, name: Second, summary: Two, source: { kind: race, raceId: elf }, state: { id: dup, name: Dup }, effects: [] }
`;
      expect(load(text)).toThrow(/entries.1.state.id.*duplicate state ID dup/);
    });
  });
  it('carries the Core Craft and Profession specialties', () => {
    const ids = coreCatalog.skills.map(({ id }) => id);
    expect(ids.filter((id) => id.startsWith('craft-'))).toHaveLength(21);
    expect(ids.filter((id) => id.startsWith('profession-'))).toHaveLength(32);
    expect(ids).not.toContain('craft-stone');
    expect(ids).not.toContain('craft-wood');
    expect(ids).toEqual([...ids].sort());
    const feats = new Set(coreCatalog.feats.map(({ id }) => id));
    const options = new Set(coreCatalog.choiceOptions.map(({ id }) => id));
    for (const id of ids) {
      expect(feats.has(`skill-focus-${id}`), id).toBe(true);
      expect(options.has(`half-elf-skill-focus-${id}`), id).toBe(true);
      if (/^(craft|profession)-/.test(id)) expect(options.has(`gnome-obsessive-${id}`), id).toBe(true);
    }
    expect(coreCatalog.skills.find(({ id }) => id === 'profession-stable-master')?.name).toBe('Profession (stable master)');
    expect(coreCatalog.choiceOptions.find(({ id }) => id === 'gnome-obsessive-profession-stable-master')?.name).toBe('Profession (Stable Master)');
    expect(coreCatalog.feats.find(({ id }) => id === 'skill-focus-craft-stonemasonry')?.name).toBe('Skill Focus (Craft (stonemasonry))');
    const classSkills = (id: string) => coreCatalog.classes.find((entry) => entry.id === id)!.classSkills;
    expect(classSkills('wizard')).toEqual(expect.arrayContaining(['craft-calligraphy', 'profession-scribe']));
    expect(classSkills('barbarian')).toContain('craft-sculptures');
    expect(classSkills('barbarian').some((id) => id.startsWith('profession-'))).toBe(false);
  });

  it('has a spell text for every catalog spell and no others', () => {
    const texts = parseSpellTexts('texts/spells.yaml', readFileSync(new URL('texts/spells.yaml', root), 'utf8'));
    const ids = new Set(coreCatalog.spells.filter(({ id }) => isCore('spells', id)).map(({ id }) => id));
    expect(texts.size).toBe(623);
    expect([...ids].filter((id) => !texts.has(id))).toEqual([]);
    expect([...texts.keys()].filter((id) => !ids.has(id))).toEqual([]);
    expect(texts.get('acid-arrow')?.description.length).toBeGreaterThan(0);
  });
  describe('APG schema support', () => {
    const apgFiles = () => ({
      ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ucRoot, 'uc/'), ...yamlFiles(ueRoot, 'ue/'), ...yamlFiles(umRoot, 'um/'),
      ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
    });
    it('rejects an unknown replaces id', () => {
      const input = apgFiles();
      input['apg/alternate-racial-traits.yaml'] = input['apg/alternate-racial-traits.yaml'].replace('replaces: [dwarf-hatred]', 'replaces: [dwarf-nope]');
      expect(() => loadCatalog(input)).toThrow(/alternate-racial-traits.yaml.*replaces.*dwarf-nope/);
    });
    it('rejects a favored option with a scaling value', () => {
      const input = apgFiles();
      input['apg/favored-class-options.yaml'] = input['apg/favored-class-options.yaml'].replace('{ kind: stat-modifier, stat: cmd, value: 1,', '{ kind: stat-modifier, stat: cmd, value: { base: 1 },');
      expect(() => loadCatalog(input)).toThrow(/favored options take numeric stat, skill or feature-use effects/);
    });
    it('rejects a races prerequisite with one id', () => {
      const input = apgFiles();
      input['apg/feats.yaml'] = input['apg/feats.yaml'].replace('ids: ["elf", "half-elf", "gnome"]', 'ids: ["elf"]');
      expect(() => loadCatalog(input)).toThrow(/feats.yaml.*prerequisites.*ids/);
    });
  });
  it('has a spell text for every APG spell and no others', () => {
    const texts = parseSpellTexts('texts/spells.yaml', readFileSync(new URL('texts/spells.yaml', apgRoot), 'utf8'));
    const ids = coreCatalog.spells.filter(({ id }) => coreCatalog.sourceIdByKind.spells[id] === 'apg').map(({ id }) => id);
    expect(ids).toHaveLength(252);
    expect(texts.size).toBe(ids.length);
    expect(ids.filter((id) => !texts.has(id))).toEqual([]);
    expect(texts.get('feather-step')?.description.length).toBeGreaterThan(0);
    expect(texts.get('hungry-pit')?.description.length).toBeGreaterThan(0);
  });
  describe('spell components', () => {
    const texts = () => new Map([
      ...parseSpellTexts('texts/spells.yaml', readFileSync(new URL('texts/spells.yaml', root), 'utf8')),
      ...parseSpellTexts('texts/spells.yaml', readFileSync(new URL('texts/spells.yaml', apgRoot), 'utf8')),
    ]);
    function expectedDf(line: string) {
      const tokens: string[] = [];
      let depth = 0, current = '';
      for (const char of line.replace(/^[:\s]+/, '')) {
        if (char === '(') depth++;
        if (char === ')') depth--;
        if (char === ',' && depth === 0) { tokens.push(current.trim()); current = ''; } else current += char;
      }
      tokens.push(current.trim());
      let result: string | undefined;
      for (const token of tokens) {
        const word = /^[A-Za-z/]+/.exec(token)?.[0];
        if (word === 'DF') result = 'required';
        else if (word === 'M/DF') result = 'instead-of-material';
        else if (word === 'F/DF') result = 'instead-of-focus';
      }
      return result;
    }
    it('sets df from every Components line', () => {
      const all = texts();
      for (const spell of coreCatalog.spells.filter(({ id }) => all.has(id))) {
        // Mass Castigate inherits the components of Castigate from its text.
        const text = all.get(spell.id === 'castigate-mass' ? 'castigate' : spell.id);
        expect([spell.id, spell.components?.df]).toEqual([spell.id, expectedDf(text?.components ?? '')]);
      }
      expect(coreCatalog.spells.filter((spell) => isCore('spells', spell.id) && spell.components?.df)).toHaveLength(149);
    });
    it('lists costly components for exactly the spells whose text names gp', () => {
      const all = texts();
      const costly = new Set([...all].filter(([id, text]) => isCore('spells', id) && /\bgp\b/.test(text.components ?? '')).map(([id]) => id));
      const modelled = new Set(coreCatalog.spells.filter(({ id, components }) =>
        isCore('spells', id) && (components?.materials || components?.foci || components?.variants)).map(({ id }) => id));
      expect(costly.size).toBe(78);
      expect(modelled).toEqual(costly);
    });
    it('rejects an unknown component item', () => {
      const input = files();
      input['spells.yaml'] = input['spells.yaml']!.replace('{ item: gold-dust-25 }', '{ item: no-such-dust }');
      expect(() => loadCatalog(input)).toThrow(/spells.yaml.*components.materials.0.item.*unknown reference no-such-dust/);
    });
  });
  describe('companions', () => {
    const companions = loadCatalog(files()).companions;
    it('loads 18 animal companions and 11 familiars', () => {
      expect(companions).toHaveLength(29);
      expect(companions.filter(({ type }) => type === 'animal')).toHaveLength(18);
      expect(companions.filter(({ type }) => type === 'familiar')).toHaveLength(11);
    });
    it('maps every companion class choice option to exactly one entry', () => {
      const grants = ['druid-companion', 'ranger-companion', 'paladin-mount', 'wizard-familiar', 'sorcerer-familiar', 'magus-familiar', 'witch-familiar'];
      const options = coreCatalog.choiceOptions.filter(({ grantId }) => grantId && grants.includes(grantId));
      for (const option of options) expect(coreCatalog.companions.filter(({ optionIds }) => optionIds.includes(option.id))).toHaveLength(1);
    });
    it('rejects an unknown option reference', () => {
      const input = files();
      input['companions.yaml'] = input['companions.yaml']!.replace('druid-companion-ape', 'druid-companion-nope');
      expect(() => loadCatalog(input)).toThrow(/companions.yaml.*(nope|druid-companion-ape)/);
    });
    it('rejects an unknown skill reference', () => {
      const input = files();
      input['companions.yaml'] = input['companions.yaml']!.replace(/skills: \{ ([a-z-]+):/, 'skills: { no-such-skill:');
      expect(() => loadCatalog(input)).toThrow(/companions.yaml.*no-such-skill/);
    });
  });
  it('marks metamagic feats with their slot increase', () => {
    const metamagic = Object.fromEntries(coreCatalog.feats.filter((feat) => feat.metamagic).map((feat) => [feat.id, feat.metamagic]));
    expect(metamagic).toEqual({
      'empower-spell': 2, 'enlarge-spell': 1, 'extend-spell': 1, 'heighten-spell': 'heighten', 'maximize-spell': 3,
      'quicken-spell': 4, 'silent-spell': 1, 'still-spell': 1, 'widen-spell': 3,
      'bouncing-spell': 1, 'dazing-spell': 3, 'disruptive-spell': 1, 'ectoplasmic-spell': 1, 'elemental-spell': 1,
      'focused-spell': 1, 'intensified-spell': 1, 'lingering-spell': 1, 'persistent-spell': 2, 'reach-spell': 1,
      'selective-spell': 1, 'sickening-spell': 2, 'thundering-spell': 2, 'piercing-spell': 1,
      'studied-spell': 2, 'stylized-spell': 1, 'tenacious-spell': 1,
      'aquatic-spell': 1, 'verdant-spell': 2,
    });
    expect(coreCatalog.feats.find(({ id }) => id === 'merciful-spell')?.metamagic).toBe(0);
    expect(coreCatalog.feats.find(({ id }) => id === 'fleeting-spell')?.metamagic).toBe(0);
  });
  describe('table content', () => {
    const conditions = loadCatalog(files()).conditions;
    it('loads 16 conditions and 17 buffs', () => {
      expect(conditions).toHaveLength(33);
      expect(conditions.filter(({ category }) => category === 'condition').map(({ id }) => id)).toEqual([
        'fatigued', 'exhausted', 'shaken', 'frightened', 'sickened', 'dazzled', 'blinded', 'deafened', 'entangled', 'crushing-despair',
        'flat-footed', 'bleed', 'prone', 'grappled', 'pinned', 'stunned']);
      expect(conditions.filter(({ category }) => category === 'buff')).toHaveLength(17);
    });
    it('loads the nine combat entries with their flags, links and durations', () => {
      const byId = (id: string) => conditions.find((entry) => entry.id === id)!;
      for (const id of ['flat-footed', 'bleed', 'prone', 'grappled', 'pinned', 'stunned', 'haste', 'shield-of-faith', 'inspire-courage']) {
        expect(byId(id)).toBeDefined();
      }
      expect(byId('bleed').perTurn).toBe('damage');
      expect(byId('haste')).toMatchObject({ spell: 'haste', duration: { perLevel: 1 } });
      expect(byId('bless')).toMatchObject({ spell: 'bless', duration: { perLevel: 10 } });
      expect(byId('resistance')).toMatchObject({ spell: 'resistance', duration: { rounds: 10 } });
      expect(byId('exhausted').effects).toContainEqual({ kind: 'combat-flag', flag: 'half-speed' });
      expect(byId('fatigued').effects).toContainEqual({ kind: 'combat-flag', flag: 'no-run' });
      expect(byId('stunned').effects).toContainEqual({ kind: 'combat-flag', flag: 'denied-dex' });
    });
    it('makes pinned and grappled replace each other', () => {
      expect(conditions.find(({ id }) => id === 'pinned')?.replaces).toEqual(['grappled']);
      expect(conditions.find(({ id }) => id === 'grappled')?.replaces).toEqual(['pinned']);
    });
    it('links every condition spell to a spell in the catalog', () => {
      const spellIds = new Set(coreCatalog.spells.map(({ id }) => id));
      const linked = coreCatalog.conditions.filter(({ spell }) => spell);
      expect(linked.length).toBeGreaterThanOrEqual(15);
      for (const { spell } of linked) expect(spellIds.has(spell!)).toBe(true);
    });
    it('rejects an unknown condition spell and a duration with two fields', () => {
      const unknown = files();
      unknown['conditions.yaml'] = unknown['conditions.yaml']!.replace('spell: haste', 'spell: nope');
      expect(() => loadCatalog(unknown)).toThrow(/conditions.yaml.*spell.*nope/);
      const both = files();
      both['conditions.yaml'] = both['conditions.yaml']!.replace('spell: haste\n    duration: { perLevel: 1 }', 'spell: haste\n    duration: { perLevel: 1, rounds: 3 }');
      expect(() => loadCatalog(both)).toThrow(/conditions.yaml/);
    });
    it('describes rage as a round-spending state and sneak attack with a combat note', () => {
      const rage = coreCatalog.features.find(({ id }) => id === 'barbarian-rage')!;
      expect(rage.state).toEqual({ id: 'rage', name: 'Raging', blockedBy: ['fatigued', 'exhausted'], after: { effect: 'fatigued', roundsPerRound: 2 } });
      expect(coreCatalog.features.find(({ id }) => id === 'rogue-sneak-attack')?.combatNote).toBe('when flanking or the target loses Dex');
    });
    it('rejects an unknown blockedBy or after.effect id with its path', () => {
      const blocked = files();
      blocked['features-classes.yaml'] = blocked['features-classes.yaml']!.replace('blockedBy: [fatigued, exhausted]', 'blockedBy: [nope]');
      expect(() => loadCatalog(blocked)).toThrow(/features-classes.yaml.*blockedBy.*nope/);
      const after = files();
      after['features-classes.yaml'] = after['features-classes.yaml']!.replace('after: { effect: fatigued', 'after: { effect: nope');
      expect(() => loadCatalog(after)).toThrow(/features-classes.yaml.*after.*nope/);
    });
    it('makes the Dodge feat a dodge bonus', () => {
      expect(coreCatalog.feats.find(({ id }) => id === 'dodge')?.effects).toEqual([{ kind: 'stat-modifier', stat: 'ac', value: 1, bonusType: 'dodge' }]);
    });
    it('lets channel feats spend channel energy and gives powers an action line', () => {
      for (const id of ['channel-smite', 'turn-undead', 'command-undead', 'alignment-channel', 'elemental-channel']) {
        const feat = coreCatalog.feats.find((entry) => entry.id === id)!;
        expect(feat.spends).toBe('cleric-channel-energy');
        expect(feat.combat?.action).toBeTruthy();
      }
      expect(coreCatalog.features.find(({ id }) => id === 'cleric-channel-energy')?.combat).toMatchObject({ action: 'Standard', reach: '30-ft burst' });
      expect(coreCatalog.features.find(({ id }) => id === 'domain-fire-fire-bolt')?.combat).toMatchObject({ attack: 'ranged-touch' });
    });
    it('rejects an unknown spends id with its path', () => {
      const input = files();
      input['feats.yaml'] = input['feats.yaml']!.replace('spends: cleric-channel-energy', 'spends: nope');
      expect(() => loadCatalog(input)).toThrow(/feats.yaml.*spends.*nope/);
    });
    it('resolves replaces references', () => {
      const ids = new Set(conditions.map(({ id }) => id));
      expect(conditions.find(({ id }) => id === 'fatigued')?.replaces).toEqual(['exhausted']);
      for (const { replaces } of conditions) for (const id of replaces ?? []) expect(ids.has(id)).toBe(true);
    });
    it('rejects an unknown replaces id with its path', () => {
      const input = files();
      input['conditions.yaml'] = input['conditions.yaml']!.replace('replaces: [exhausted]', 'replaces: [nope]');
      expect(() => loadCatalog(input)).toThrow(/conditions.yaml.*replaces.*nope/);
    });
    it('rejects an effect that references an unknown skill', () => {
      const input = files();
      input['conditions.yaml'] = input['conditions.yaml']!.replace('skill: perception', 'skill: nope');
      expect(() => loadCatalog(input)).toThrow(/conditions.yaml.*skill.*nope/);
    });
    it('flags exactly 155 spells for potions', () => {
      const spells = loadCatalog(files()).spells;
      expect(spells.filter(({ potion }) => potion)).toHaveLength(155);
      expect(spells.find(({ id }) => id === 'shield')?.potion).toBeUndefined();
      expect(spells.find(({ id }) => id === 'cure-light-wounds')?.potion).toBe(true);
    });
    it('flags consumables and uses', () => {
      const items = new Map(loadCatalog(files()).items.map((item) => [item.id, item]));
      expect(items.get('torch')?.consumable).toBe(true);
      expect(items.get('everburning-torch')?.consumable).toBeUndefined();
      expect(items.get('healers-kit')?.uses).toEqual({ count: 10 });
      expect(items.get('disguise-kit')?.uses).toEqual({ count: 10 });
      expect(items.get('wand')).toMatchObject({ type: 'spell-item', form: 'wand', uses: { count: 50 } });
      expect(items.get('potion')).toMatchObject({ form: 'potion', consumable: true });
    });
  });
});

describe('inquisitor catalog extensions', () => {
  it.each([
    ['missing-spell', 'cleric', /unknown reference missing-spell/],
    ['magic-missile', 'wizard', /magic-missile already lists wizard/],
  ])('rejects invalid spell-level entries for %s and %s', (spell, classId, error) => {
    expect(() => loadCatalog({
      ...files(), 'spell-levels.yaml': `kind: spell-levels\nentries: [{ spell: ${spell}, levels: { ${classId}: 1 } }]`,
    })).toThrow(error);
  });

  it('rejects a featuresOf reference to a missing option', () => {
    const input = files();
    input['class-choice-options.yaml'] = input['class-choice-options.yaml'].replace(
      'grantId: barbarian-rage-power', 'grantId: barbarian-rage-power\n    featuresOf: missing-option',
    );
    expect(() => loadCatalog(input)).toThrow(/featuresOf.*unknown reference missing-option/);
  });

  it('rejects a duplicate state choice id', () => {
    const input = files();
    input['features-classes.yaml'] = input['features-classes.yaml'].replace(
      'state: { id: rage,', 'state: { id: rage, choices: [{ id: a-choice, name: First }, { id: a-choice, name: Second }], ',
    );
    expect(() => loadCatalog(input)).toThrow(/duplicate state ID a-choice/);
  });
});

describe('table-ready feat and power data', () => {
  it('names each weapon feat after its base feat and the weapon', () => {
    const bare = coreCatalog.feats.filter(({ parameter, name }) => parameter?.kind === 'weapon' && !name.includes('('));
    expect(bare.map(({ id }) => id)).toEqual([]);
    const name = (id: string) => coreCatalog.feats.find((feat) => feat.id === id)?.name;
    expect(name('weapon-focus-longsword')).toBe('Weapon Focus (Longsword)');
    expect(name('improved-critical-longsword')).toBe('Improved Critical (Longsword)');
    expect(name('martial-weapon-proficiency-longsword')).toBe('Martial Weapon Proficiency (Longsword)');
    expect(name('exotic-weapon-proficiency-firearms')).toBe('Exotic Weapon Proficiency (Firearms)');
  });
  it('gives each 30 ft ranged touch power an attack line', () => {
    const missing = coreCatalog.features.filter(({ summary, uses, combat }) =>
      uses && /ranged touch attack against a foe within 30 feet/.test(summary ?? '') && combat?.attack !== 'ranged-touch');
    expect(missing.map(({ id }) => id)).toEqual([]);
  });
});

describe('style catalog validation', () => {
  it('checks feat references inside prerequisite alternatives', () => {
    const input = files();
    input['feats.yaml'] += `
  - id: invalid-alternatives
    name: Invalid alternatives
    category: combat
    prerequisites:
      - { kind: any-of, rules: [{ kind: feat, id: missing-feat }, { kind: minimum-bab, value: 2 }] }
    effects: []
`;
    expect(() => loadCatalog(input)).toThrow(/feats.yaml.*prerequisites.0.rules.0.*unknown reference missing-feat/);
  });

  it('checks each id in a list of effect gates', () => {
    const input = files();
    input['feats.yaml'] += `
  - id: invalid-gates
    name: Invalid gates
    category: combat
    prerequisites: []
    effects:
      - { kind: stat-modifier, stat: ac, value: 1, when: [fighting-defensively, missing-gate] }
`;
    expect(() => loadCatalog(input)).toThrow(/feats.yaml.*when.*unknown state missing-gate/);
  });

  it('rejects stances that belong to a class feature', () => {
    const input = files();
    input['features-invalid.yaml'] = `kind: features
entries:
  - id: invalid-stance
    name: Invalid stance
    source: { kind: class, classId: fighter, level: 1 }
    summary: Invalid stance
    state: { id: invalid-stance, name: Invalid stance, stance: true }
    effects: []
`;
    expect(() => loadCatalog(input)).toThrow(/features-invalid.yaml.*stances belong to a feat and have no uses or choices/);
  });
});

describe('Ultimate Campaign catalog', () => {
  it('holds the traits, drawbacks and story feats', () => {
    const options = coreCatalog.choiceOptions.filter(({ id }) => id.startsWith('uca-trait-'));
    expect(options.filter(({ groupId }) => groupId === 'character-traits')).toHaveLength(138);
    // The planned count was 13, but the 174 options span 14 traits that ask the player to choose.
    expect(coreCatalog.choiceGrants.filter(({ id }) => /^uca-trait-.+-choice$/.test(id))).toHaveLength(14);
    expect(options.filter(({ groupId }) => groupId === 'character-trait-choices')).toHaveLength(174);
    expect(coreCatalog.choiceOptions.filter(({ groupId }) => groupId === 'drawbacks')).toHaveLength(17);
    expect(coreCatalog.feats.filter(({ story }) => story)).toHaveLength(26);
    expect(coreCatalog.features.filter(({ state }) => state?.story)).toHaveLength(26);
  });
  it('records which source reprints an Advanced Player\'s Guide trait', () => {
    expect(coreCatalog.reprintedIn['choice-options']['apg-trait-reactionary']).toEqual(['uca']);
    expect(coreCatalog.reprintedIn['choice-grants']['character-traits']).toEqual(['uca']);
    expect(coreCatalog.reprintedIn.features['trait-reactionary']).toEqual(['uca']);
    expect(loadCatalog(files()).reprintedIn).toEqual({});
  });
  const manifest = 'kind: manifest\ncategory: rulebook\nid: test-reprint\nname: Reprint test\nversion: 1.0.0\nruleset: pf1e\nlicense: OGL-1.0a\nsourceUrl: https://example.com\n';
  it('rejects a reprint of an unknown id', () => {
    const input = { ...files(), 'extra/manifest.yaml': manifest, 'extra/reprints.yaml': 'kind: reprints\nentries:\n  - { kind: features, ids: [nope] }\n' };
    expect(() => loadCatalog(input)).toThrow('extra/reprints.yaml: unknown features nope');
  });
  it('rejects a source that reprints its own entry', () => {
    const input = { ...files(), 'reprints.yaml': 'kind: reprints\nentries:\n  - { kind: features, ids: [dwarf-hatred] }\n' };
    expect(() => loadCatalog(input)).toThrow('reprints.yaml: dwarf-hatred already belongs to core');
  });
  it('lets a second source reprint a core entry', () => {
    const input = { ...files(), 'extra/manifest.yaml': manifest, 'extra/reprints.yaml': 'kind: reprints\nentries:\n  - { kind: features, ids: [dwarf-hatred] }\n' };
    expect(loadCatalog(input).reprintedIn.features['dwarf-hatred']).toEqual(['test-reprint']);
  });
  it('requires a goal state for every story feat', () => {
    const feat = 'kind: feats\nentries:\n  - { id: lonely-story, name: Lonely, category: general, story: { goal: Go, completion: Done }, prerequisites: [], effects: [] }\n';
    expect(() => loadCatalog({ ...files(), 'lonely.yaml': feat })).toThrow('lonely.yaml: story feat lonely-story needs a feature with state lonely-story-goal');
    const feature = 'kind: features\nentries:\n  - { id: lonely-story, name: Lonely, source: { kind: feat, featId: lonely-story }, summary: Alone, state: { id: lonely-story-goal, name: Goal completed, story: true }, effects: [] }\n';
    expect(loadCatalog({ ...files(), 'lonely.yaml': feat, 'lonely-features.yaml': feature }).feats.some(({ id }) => id === 'lonely-story')).toBe(true);
  });
});

describe('item reprint validation', () => {
  const manifest = 'kind: manifest\ncategory: rulebook\nid: ring-reprint\nname: Ring reprint\nversion: 1.0.0\nruleset: pf1e\nlicense: OGL-1.0a\nsourceUrl: https://example.com\n';
  it('accepts a foreign item reprint', () => {
    const catalog = loadCatalog({ ...files(), 'extra/manifest.yaml': manifest, 'extra/reprints.yaml': 'kind: reprints\nentries: [{ kind: items, ids: [ring-of-invisibility] }]\n' });
    expect(catalog.reprintedIn.items!['ring-of-invisibility']).toEqual(['ring-reprint']);
  });
  it('rejects unknown item IDs', () => {
    expect(() => loadCatalog({ ...files(), 'extra/manifest.yaml': manifest, 'extra/reprints.yaml': 'kind: reprints\nentries: [{ kind: items, ids: [missing-ring] }]\n' })).toThrow(/unknown items missing-ring/);
  });
  it('rejects a pack reprinting its own item', () => {
    expect(() => loadCatalog({ ...files(), 'reprints.yaml': 'kind: reprints\nentries: [{ kind: items, ids: [ring-of-invisibility] }]\n' })).toThrow(/already belongs to core/);
  });
});

describe('staff catalog validation', () => {
  const staff = (fields: string, duration = '{ kind: concentration, tailPerLevel: 1, casterLevel: 8 }') => ({
    ...files(), 'test-staff.yaml': `kind: items\nentries:\n  - id: test-staff\n    name: Test Staff\n    type: gear\n    section: adventuring\n    price: 100\n    weight: 5\n    ${fields}\n    activations:\n      - id: fireball\n        name: Fireball\n        action: { kind: standard }\n        spell: { id: fireball, level: 3, casterLevel: 8 }\n        rules: Test\n        outcomes: [{ id: cast, effects: [{ target: self, duration: ${duration}, clock: owner-round, expiry: [] }] }]\n`,
  });
  it('accepts a weapon form and per-level concentration on a spell power', () => {
    expect(loadCatalog(staff('weaponForms: [{ id: lance, name: Lance, weapon: lance, enhancement: 2, action: { kind: swift } }]')).items.find(({ id }) => id === 'test-staff')).toBeDefined();
  });
  it('rejects a weapon form pointing to a nonweapon', () => {
    expect(() => loadCatalog(staff('weaponForms: [{ id: lance, name: Lance, weapon: staff-of-transmutation, enhancement: 2, action: { kind: swift } }]'))).toThrow(/unknown reference staff-of-transmutation/);
  });
  it('rejects per-level concentration without a caster level', () => {
    expect(() => loadCatalog(staff('', '{ kind: concentration, tailPerLevel: 1 }'))).toThrow(/casterLevel/);
  });
  it('rejects a charges-left timer without a charge pool', () => {
    expect(() => loadCatalog(staff('', '{ kind: charges-left, resource: charges }'))).toThrow(/unknown charge pool charges/);
  });
  it('rejects a power that references an unknown spell', () => {
    const input = staff('');
    input['test-staff.yaml'] = input['test-staff.yaml'].replace('id: fireball, level:', 'id: missing-spell, level:');
    expect(() => loadCatalog(input)).toThrow(/unknown reference missing-spell/);
  });
});

describe('fixed rod catalog validation', () => {
  it('accepts a fixed bane choice and rejects values outside the creature list', () => {
    const input = ui();
    const path = 'ue/items-rods.yaml';
    expect(loadCatalog(input).items.find(({ id }) => id === 'scepter-of-heaven')).toMatchObject({ fixed: { choices: { bane: 'outsider' } } });
    input[path] = input[path]!.replace('bane: outsider', 'bane: unknown-creature');
    expect(() => loadCatalog(input)).toThrow(/fixed\.choices\.bane.*invalid/);
  });
  it('rejects unknown fixed materials, wielder classes and races, misfit abilities and duplicate modes', () => {
    const weapons = 'core/items-specific-weapons.yaml';
    const armor = 'ue/items-specific-armor.yaml';
    const broken = (path: string, from: string, to: string) => {
      const input = ui();
      expect(input[path]).toContain(from);
      input[path] = input[path]!.replace(from, to);
      return () => loadCatalog(input);
    };
    expect(broken(weapons, 'material: cold-iron', 'material: missing-metal')).toThrow(/fixed\.material.*unknown reference missing-metal/);
    expect(broken(weapons, 'class: paladin', 'class: missing-class')).toThrow(/wielder\.0\.class.*unknown reference missing-class/);
    expect(broken(weapons, 'race: dwarf', 'race: missing-race')).toThrow(/wielder\.0\.race.*unknown reference missing-race/);
    expect(broken(weapons, '{ class: paladin,', '{ class: paladin, race: dwarf,')).toThrow(/exactly one of class, race or alignment/);
    expect(broken(weapons, 'abilities: [ flaming-burst ]', 'abilities: [ moderate-fortification ]')).toThrow(/moderate-fortification does not apply to melee/);
    expect(broken(armor, '- id: chain\n        name: Chainmail', '- id: plate\n        name: Chainmail')).toThrow(/duplicate mode plate/);
  });
  it('rejects duplicate forms or unknown form abilities', () => {
    const input = ui();
    const path = 'core/items-rods.yaml';
    const original = input[path]!;
    input[path] = original.replace('- id: battleaxe', '- id: longsword');
    expect(() => loadCatalog(input)).toThrow(/duplicate weapon form longsword/);
    input[path] = original.replace('- flaming', '- missing-ability');
    expect(() => loadCatalog(input)).toThrow(/unknown reference missing-ability/);
  });
});

describe('race catalog validation', () => {
  const race = (extra = '', effects = '[]') => ({
    ...files(), 'test-race.yaml': `kind: races\nentries:\n  - id: test-race\n    name: Test Race\n    size: medium\n    speed: 30\n    type: humanoid\n    subtypes: [human]\n    effects: []\n    features: []\n    languages: [common]\n    bonusLanguages: []\n${extra}`,
    'test-race-features.yaml': `kind: features\nentries:\n  - id: test-race-trait\n    name: Trait\n    source: { kind: race, raceId: test-race }\n    summary: Test.\n    effects: ${effects}\n`,
  });
  it('accepts a race with a type, a natural attack and affinity effects', () => {
    const catalog = loadCatalog(race('', '[{ kind: natural-attack, id: bite, name: Bite, damage: { small: "1d2", medium: "1d3" }, damageType: "B/P/S" }, { kind: casting-score, classId: sorcerer, value: 2, requires: [sorcerer-element-fire] }, { kind: domain-caster-level, options: [cleric-domain-fire], value: 1 }]'));
    expect(catalog.races.find(({ id }) => id === 'test-race')).toMatchObject({ type: 'humanoid', subtypes: ['human'] });
  });
  it('rejects a race without a creature type', () => {
    const input = race();
    input['test-race.yaml'] = input['test-race.yaml'].replace('    type: humanoid\n', '');
    expect(() => loadCatalog(input)).toThrow(/type/);
  });
  it('rejects an unknown creature type', () => {
    const input = race();
    input['test-race.yaml'] = input['test-race.yaml'].replace('type: humanoid', 'type: elemental');
    expect(() => loadCatalog(input)).toThrow(/type/);
  });
  it('rejects unknown casting-score and domain references', () => {
    expect(() => loadCatalog(race('', '[{ kind: casting-score, classId: sorcerer, value: 2, requires: [missing-option] }]'))).toThrow(/unknown reference missing-option/);
    expect(() => loadCatalog(race('', '[{ kind: domain-caster-level, options: [missing-domain], value: 1 }]'))).toThrow(/unknown reference missing-domain/);
  });
  it('rejects a natural attack with malformed dice', () => {
    expect(() => loadCatalog(race('', '[{ kind: natural-attack, id: bite, name: Bite, damage: { small: "d2", medium: "1d3" }, damageType: B }]'))).toThrow(/damage/);
  });
});

describe('archetype options', () => {
  const option = (patch: Record<string, unknown>, grantId = 'fighter-archetype', groupId = 'class-features') =>
    JSON.stringify({
      kind: 'choice-options',
      entries: [{
        id: 'test-archetype', name: 'Test archetype', groupId, grantId, effects: [], prerequisites: [],
        archetype: { classId: 'fighter', replaces: [{ featureId: 'bravery' }], ...patch },
      }],
    });

  it.each([
    [{ classId: 'missing' }, 'archetype.classId: unknown reference missing'],
    [{ classId: 'fighter' }, 'grantId: archetype options use fighter-archetype', 'wrong-grant'],
    [{ classId: 'fighter' }, 'grantId: archetype options use fighter-archetype', 'fighter-archetype', 'wrong-group'],
    [{ classId: 'monk' }, 'archetype: monk rows must align features and featureIds', 'monk-archetype'],
    [{ replaces: [{ featureId: 'missing' }] }, 'archetype.replaces.0.featureId: unknown reference missing'],
    [{ alters: [{ featureId: 'missing' }] }, 'archetype.alters.0.featureId: unknown reference missing'],
    [{ replaces: [{ featureId: 'bravery', levels: [1] }] }, 'archetype.replaces.0.levels: fighter has no bravery at level 1'],
    [{ alters: [{ featureId: 'bravery', levels: [1] }] }, 'archetype.alters.0.levels: fighter has no bravery at level 1'],
    [{ adds: [{ level: 1, features: ['Missing'], featureIds: ['missing'] }] }, 'archetype.adds.0.featureIds: unknown reference missing'],
    [{ adds: [{ level: 1, features: ['Bravery'], featureIds: ['bravery'] }] }, 'archetype.adds.0.featureIds: unknown reference bravery'],
    [{ adds: [{ level: 1, features: ['Bravery'], featureIds: ['fighter-bravery'] }] }, 'archetype.adds.0.featureIds: unknown reference fighter-bravery'],
    [{ removesGrants: [{ id: 'missing' }] }, 'archetype.removesGrants.0.id: unknown reference missing'],
    [{ removesGrants: [{ id: 'fighter-weapon-training', levels: [1] }] }, 'archetype.removesGrants.0.levels: fighter-weapon-training has no level 1'],
    [{ bonusFeats: [{ grantId: 'missing', teamwork: true }] }, 'archetype.bonusFeats.0.grantId: unknown reference missing'],
    [{ classSkills: { add: ['missing'] } }, 'archetype.classSkills.add.0: unknown reference missing'],
    [{ classSkills: { remove: ['missing'] } }, 'archetype.classSkills.remove.0: unknown reference missing'],
  ] as const)('rejects %j with %s', (patch, message, grantId?, groupId?) => {
    expect(() => loadCatalog({ ...files(), 'archetypes.yaml': option(patch, grantId, groupId) }))
      .toThrow(`archetypes.yaml: entries.0.${message}`);
  });

  it('generates the optional grant under the class source', () => {
    const catalog = loadCatalog({
      ...yamlFiles(root, 'core/'),
      'apg/manifest.yaml': readFileSync(new URL('manifest.yaml', apgRoot), 'utf8'),
      'apg/test-archetypes.yaml': option({}),
    });
    const grant = catalog.choiceGrants.find(({ id }) => id === 'fighter-archetype');
    expect(grant).toMatchObject({
      name: 'Archetype', owner: { kind: 'class', id: 'fighter' }, required: false,
      trigger: { kind: 'class-level', classId: 'fighter', levels: [1] },
    });
    expect(catalog.sourceIdByKind['choice-grants']['fighter-archetype']).toBe('core');
  });

  it('rejects a data grant with the same id as the generated one', () => {
    expect(() => loadCatalog({
      ...files(), 'archetypes.yaml': option({}),
      'duplicate-archetype.yaml': JSON.stringify({
        kind: 'choice-grants',
        entries: [{
          id: 'fighter-archetype', name: 'Duplicate', groupId: 'class-features', required: false,
          allowance: { kind: 'fixed', count: 1 }, pool: { kind: 'options' },
        }],
      }),
    })).toThrow(/duplicate slot ID fighter-archetype/);
  });
});
