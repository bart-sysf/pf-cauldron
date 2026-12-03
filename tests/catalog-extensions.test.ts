import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import { files, coreOnly } from './catalog-files';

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
    expect(coreOnly().reprintedIn).toEqual({});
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
