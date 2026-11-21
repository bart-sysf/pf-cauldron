import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
const root = new URL('../src/data/pf1e/core/', import.meta.url);
const files = () => Object.fromEntries(readdirSync(root).filter(p => p.endsWith('.yaml')).map(p => [p, readFileSync(new URL(p, root), 'utf8')]));

describe('catalog', () => {
  it('loads the Core starter with enough skills for every supported budget', () => {
    const catalog = loadCatalog(files());
    expect(catalog.races.map(x => x.id)).toEqual(['human', 'dwarf']);
    expect(catalog.classes.map(x => x.id)).toEqual(['fighter', 'rogue']);
    expect(catalog.skills).toHaveLength(16);
    expect(catalog.feats).toHaveLength(4);
    expect(coreCatalog).toEqual(catalog);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });
  it('rejects duplicate IDs with file and field', () => {
    expect(() => loadCatalog({...files(), 'z-duplicate.yaml': 'kind: languages\nentries:\n  - id: common\n    name: Duplicate\n'})).toThrow(/z-duplicate.yaml.*entries.0.id.*duplicate/i);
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
    const catalog = loadCatalog({...files(), 'extension.yaml': readFileSync(new URL('./fixtures/catalog/extension.yaml', import.meta.url), 'utf8')});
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
    expect(() => loadCatalog(input)).toThrow(/races.yaml.*effects.1.id.*duplicate slot/);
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
