import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { coreCatalog } from '../src/catalog/core';
import { loadCatalog } from '../src/catalog/load';
import { files, extension } from './catalog-files';

describe('catalog', () => {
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

  it.each([
    ['{ kind: armor-adjustment }', /needs maxDex, checkPenalty, ignorePenalty or normalSpeed/],
    ['{ kind: armor-adjustment, checkPenalty: -1 }', /effects\.0/],
    ['{ kind: armor-adjustment, maxDex: 1, skill: stealth }', /skill and ability apply to checkPenalty and ignorePenalty only/],
    ['{ kind: armor-adjustment, ignorePenalty: armor, skill: missing-skill }', /skill\.0: unknown reference missing-skill/],
    ['{ kind: spell-modifier, stat: concentration, value: 1, schools: [evocation] }', /apply to dc and caster-level only/],
    ['{ kind: spell-modifier, stat: dc, value: 1, schools: [evocation], vs: "for traps" }', /takes no schools, subschools, descriptors/],
    ['{ kind: spell-modifier, stat: dc, value: 1, defensive: true }', /defensive applies to concentration only/],
    ['{ kind: spell-modifier, stat: dc, value: 1, classId: missing-class }', /classId\.0: unknown reference missing-class/],
    ['{ kind: spell-modifier, stat: dc, value: 1, schools: [missing-school] }', /schools\.0: unknown reference missing-school/],
    ['{ kind: spell-modifier, stat: dc, value: 1, subschools: [missing] }', /subschools/],
    ['{ kind: spell-modifier, stat: dc, value: 1, descriptors: [missing-tag] }', /descriptors\.0: unknown reference missing-tag/],
    ['{ kind: skill-modifier, skill: knowledge, value: 2, atTenRanks: 4 }', /atTenRanks needs a single skill/],
    ['{ kind: stat-modifier, stat: ac, value: 2, maneuvers: [trip] }', /maneuvers apply to cmb and cmd only/],
    ['{ kind: stat-modifier, stat: cmb, value: 2, maneuvers: [kick] }', /maneuvers/],
    ['{ kind: stat-modifier, stat: cmb, value: 2, maneuvers: [trip, trip] }', /maneuvers must be unique/],
    ['{ kind: stat-modifier, stat: cmb, value: 2, maneuvers: [trip], weaponGroup: axes }', /maneuvers take no weapon or weaponGroup/],
    ['{ kind: maneuver-safe, maneuvers: [] }', /maneuvers/],
  ])('rejects the effect %s', (effect, error) => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: { kind: race, raceId: gnome }
    summary: A test power.
    effects: [${effect}]
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml })).toThrow(error);
  });

  it('rejects a feature modifier for an unknown class feature', () => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: { kind: race, raceId: gnome }
    summary: A test power.
    effects:
      - { kind: feature-modifier, classFeatures: [missing-feature], value: Extra damage, amount: 1 }
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': yaml })).toThrow(/classFeatures\.0: unknown reference missing-feature/);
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
    expect(() => loadCatalog({...files(), 'z-duplicate.yaml': 'kind: languages\nentries:\n  - id: common\n    name: Duplicate\n    spokenBy: Nobody\n    summary: A copy.\n'})).toThrow(/z-duplicate.yaml.*entries.0.id.*duplicate.*languages.yaml/i);
  });
  it('rejects a without-class-feature prerequisite for an unknown option', () => {
    const input = files();
    input['class-choice-grants.yaml'] = input['class-choice-grants.yaml']!.replace('ids: [ranger-bond-animal, cleric-domain-animal]', 'ids: [unknown-bond]');
    expect(() => loadCatalog(input)).toThrow(/class-choice-grants.yaml.*prerequisites.1.ids.*unknown-bond/);
  });
  it('reserves ids that start with hb- for homebrew', () => {
    expect(() => loadCatalog({ ...files(), 'z-reserved.yaml': 'kind: languages\nentries:\n  - id: hb-reserved\n    name: Reserved\n    spokenBy: Nobody\n    summary: A reserved id.\n' }))
      .toThrow(/z-reserved.yaml.*IDs starting with hb- are reserved for homebrew/);
  });
  it('rejects a language without a summary or spoken-by text', () => {
    const entry = (extra: string) => ({ ...files(), 'z-language.yaml': `kind: languages\nentries:\n  - id: z-tongue\n    name: Z tongue\n${extra}` });
    expect(() => loadCatalog(entry('    spokenBy: Nobody\n'))).toThrow(/z-language.yaml.*summary/);
    expect(() => loadCatalog(entry('    summary: Silence.\n'))).toThrow(/z-language.yaml.*spokenBy/);
    expect(() => loadCatalog(entry('    spokenBy: Nobody\n    summary: " "\n'))).toThrow(/z-language.yaml.*summary/);
  });
  it('requires a language pool to use an Intelligence or skill-ranks allowance naming a known skill', () => {
    const input = files();
    input['choice-grants.yaml'] = input['choice-grants.yaml']!.replace('allowance: { kind: skill-ranks, skill: linguistics }', 'allowance: { kind: skill-ranks, skill: unknown-skill }');
    expect(() => loadCatalog(input)).toThrow(/choice-grants.yaml.*allowance.skill.*unknown-skill/);
    const fixed = files();
    fixed['choice-grants.yaml'] = fixed['choice-grants.yaml']!.replace('allowance: { kind: skill-ranks, skill: linguistics }', 'allowance: { kind: fixed, count: 1 }');
    expect(() => loadCatalog(fixed)).toThrow(/language pools require an Intelligence or skill-ranks allowance; other pools require a fixed count/);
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
  it.each([
    ['requirements: [{ kind: sneak-attack-dice, value: 2 }]', /requirements and advancesSpellcasting need prestige: true/],
    ['advancesSpellcasting: true', /requirements and advancesSpellcasting need prestige: true/],
  ])('rejects prestige-only class fields that are misused %s', (fields, error) => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('  - id: fighter', `  - id: fighter
    ${fields}`);
    expect(() => loadCatalog(input)).toThrow(error);
  });
  it('rejects an unknown skill in prestige class requirements', () => {
    const input = files();
    input['classes.yaml'] = input['classes.yaml']!.replace('{ kind: skill-ranks, id: disable-device, value: 4 }', '{ kind: skill-ranks, id: unknown-skill, value: 4 }');
    expect(() => loadCatalog(input)).toThrow(/classes.yaml.*requirements\.0.*unknown reference unknown-skill/);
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

  describe('rule choices', () => {
    const rule = (lines: string) => `kind: rule-choices
entries:
  - id: test-choice
    name: Test
    source: { kind: feat, id: master-craftsman }
    pool: { kind: energy }
    effects: []
${lines}`;
    const load = (yaml: string) => loadCatalog({ ...files(), 'test-rule-choices.yaml': yaml });
    it('loads a valid rule choice and records its source', () => {
      const catalog = load(rule(''));
      expect(catalog.ruleChoices.map(({ id }) => id)).toContain('test-choice');
    });
    it.each([
      ['an unknown feat', rule('').replace('id: master-craftsman', 'id: missing-feat'), /source\.id\.0: unknown reference missing-feat/],
      ['an unknown feature', rule('').replace('kind: feat, id: master-craftsman', 'kind: feature, id: missing-feature'), /source\.id\.0: unknown reference missing-feature/],
      ['an unknown favored option', rule('').replace('kind: feat, id: master-craftsman', 'kind: favored, id: missing-option'), /source\.id\.0: unknown reference missing-option/],
      ['an unknown grant', rule('').replace('{ kind: energy }', '{ kind: grant, grant: missing-grant }'), /pool\.grant\.0: unknown reference missing-grant/],
      ['an unknown class', rule('').replace('{ kind: energy }', '{ kind: power, classId: missing-class }'), /pool\.classId\.0: unknown reference missing-class/],
      ['an unknown weapon', rule('').replace('{ kind: energy }', '{ kind: weapon, ids: [missing-weapon] }'), /pool\.ids\.0: unknown reference missing-weapon/],
      ['an unknown skill', rule('').replace('{ kind: energy }', '{ kind: skill, ids: [missing-skill] }'), /pool\.ids\.0: unknown reference missing-skill/],
      ['a skill pool without a rule for its skills', rule('').replace('{ kind: energy }', '{ kind: skill }'), /a skill pool needs groups, ability or ids/],
      ['an unknown pickedFor', rule('    pickedFor: missing-choice'), /pickedFor\.0: unknown reference missing-choice/],
      ['the id chosen', rule('').replace('id: test-choice', 'id: chosen'), /the id chosen is reserved/],
      ['slotPer on a feat', rule('    slotPer: 10'), /slotPer applies to favored sources only/],
      ['limit on another pool', rule('    limit: hit-dice'), /limit applies to a casting-class pool only/],
      ['a template that does not parse once filled', rule('').replace('effects: []', 'effects: [{ kind: stat-modifier, stat: attack, value: 1, maneuvers: [chosen] }]'), /effects\.0: Invalid option/],
      ['a template with an unknown kind', rule('').replace('effects: []', 'effects: [{ kind: not-an-effect }]'), /effects\.0/],
    ])('rejects %s', (_name, yaml, error) => {
      expect(() => load(yaml)).toThrow(error);
    });
  });
});

describe('power lines', () => {
  it('gives every power with uses a combat line', () => {
    const ownPanel = new Set(['investigator-inspiration', 'ninja-ki-pool']);
    const missing = coreCatalog.features
      .filter(({ id, uses, state, combat }) => uses && (!state || state.story) && !ownPanel.has(id) && !combat)
      .map(({ id }) => id);
    expect(missing, `powers without a combat line: ${missing.join(', ')}`).toEqual([]);
  });
  it('uses a known action word', () => {
    const words = new Set(['Standard', 'Move', 'Swift', 'Immediate', 'Free', 'Full-round', '1 minute', '10 minutes', '1 hour', '{text}']);
    const odd = [...coreCatalog.features, ...coreCatalog.feats]
      .filter(({ combat }) => combat && !words.has(combat.action))
      .map(({ id, combat }) => `${id}: ${combat!.action}`);
    expect(odd, `unknown actions: ${odd.join('; ')}`).toEqual([]);
  });
});

describe('item bonuses (R11)', () => {
  const item = (extra: string) => `kind: items
entries:
  - { id: test-item, name: Test, type: gear, section: substance, price: 1, weight: 0, ${extra} }
`;
  it.each([
    ['inherent without consumable', 'inherent: { ability: int, value: 2 }', /inherent needs consumable/],
    ['inherent value above 5', 'consumable: true, inherent: { ability: int, value: 6 }', /inherent/],
    ['an unknown ability in an ability check', 'wornOnly: true, effects: [{ kind: ability-check, ability: luck, value: 2 }]', /ability/],
    ['a pick whose filled effect is invalid', 'pick: { kind: skill, effects: [{ kind: stat-modifier, stat: chosen, value: 2 }] }', /pick/],
  ])('rejects %s', (_name, fields, error) => {
    expect(() => loadCatalog({ ...files(), 'test-item.yaml': item(fields) })).toThrow(error);
  });
  it('rejects until-dismissed mixed with another duration in one outcome', () => {
    const yaml = item(`activations: [{ id: p, name: P, action: { kind: standard }, rules: x, outcomes: [{ id: o, effects: [
      { target: self, label: A, duration: { kind: until-dismissed }, clock: owner-round, expiry: [dismiss], sheet: [{ kind: stat-modifier, stat: ac, value: 1 }] },
      { target: self, label: B, duration: { kind: rounds, rounds: 3 }, clock: owner-round, expiry: [deactivate], sheet: [{ kind: stat-modifier, stat: ac, value: 1 }] }] }] }]`);
    expect(() => loadCatalog({ ...files(), 'test-item.yaml': yaml })).toThrow(/until-dismissed/);
  });
  it('accepts a valid pick, inherent bonus and ability check', () => {
    const yaml = `kind: items
entries:
  - { id: test-pick, name: Pick, type: gear, section: tool, price: 1, weight: 0, pick: { kind: skill, effects: [{ kind: skill-modifier, skill: chosen, value: 2, bonusType: circumstance }] } }
  - { id: test-tome, name: Tome, type: gear, section: substance, price: 1, weight: 0, consumable: true, inherent: { ability: wis, value: 1 } }
  - { id: test-check, name: Check, type: gear, section: tool, price: 1, weight: 0, wornOnly: true, effects: [{ kind: ability-check, ability: cha, value: 2 }] }
`;
    expect(() => loadCatalog({ ...files(), 'test-item.yaml': yaml })).not.toThrow();
  });
  // Every id of rows.md sections A–F, by the field the row adds.
  const changed: Record<string, string[]> = {
    effects: ['robe-of-the-archmagi', 'mask-of-a-thousand-tomes', 'mitre-of-the-hierophant', 'bracers-of-the-glib-entertainer', 'bolstering', 'butterfly-knife', 'war-razor', 'alkenstar-fortress-plate', 'reinforced-tunic', 'switchscythe', 'dwarven-boulder-helmet', 'icon-of-order', 'coat-pistol', 'iron-brush', 'kerambit', 'tube-arrow-shooter', 'spring-blade', 'gauntlet-magnet', 'standard-linguists-codex', 'expanded-linguists-codex', 'nautical-chart', 'silk-kimono', 'book-of-the-loremaster', 'arcane-family-workbook', 'portable-artificers-lab', 'halfling-jugglesticks', 'samsaran-life-wheel', 'softpaw-boots', 'star-charts', 'vampire-slayers-kit', 'training-whip', 'training-harness', 'locked-gauntlet', 'saddle-military', 'astrolabe', 'sextant', 'thurible', 'blackfire-clay', 'rusting-powder', 'quality-fortune-tellers-deck', 'masterwork-fortune-tellers-deck', 'parasol', 'esquire-attache-case', 'puzzle-heel-3', 'puzzle-heel-4', 'puzzle-heel-5', 'backpack-hydration', 'cushion-inserts', 'field-survival-guide', 'filter-scarf', 'goblin-fishing-lure', 'inside-pocket', 'nature-climbing-harness', 'snakebite-kit', 'tanners-kit', 'tent-cover', 'wading-boots', 'camouflage-lichen', 'half-orc-disguise-kit', 'ring-of-elemental-command-air', 'ring-of-elemental-command-earth', 'ring-of-elemental-command-fire', 'ring-of-elemental-command-water', 'breastplate-of-command', 'belt-of-dwarvenkind', 'amulet-of-courage', 'ring-of-tactical-precision', 'spiritualist-rings', 'cassock-of-the-clergy', 'resplendent-robe-of-the-thespian', 'vest-of-the-vengeful-tracker', 'lenses-of-figment-piercing', 'spectacles-of-understanding', 'burglar-boots-major', 'form-fixing-gauntlets', 'headband-of-ki-focus', 'headband-of-seduction', 'veiled-eye', 'crown-of-heaven', 'helm-of-the-mammoth-lord', 'howling-helm', 'mask-of-stony-demeanor', 'feychild-necklace', 'mummers-ruff', 'shawl-of-the-crone', 'tentacle-cloak', 'bracers-of-steadiness', 'rings-of-bondage', 'coat-of-pockets', 'monocle-of-flawlessness', 'cautionary-creance', 'concealing-pocket', 'dragonbone-divination-sticks', 'hexing-doll', 'horsemasters-saddle', 'orb-of-pure-law', 'ink-of-mimicry', 'magnificent-map', 'planar-parchment', 'inquisitors-bastion-vambraces', 'swim-fins'],
    heldEffects: ['agile-alpenstock', 'cape-of-bravado', 'flambard', 'rope-gauntlet', 'boarding-axe', 'dueling-dagger', 'waveblade', 'dwarven-double-waraxe', 'rod-of-balance', 'rod-of-escape', 'musical-staff', 'staff-of-accompaniment', 'cestus', 'boar-spear', 'bardiche', 'bec-de-corbin', 'lucerne-hammer', 'bill', 'dan-bong', 'pata', 'sica', 'shotel', 'swordbreaker-dagger', 'tekko-kagi', 'flying-blade'],
    onUse: ['elixir-of-hiding', 'elixir-of-swimming', 'elixir-of-tumbling', 'elixir-of-vision', 'salve-of-slipperiness', 'candle-of-invocation', 'candle-of-clean-air', 'alchemical-grease', 'chill-cream', 'bottled-yeti-fur', 'nightdrops', 'accent-pill', 'candle-of-comity', 'alchemical-resin'],
    activations: ['ring-of-force-shield', 'ring-of-chameleon-power', 'boots-winged', 'broom-of-flying', 'carpet-of-flying-5-ft-by-5-ft', 'carpet-of-flying-5-ft-by-10-ft', 'carpet-of-flying-10-ft-by-10-ft', 'wings-of-flying', 'knights-pennon-parley', 'sanctified-shield', 'hanging-board', 'practice-straitjacket', 'hobgoblin-war-draught', 'blue-book', 'ring-of-strength-sapping', 'ring-of-foe-focus', 'belt-of-fallen-heroes', 'merform-belt', 'corset-of-the-vishkanya', 'challengers-gloves', 'laurel-of-command', 'eagle-cape', 'highwaymans-cape', 'stone-cloak-major', 'stone-cloak-minor', 'drinking-horn-of-bottomless-valor', 'naga-scale-bindi', 'bracers-of-sworn-vengeance', 'perfume-kit', 'glass-of-veils', 'mask-of-stolen-mien', 'vestments-of-false-faith', 'rootsense-boots'],
    pick: ['masterwork-tool', 'gauntlets-of-the-skilled-maneuver'],
    inherent: ['manual-of-gainful-exercise-1', 'manual-of-quickness-of-action-1', 'manual-of-bodily-health-1', 'tome-of-clear-thought-1', 'tome-of-understanding-1', 'tome-of-leadership-and-influence-1', 'manual-of-gainful-exercise-2', 'manual-of-quickness-of-action-2', 'manual-of-bodily-health-2', 'tome-of-clear-thought-2', 'tome-of-understanding-2', 'tome-of-leadership-and-influence-2', 'manual-of-gainful-exercise-3', 'manual-of-quickness-of-action-3', 'manual-of-bodily-health-3', 'tome-of-clear-thought-3', 'tome-of-understanding-3', 'tome-of-leadership-and-influence-3', 'manual-of-gainful-exercise-4', 'manual-of-quickness-of-action-4', 'manual-of-bodily-health-4', 'tome-of-clear-thought-4', 'tome-of-understanding-4', 'tome-of-leadership-and-influence-4', 'manual-of-gainful-exercise-5', 'manual-of-quickness-of-action-5', 'manual-of-bodily-health-5', 'tome-of-clear-thought-5', 'tome-of-understanding-5', 'tome-of-leadership-and-influence-5'],
  };
  it.each(Object.entries(changed).flatMap(([field, list]) => list.map((id) => [field, id] as const)))('gives %s to %s', (field, id) => {
    const found = [...coreCatalog.items, ...coreCatalog.itemAbilities].find((entry) => entry.id === id) as unknown as Record<string, unknown> | undefined;
    expect(found, id).toBeDefined();
    const value = found![field];
    expect(Boolean(value) && (!Array.isArray(value) || value.length > 0), `${id}.${field}`).toBe(true);
  });
  it('keeps the six tome families at five levels each', () => {
    expect(coreCatalog.items.filter((entry) => 'inherent' in entry && entry.inherent)).toHaveLength(30);
  });
});

describe('lasting spells', () => {
  const entry = (extra: string, id = 'bless') => `kind: lasting-spells
entries:
  - id: ${id}
    duration: { unit: round, perLevel: 1 }
${extra}`;
  const lines = '    lines:\n      - { label: Weapon, damage: { count: 1, sides: 8 } }\n';
  const load = (yaml: string) => () => loadCatalog({ ...files(), 'test-lasting.yaml': yaml });
  it('lists the 16 spells', () => {
    const ids = ['spiritual-weapon', 'spiritual-ally', 'mage-s-sword', 'flaming-sphere', 'call-lightning', 'call-lightning-storm', 'flame-blade',
      'produce-flame', 'magic-stone', 'consecrate', 'desecrate', 'blade-barrier', 'wall-of-fire', 'cloudkill', 'incendiary-cloud', 'spike-growth'];
    const present = new Set(coreCatalog.lastingSpells.map(({ id }) => id));
    for (const id of ids) expect(present.has(id), id).toBe(true);
  });
  it('rejects an id that is not a spell', () => {
    expect(load(entry(lines, 'not-a-spell'))).toThrow(/unknown reference not-a-spell/);
  });
  it('rejects charges together with attackCost', () => {
    expect(load(entry(`    charges: { count: 3, label: stones, button: Throw }\n    attackCost: { rounds: 10, button: Attack }\n${lines}`)))
      .toThrow(/charges and attackCost/);
  });
  it('rejects concentration with a fixed duration', () => {
    const yaml = `kind: lasting-spells
entries:
  - id: bless
    duration: { rounds: 10 }
    concentration: true
${lines}`;
    expect(load(yaml)).toThrow(/concentration needs a per-level duration/);
  });
  it('rejects an entry without lines', () => {
    expect(load(entry('    lines: []\n'))).toThrow(/lines/);
  });
  it('rejects a deity critical without an attack', () => {
    expect(load(entry('    lines:\n      - { label: Weapon, critical: deity }\n'))).toThrow(/critical deity needs an attack/);
  });
  it('rejects a second entry for one spell', () => {
    const yaml = `kind: lasting-spells
entries:
  - id: spiritual-weapon
    duration: { unit: round, perLevel: 1 }
${lines}  - id: spiritual-weapon
    duration: { unit: round, perLevel: 1 }
${lines}`;
    expect(load(yaml)).toThrow(/duplicate ID spiritual-weapon/);
  });
});

describe('item weapon numbers (R14)', () => {
  const ability = (fields: string) => `kind: item-abilities
entries:
  - id: test-property
    name: Test property
    appliesTo: [melee]
    price: { bonus: 1 }
    note: A test property.
${fields}`;
  const load = (name: string, yaml: string) => () => loadCatalog({ ...files(), [name]: yaml });
  it('accepts an enhancement amount in an item ability and in its activation sheet', () => {
    expect(load('test-ability.yaml', ability('    effects:\n      - { kind: skill-modifier, skill: swim, value: { enhancement: { multiplier: 2 } } }\n'))).not.toThrow();
    const power = `    activations:
      - id: shift
        name: Shift
        action: { kind: free }
        placement: wielded
        rules: Shift it.
        outcomes:
          - id: on
            effects:
              - target: self
                label: Shifted
                duration: { kind: until-dismissed }
                clock: owner-round
                expiry: [deactivate, dismiss]
                sheet:
                  - { kind: stat-modifier, stat: ac, value: { enhancement: {} } }
`;
    expect(load('test-ability.yaml', ability(power))).not.toThrow();
  });
  it('rejects an enhancement amount outside an item ability', () => {
    const yaml = `kind: features
entries:
  - id: test-race-power
    name: Test racial power
    source: { kind: race, raceId: gnome }
    summary: A test power.
    effects: [{ kind: skill-modifier, skill: stealth, value: { enhancement: {} } }]
`;
    expect(load('test-features.yaml', yaml)).toThrow(/enhancement needs an item property/);
  });
  it('rejects an enhancement amount in a field other than value', () => {
    expect(load('test-ability.yaml', ability('    effects: [{ kind: armor-adjustment, maxDex: { enhancement: {} } }]\n'))).toThrow(/enhancement needs an item property/);
  });
  it('rejects an enhancement amount that also has a level, table, ability, otherLevels or classLevel', () => {
    for (const extra of ['level: { divisor: 2 }', 'table: [[1, 1]]', 'ability: str', 'otherLevels: { divisor: 2 }', 'classLevel: fighter']) {
      expect(load('test-ability.yaml', ability(`    effects: [{ kind: skill-modifier, skill: swim, value: { enhancement: {}, ${extra} } }]\n`)), extra)
        .toThrow(/enhancement can not combine/);
    }
  });
  it('rejects an enhancementWhen state that is no feature state', () => {
    expect(load('test-ability.yaml', ability('    weapon: { enhancementWhen: { state: not-a-state, value: 2 } }\n'))).toThrow(/unknown state not-a-state/);
    expect(load('test-ability.yaml', ability('    weapon: { enhancementWhen: { state: rage, value: 2 } }\n'))).not.toThrow();
  });
  it('rejects a strike-enhancement outside 1 to 5', () => {
    const wondrous = (value: number) => `kind: items
entries:
  - id: test-amulet
    name: Test amulet
    type: wondrous
    slot: neck
    price: 100
    weight: 0
    note: A test amulet.
    effects: [{ kind: strike-enhancement, value: ${value} }]
`;
    expect(load('test-items.yaml', wondrous(3))).not.toThrow();
    expect(load('test-items.yaml', wondrous(0))).toThrow();
    expect(load('test-items.yaml', wondrous(6))).toThrow();
  });
  it('rejects strengthMinimum on a weapon whose Strength is not full', () => {
    const weapon = (strength: string) => `kind: items
entries:
  - id: test-sword
    name: Test sword
    type: weapon
    price: 100
    weight: 1
    proficiency: martial
    category: one-handed
    damage: { small: 1d6, medium: 1d8 }
    critical: { threat: 20, multiplier: 2 }
    damageType: S
    special: []
    hands: 1
    strength: ${strength}
    groups: []
    made: [metal]
    note: A test sword.
    strengthMinimum: { small: 17, medium: 19 }
`;
    expect(load('test-items.yaml', weapon('full'))).not.toThrow();
    expect(load('test-items.yaml', weapon('penalty'))).toThrow(/strengthMinimum needs strength: full/);
  });
  it('gives every record of the weapon numbers rows its added field', () => {
    const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id) as unknown as Record<string, unknown>;
    const property = (id: string) => coreCatalog.itemAbilities.find((entry) => entry.id === id)!;
    const withEffects = ['countering', 'courageous', 'grounding', 'huntsman', 'neutralizing', 'ominous', 'quenching', 'seaborne', 'thawing', 'valiant',
      'defiant', 'impact', 'lifesurge', 'repositioning', 'dueling', 'slithering', 'ambushing', 'defiant-armor', 'stanching'];
    for (const id of withEffects) expect(property(id).effects?.length, id).toBeGreaterThan(0);
    const tagged = ['countering', 'cunning', 'furious', 'grounding', 'huntsman', 'neutralizing', 'ominous', 'quenching', 'seaborne', 'thawing', 'valiant',
      'advancing', 'defiant', 'lifesurge', 'repositioning', 'dueling', 'slithering', 'ambushing', 'grayflame'];
    for (const id of tagged) expect(property(id).weapon?.tag, id).toBeTruthy();
    expect(property('furious').weapon?.enhancementWhen).toEqual({ state: 'rage', value: 2 });
    expect(property('impact').weapon?.sizeUp).toBe(true);
    expect(property('bashing').weapon).toMatchObject({ sizeUp: true, bashEnhancement: 1 });
    for (const id of ['defending', 'guardian']) {
      expect(property(id).weapon?.transfer, id).toBe(true);
      expect(property(id).activations?.[0], id).toMatchObject({ id: 'transfer', placement: 'wielded' });
    }
    expect(item('butchering-axe').strengthMinimum).toEqual({ small: 17, medium: 19 });
    expect(item('lantern-staff').lineNotes).toBeTruthy();
    expect(item('spiral-rapier').oneHandedStrength).toBe(true);
    expect(item('scizore').heldEffects).toHaveLength(2);
    expect(item('scizore').lineNotes).toBeTruthy();
    expect(item('double-crossbow')).toMatchObject({ attackModifier: -4 });
    for (let n = 1; n <= 5; n++) {
      expect(item(`gloves-of-improvised-might-${n}`).effects, `gloves ${n}`).toHaveLength(2);
      expect(item(`amulet-of-mighty-fists-${n}`).effects, `amulet ${n}`).toEqual([{ kind: 'strike-enhancement', value: n }]);
    }
    [1, 2, 3, 4, 5, 5, 5].forEach((value, index) => {
      expect(item(`bodywrap-of-mighty-strikes-${index + 1}`).effects).toEqual([{ kind: 'strike-enhancement', value, perRound: true }]);
    });
    expect((item('gauntlets-of-skill-at-arms').effects as unknown[]).length).toBe(9);
    for (const id of ['madu-leather', 'madu-steel']) expect(item(id).effects, id).toHaveLength(2);
    expect(item('longarm-bracers').activations).toHaveLength(1);
    expect(coreCatalog.combatOptions.filter(({ id }) => id.startsWith('both-barrels')).map(({ id }) => id)).toEqual(['both-barrels', 'both-barrels-slugs']);
  });
});

