import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
const root = new URL('../src/data/pf1e/core/', import.meta.url);
const yamlFiles = (directory: URL, prefix = '') => Object.fromEntries(
  readdirSync(directory).filter((path) => path.endsWith('.yaml'))
    .map((path) => [prefix + path, readFileSync(new URL(path, directory), 'utf8')]),
);
const files = () => yamlFiles(root);
const extension = () => yamlFiles(new URL('./fixtures/catalog/extension/', import.meta.url), 'extension/');

describe('catalog', () => {
  it('loads the Core starter with enough skills for every supported budget', () => {
    const catalog = loadCatalog(files());
    expect(catalog.races.map(x => x.id)).toEqual(['human', 'dwarf']);
    expect(catalog.classes.map(x => x.id)).toEqual(['fighter', 'rogue']);
    expect(catalog.skills).toHaveLength(16);
    expect(catalog.feats).toHaveLength(4);
    expect(catalog.deities.map(({ name }) => name)).toEqual([
      'Abadar', 'Asmodeus', 'Calistria', 'Cayden Cailean', 'Desna', 'Erastil', 'Gorum', 'Gozreh',
      'Iomedae', 'Irori', 'Lamashtu', 'Nethys', 'Norgorber', 'Pharasma', 'Rovagug', 'Sarenrae',
      'Shelyn', 'Torag', 'Urgathoa', 'Zon-Kuthon',
    ]);
    expect(coreCatalog).toEqual(catalog);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });
  it('rejects duplicate IDs with file and field', () => {
    expect(() => loadCatalog({...files(), 'z-duplicate.yaml': 'kind: languages\nentries:\n  - id: common\n    name: Duplicate\n'})).toThrow(/z-duplicate.yaml.*entries.0.id.*duplicate.*languages.yaml/i);
  });
  it('rejects unknown references with file and field', () => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('climb', 'unknown-skill');
    expect(() => loadCatalog(input)).toThrow(/classes.yaml.*classSkills.*unknown-skill/);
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
    expect(() => loadCatalog(input)).toThrow(/feats.yaml.*prerequisites.0.kind/);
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
  });
});
