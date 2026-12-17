import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import { parseSpellTexts } from '../src/catalog/spell-texts';
import { yamlFiles, root, files, apgRoot, ueRoot, ucRoot, umRoot, dungeoneersRoot, isCore, extension } from './catalog-files';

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
    // The Shaman's Witch Hex and familiar options belong to the Advanced Class Guide, which this subset leaves out.
    const apgFiles = () => {
      const input: Record<string, string> = {
        ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ucRoot, 'uc/'), ...yamlFiles(ueRoot, 'ue/'), ...yamlFiles(umRoot, 'um/'),
        ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
      };
      delete input['apg/class-choice-options-shaman.yaml'];
      delete input['um/class-choice-options-shaman.yaml'];
      return input;
    };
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
});