describe('item spell and armor numbers (R10)', () => {
  const load = (name: string, yaml: string) => () => loadCatalog({ ...files(), [name]: yaml });
  const armor = (effect: string) => `kind: items
entries:
  - id: test-armor
    name: Test armor
    type: armor
    price: 100
    weight: 10
    category: light
    bonus: 1
    maxDex: 5
    checkPenalty: -1
    spellFailure: 5
    proficiency: light-armor
    made: [leather]
    note: Test armor.
    effects: [${effect}]
`;
  it('rejects an armor adjustment feature that is no feature', () => {
    expect(load('test-items.yaml', armor('{ kind: armor-adjustment, maxDex: 2, feature: not-a-feature }'))).toThrow(/not-a-feature/);
    const feature = `kind: features
entries:
  - id: test-trait
    name: Test trait
    source: { kind: race, raceId: gnome }
    summary: A test trait.
    effects: []
`;
    expect(() => loadCatalog({ ...files(), 'test-features.yaml': feature, 'test-items.yaml': armor('{ kind: armor-adjustment, maxDex: 2, feature: test-trait }') })).not.toThrow();
  });
  it('rejects a floor without a check penalty, or above 0', () => {
    expect(load('test-items.yaml', armor('{ kind: armor-adjustment, maxDex: 2, floor: -1 }'))).toThrow(/floor applies to checkPenalty only/);
    expect(load('test-items.yaml', armor('{ kind: armor-adjustment, checkPenalty: 1, floor: 1 }'))).toThrow();
    expect(load('test-items.yaml', armor('{ kind: armor-adjustment, checkPenalty: 1, floor: -21 }'))).toThrow();
    expect(load('test-items.yaml', armor('{ kind: armor-adjustment, checkPenalty: 1, floor: -1 }'))).not.toThrow();
  });
  it('rejects a double-slots level outside 1 to 9', () => {
    expect(load('test-items.yaml', armor('{ kind: double-slots, level: 0 }'))).toThrow();
    expect(load('test-items.yaml', armor('{ kind: double-slots, level: 10 }'))).toThrow();
    expect(load('test-items.yaml', armor('{ kind: double-slots, level: 9 }'))).not.toThrow();
  });
  it('rejects an unknown flag and accepts ignore-age-penalties', () => {
    expect(load('test-items.yaml', armor('{ kind: flag, flag: not-a-flag }'))).toThrow();
    expect(load('test-items.yaml', armor('{ kind: flag, flag: ignore-age-penalties }'))).not.toThrow();
  });
  it('gives every record of the spell and armor numbers rows its added field', () => {
    const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id) as unknown as Record<string, unknown>;
    const spellEffects: Record<string, 'effects' | 'heldEffects'> = {
      'bracelet-of-mercy': 'effects', 'ioun-stone-orange-prism': 'effects', 'conduit-rod': 'heldEffects', 'rod-of-the-wayang': 'heldEffects',
      'tunic-of-careful-casting': 'effects', 'headband-of-aerial-agility-2': 'effects', 'headband-of-aerial-agility-4': 'effects',
      'headband-of-aerial-agility-6': 'effects', 'hollywreath-band': 'effects', 'shifters-headband-2': 'effects', 'shifters-headband-4': 'effects',
      'shifters-headband-6': 'effects', 'orb-of-foul-abaddon': 'heldEffects', 'pipes-of-dissolution': 'heldEffects', 'spellguard-bracers': 'effects',
    };
    for (const [id, field] of Object.entries(spellEffects)) {
      const effects = item(id)[field] as { kind: string }[];
      expect(effects.some(({ kind }) => kind === 'spell-modifier'), id).toBe(true);
    }
    for (const id of ['strand-of-prayer-beads-standard', 'strand-of-prayer-beads-greater']) expect(item(id).activations, id).toHaveLength(1);
    for (let n = 1; n <= 4; n++) expect(item(`ring-of-wizardry-${n}`).effects, `ring ${n}`).toEqual([{ kind: 'double-slots', level: n }]);
    expect(coreCatalog.itemAbilities.find(({ id }) => id === 'creeping')).toMatchObject({ effects: [{ kind: 'armor-adjustment', skill: 'stealth' }] });
    expect(item('spider-silk-bodysuit').effects).toEqual([{ kind: 'armor-adjustment', maxDex: 2, feature: 'drow-weapon-familiarity' }]);
    expect(item('wooden-armor').effects).toEqual([{ kind: 'armor-adjustment', ignorePenalty: 'armor', skill: 'swim' }]);
    for (const id of ['agile-breastplate', 'agile-half-plate']) expect(item(id).effects, id).toHaveLength(2);
    expect(item('armor-ointment').onUse).toEqual({ condition: 'item-armor-ointment', rounds: 4800 });
    expect(coreCatalog.conditions.find(({ id }) => id === 'item-armor-ointment')?.effects).toEqual([{ kind: 'armor-adjustment', checkPenalty: 1, floor: -1 }]);
    expect(item('mantle-of-immortality').effects).toEqual([{ kind: 'flag', flag: 'ignore-age-penalties' }]);
  });
});
