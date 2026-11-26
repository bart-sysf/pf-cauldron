import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog/load';
import { applyChoice, createCharacter, evaluateCharacter, rulesetVersion, type CharacterChoices, type Inventory } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { createCharacterStorage } from '../src/storage/character-storage';

const core = import.meta.glob<string>('../src/data/pf1e/core/*.yaml', {
  query: '?raw', import: 'default', eager: true,
});
const extension = import.meta.glob<string>('./fixtures/catalog/extension/*.yaml', {
  query: '?raw', import: 'default', eager: true,
});
const catalog = loadCatalog({ ...core, ...extension });
const versions = Object.fromEntries(catalog.manifests.map(({ id, version }) => [id, version]));

function dwarfFighter(): CharacterChoices {
  return {
    ...createCharacter(),
    generation: { method: 'manual' as const },
    name: 'Lena',
    raceId: 'dwarf',
    classId: 'fighter',
    baseScores: { str: 14, dex: 13, con: 12, int: 10, wis: 10, cha: 8 },
    skillRanks: { climb: 1, ride: 1 },
    picks: {
      'level-one': ['iron-will'], 'fighter-bonus': ['test-resolute'], 'favored-benefit': ['favored-hp'],
    },
  };
}

const findSlot = (choices: CharacterChoices, slotId: string) =>
  evaluateCharacter(catalog, choices).choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === slotId)!;

