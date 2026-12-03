import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { yamlFiles, root, files, apgRoot, ui } from './catalog-files';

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