describe('bundled catalog extension', () => {
  it('shares feat rules and survives a new storage instance without compounding its effect', async () => {
    const choices = dwarfFighter();
    const invalid = evaluateCharacter(catalog, choices);
    const slot = findSlot(choices, 'fighter-bonus');
    expect(slot.options.find(({ id }) => id === 'test-resolute')).toMatchObject({
      name: 'Test Resolute', source: 'Test Training Notes', reason: 'Requires Wisdom 13.',
    });
    expect(invalid.stats.will).toBe(3);

    choices.baseScores.wis = 11;
    const valid = evaluateCharacter(catalog, choices);
    expect(valid.complete).toBe(true);
    expect(findSlot(choices, 'fighter-bonus').selected[0]).toMatchObject({ id: 'test-resolute', effective: true });
    expect(slot.options.find(({ id }) => id === 'toughness')?.reason).toMatch(/combat/);
    expect(valid.stats.will).toBe(4);

    expect(versions).toEqual({ core: '2.0.0', 'test-training': '1.0.0' });
    const options = { indexedDB: new IDBFactory(), rulesetVersion, sourceVersions: versions };
    expect((await createCharacterStorage(options).create('extended-character', choices)).ok).toBe(true);
    const restored = await createCharacterStorage(options).load('extended-character');
    expect(restored.status).toBe('restored');
    if (restored.status !== 'restored') throw new Error('Saved fixture could not be restored.');
    expect(restored.record.choices).toEqual(choices);
    expect(restored.record.sourceVersions).toEqual(versions);
    const reevaluated = evaluateCharacter(catalog, restored.record.choices);
    expect(reevaluated.stats).toEqual(valid.stats);
    expect(reevaluated.complete).toBe(true);
  });

  it('loads a later source class and fires its stable level-2 grant once', async () => {
    const choices = dwarfFighter();
    choices.creationStep = null;
    choices.classId = 'test-savant';
    choices.favoredClassIds = ['test-savant'];
    delete choices.picks['fighter-bonus'];
    const current = evaluateCharacter(catalog, choices);
    expect(current.mechanicalIssues).toEqual([]);
    const draft = {
      classId: 'test-savant', hitDieResult: 3, favoredBenefit: 'hp' as const,
      skillRanks: { climb: 1, ride: 1 }, picks: { 'test-initiation:test-savant:2': ['test-keep-watch'] }, replacements: [],
    };
    const result = evaluateAdvancement(catalog, choices, current, draft);
    expect(result.issues).toEqual([]);
    expect(result.commit).toBeDefined();
    expect(result.preview.base).toEqual({ bab: 1, fort: 0, ref: 0, will: 3 });
    expect(result.preview.selectedFeatures).toContainEqual(expect.objectContaining({
      id: 'test-keep-watch', source: 'Test Training Notes',
    }));
    const indexedDB = new IDBFactory();
    const options = { indexedDB, rulesetVersion, sourceVersions: versions };
    expect(await createCharacterStorage(options).create('savant', result.commit!)).toMatchObject({ ok: true });
    const restored = await createCharacterStorage(options).load('savant');
    if (restored.status !== 'restored') throw new Error('Expected saved Savant');
    expect(evaluateCharacter(catalog, restored.record.choices).stats).toEqual(result.preview.stats);
    const removed = await createCharacterStorage({ ...options, sourceVersions: { core: versions.core } }).load('savant');
    expect(removed).toMatchObject({ status: 'restored', record: { choices: { advancement: [draft] } } });
    if (removed.status !== 'restored') throw new Error('Expected recoverable raw choices');
    expect(evaluateCharacter(loadCatalog(core), removed.record.choices).mechanicalIssues).toContainEqual(
      expect.objectContaining({ field: 'class', message: expect.any(String) }),
    );
  });

  it('evaluates unique race and class options and extends a Core group with its own source', () => {
    const choices = dwarfFighter();
    const result = () => evaluateCharacter(catalog, choices);
    const pick = (slotId: string, optionId: string) => applyChoice(choices, result(), { slotId, optionId });
    expect(findSlot(choices, 'test-stone-hall')).toMatchObject({
      owner: 'Dwarf', source: 'Test Training Notes', used: 0, allowed: 1,
    });
    expect(pick('test-stone-hall', 'test-lantern-watch')).toBeUndefined();
    choices.baseScores.wis = 11;
    choices.picks = pick('test-stone-hall', 'test-lantern-watch')!;
    choices.picks = pick('test-fighter-drill', 'test-shield-drill')!;
    expect(result().stats).toMatchObject({ ac: 12, fort: 5 });
    expect(findSlot(choices, 'test-fighter-drill').selected[0]).toMatchObject({ name: 'Shield Drill', effective: true });
    expect(findSlot(choices, 'favored-benefit').options.find(({ id }) => id === 'test-extra-training')).toMatchObject({
      name: 'Extra Training', source: 'Test Training Notes',
    });
    choices.picks = pick('favored-benefit', 'test-extra-training')!;
    expect(result().skillBudget).toBe(4);
    expect(result().stats.hp).toBe(12);

    choices.classId = 'rogue';
    expect(findSlot(choices, 'test-fighter-drill').selected[0]).toMatchObject({ effective: false, reason: expect.stringContaining('Fighter') });
    expect(findSlot(choices, 'favored-benefit').selected[0]).toMatchObject({ effective: false, reason: expect.stringContaining('Fighter') });
    expect(result().stats.ac).toBe(11);
    expect(result().skillBudget).toBe(8);

    choices.classId = 'fighter';
    choices.picks = applyChoice(choices, result(), { slotId: 'test-stone-hall', index: 0 })!;
    expect(result().stats).toMatchObject({ ac: 12, fort: 4 });
    expect(result().skillBudget).toBe(4);
  });

  describe('catalog features', () => {
    const savant = (picks: string[]) => {
      const choices = dwarfFighter();
      choices.creationStep = null;
      choices.classId = 'test-savant';
      choices.favoredClassIds = ['test-savant'];
      delete choices.picks['fighter-bonus'];
      const entry = (classId: string, extra = {}) => ({
        classId, hitDieResult: 3, favoredBenefit: 'hp' as const, skillRanks: {}, picks: {}, replacements: [], ...extra,
      });
      choices.advancement = [entry('test-savant', { picks: { 'test-initiation:test-savant:2': picks } })];
      return { choices, entry };
    };

    it('shows a scaled use count and recomputes while its state is active', () => {
      const { choices } = savant(['test-take-cover']);
      const calm = evaluateCharacter(catalog, choices);
      expect(calm.features.find(({ id }) => id === 'test-savant-focus')).toMatchObject({ group: 'Test Savant', uses: '3/day' });
      expect(calm.states).toEqual([{ id: 'focused', name: 'Focused', active: false }]);
      const focused = evaluateCharacter(catalog, { ...choices, activeStates: ['focused'] });
      expect(focused.stats.will).toBe(calm.stats.will! + 2);
      expect(focused.states[0].active).toBe(true);
    });

    it('counts option effect levels since the pick', () => {
      const { choices, entry } = savant(['test-slow-burn']);
      const control = savant(['test-take-cover']).choices;
      const reflexGain = (source: typeof choices, control: typeof choices) =>
        evaluateCharacter(catalog, source).stats.ref! - evaluateCharacter(catalog, control).stats.ref!;
      // Picked at savant level 2 and still level 2: no levels since the pick.
      expect(reflexGain(choices, control)).toBe(0);
      choices.advancement.push(entry('test-savant'));
      control.advancement.push(entry('test-savant'));
      // Now at savant level 3: one level since the pick.
      expect(reflexGain(choices, control)).toBe(1);
    });
  });

  describe('shared effect vocabulary for feats and items', () => {
    const cleric = (picks: Record<string, string[]>, inventory?: Inventory): CharacterChoices => ({
      ...createCharacter(), generation: { method: 'manual' as const }, creationStep: null, raceId: 'human', classId: 'cleric',
      favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
      baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14 },
      picks: { 'human-adjustment': ['racial-wis'], 'cleric-channel:cleric:1': ['cleric-channel-positive'],
        'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-good'], ...picks },
      ...(inventory ? { inventory } : {}),
    });
    const worn = (itemId: string, location: 'equipped' | 'carried' = 'equipped'): Inventory =>
      ({ coins: 0, log: [], entries: [{ key: 'e0', itemId, quantity: 1, location, size: 'medium' }] });

    it('accepts every character effect kind on a feat', () => {
      const feat = catalog.feats.find(({ id }) => id === 'test-everything')!;
      expect(new Set(feat.effects.map(({ kind }) => kind)).size).toBe(feat.effects.length);
      expect(feat.effects.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['feature-modifier', 'extra-choice', 'extra-feat', 'language']));
    });

    it('accepts item effects of other kinds', () => {
      expect(catalog.items.find(({ id }) => id === 'test-circlet')!.effects!.map(({ kind }) => kind))
        .toEqual(['language', 'class-skill', 'skill-ranks', 'grant-feat']);
    });

    const extra = (kind: 'feats' | 'items', body: string) => ({
      ...Object.fromEntries(Object.entries({ ...core, ...extension })),
      './fixtures/catalog/extension/dangling.yaml': `kind: ${kind}\nentries:\n${body}`,
    });
    it('fails to load a dangling feature or grant reference', () => {
      const feat = (effect: string) => `  - id: dangling\n    name: Dangling\n    category: general\n    prerequisites: []\n    effects: [${effect}]\n`;
      expect(() => loadCatalog(extra('feats', feat('{ kind: feature-modifier, features: [no-such-feature], uses: 1 }'))))
        .toThrow(/dangling.yaml.*features.*unknown reference no-such-feature/);
      expect(() => loadCatalog(extra('feats', feat('{ kind: extra-choice, grant: no-such-grant, count: 1 }'))))
        .toThrow(/dangling.yaml.*grant.*unknown reference no-such-grant/);
      expect(() => loadCatalog(extra('items', '  - id: dangling-ring\n    name: Dangling ring\n    type: wondrous\n    slot: ring\n    price: 100\n    weight: 0\n    effects: [{ kind: extra-choice, grant: no-such-grant, count: 1 }]\n')))
        .toThrow(/dangling.yaml.*unknown reference no-such-grant/);
      expect(() => loadCatalog(extra('feats', feat('{ kind: feature-modifier, features: [cleric-channel-energy] }'))))
        .toThrow(/needs uses, dc, value\+amount or note/);
      // Four full catalog loads: the default 5 s limit is too tight when the suite runs in parallel.
    }, 30_000);

    it('makes a weapon proficient through a worn item only', () => {
      const wizard = (inventory: Inventory) => ({
        ...createCharacter(), generation: { method: 'manual' as const }, creationStep: null, raceId: 'human', classId: 'wizard',
        favoredClassIds: ['wizard'], baseScores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, inventory,
        picks: { 'human-adjustment': ['racial-int'] },
      });
      const held = (location: 'equipped' | 'carried') => ({ ...worn('test-gauntlets', location),
        entries: [...worn('test-gauntlets', location).entries,
          { key: 'e1', itemId: 'longsword', quantity: 1, location: 'equipped' as const, grip: 'main' as const, size: 'medium' as const }] });
      const notes = (inventory: Inventory) => evaluateCharacter(catalog, wizard(inventory)).equipment.weapons[0].notes;
      expect(notes(held('equipped'))).not.toContain('Not proficient');
      expect(notes(held('carried'))).toContain('Not proficient');
    });

    it.each([
      ['feat', () => cleric({ 'level-one': ['test-scholar'] })],
      ['item', () => cleric({ 'level-one': ['toughness'] }, worn('test-circlet'))],
    ] as const)('brings a %s language, class skill, skill ranks and granted feat to the character', (_name, build) => {
      const choices = build();
      const plain = evaluateCharacter(catalog, cleric({ 'level-one': ['toughness'] }));
      const result = evaluateCharacter(catalog, choices);
      expect(result.languages.automatic).toContain('dwarven');
      expect(result.skills.find(({ id }) => id === 'appraise')!.classSkill).toBe(true);
      expect(result.skillBudget).toBe(plain.skillBudget! + 2);
      expect(result.progression.feats.map(({ id }) => id)).toContain('dodge');
    });

    it('does not apply the item effects when the item is only carried', () => {
      const result = evaluateCharacter(catalog, cleric({ 'level-one': ['toughness'] }, worn('test-circlet', 'carried')));
      expect(result.languages.automatic).not.toContain('dwarven');
      expect(result.progression.feats.map(({ id }) => id)).not.toContain('dodge');
    });
  });
});
