import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { abilityProblem, validateCustomization } from '../src/engine/customization';
import { acquire, customize, equip, startInventory } from '../src/engine/inventory';
import { prepContext, validPreparedInstance } from '../src/engine/spell-preparation';

const book = 'Pathfinder RPG Ultimate Wilderness';
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Neutral Good', favoredClassIds: [classId],
  baseScores: { str: 12, dex: 12, con: 12, int: 14, wis: 16, cha: 14 }, ...extra,
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const advance = (classId: string, picks: CharacterChoices['picks'] = {}) => ({
  classId, hitDieResult: 5, skillRanks: {}, picks, replacements: [],
});
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id);
const feat = (id: string) => coreCatalog.feats.find((entry) => entry.id === id);
const item = (id: string) => coreCatalog.items.find((entry) => entry.id === id)!;
const owned = (kind: string) => Object.values(coreCatalog.sourceIdByKind[kind] ?? {}).filter((source) => source === 'uw');

it('bundles Ultimate Wilderness and the complete selected catalog by default', () => {
  expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({ id: 'uw', name: 'Ultimate Wilderness catalog', book }));
  expect(createCharacter(coreCatalog).disabledSources).toEqual(['adventurers-armory', 'adventurers-armory-2', 'arcane-anthology', 'carrion-crown', 'divine-anthology', 'dungeoneers-handbook', 'inner-sea-gods']);
  expect(owned('feats')).toHaveLength(94);
  expect(owned('spells')).toHaveLength(57);
  expect(owned('items')).toHaveLength(67);
  expect(owned('item-abilities')).toHaveLength(3);
  expect(owned('features')).toHaveLength(4);
  expect(owned('choice-options')).toHaveLength(396);
});

it('keeps the distinct spell and feat records and uses the Wilderness spell variants', () => {
  expect(spell('flashfire')).toMatchObject({ school: 'evocation', descriptors: ['fire'], levels: { druid: 3 } });
  expect(spell('flash-fire')).toMatchObject({ school: 'transmutation', levels: { wizard: 3 } });
  expect(spell('snowball')).toMatchObject({ school: 'evocation', descriptors: ['cold', 'water'] });
  expect(spell('winter-grasp')?.components?.df).toBe('instead-of-material');
  expect(spell('cave-fangs')?.components?.note).toContain('150 gp');
  const texts = allSpellTexts();
  expect(texts.get('echo')?.components).toBe('S, F (a conch shell)');
  expect(texts.get('snowball')).toMatchObject({
    spellResistance: 'yes', description: [expect.stringContaining('ranged touch attack')],
  });
  expect(texts.get('winter-grasp')?.components).toContain('ground glass');
  expect(spell('command-plants')).toBeDefined();
  expect(feat('command-plants-feat')?.name).toBe('Command Plants');
  expect(feat('jawbreaker')).toBeDefined();
});

it('marks a prepared Winter Grasp unavailable while its source is off and restores it', () => {
  const prepared = [{ spellId: 'winter-grasp', slotLevel: 2, slot: 'regular' as const }];
  const saved = [{ id: 'wintry', name: 'Wintry', prepared }];
  const choices = character('druid', {
    advancement: [advance('druid'), advance('druid')],
    spells: { favorites: [], classes: { druid: { prepared, saved } } },
  });
  const castable = (current: CharacterChoices) => {
    const catalog = characterCatalog(coreCatalog, current);
    const context = prepContext(catalog, current, sheet(current).progression, 'druid');
    return validPreparedInstance(prepared, 0, context!);
  };
  const field = 'spells:druid:2';
  expect(sheet(choices).issues.some((issue) => issue.field === field)).toBe(false);
  expect(castable(choices)).toBe(true);
  const off = { ...choices, disabledSources: ['uw'] };
  expect(sheet(off).issues).toContainEqual(expect.objectContaining({
    field, message: expect.stringContaining(`Winter Grasp comes from ${book}, which is turned off`),
  }));
  expect(castable(off)).toBe(false);
  expect(off.spells?.classes.druid).toEqual({ prepared, saved });
  const restored = { ...off, disabledSources: [] };
  expect(sheet(restored).issues.some((issue) => issue.field === field)).toBe(false);
  expect(castable(restored)).toBe(true);
  expect(characterCatalog(coreCatalog, off).spells.find(({ id }) => id === 'flash-fire')).toEqual(spell('flash-fire'));
});

it('lets a first-level Bard learn Echo', () => {
  const choices = character('bard', { picks: { 'spells:bard:1:1': ['echo'] } });
  const learned = sheet(choices).progression.classHistory.find(({ id }) => id === 'bard')?.casting?.learned;
  expect(learned?.map(({ id }) => id)).toContain('echo');
});

it('registers the metamagic adjustments and style stances', () => {
  expect(feat('aquatic-spell')?.metamagic).toBe(1);
  expect(feat('verdant-spell')?.metamagic).toBe(2);
  for (const id of ['beastmaster-style', 'crashing-wave-style', 'indomitable-mountain-style', 'wolf-style']) {
    expect(coreCatalog.features.find((entry) => entry.id === id)?.state).toMatchObject({ id, encounter: true, stance: true });
  }
});

it('checks Crashing Wave Style prerequisites in the sheet and keeps only one stance active', () => {
  const fighter = character('fighter', {
    baseScores: { str: 13, dex: 13, con: 12, int: 13, wis: 13, cha: 10 },
    picks: { 'human-bonus': ['power-attack'], 'level-one': ['combat-expertise'], 'fighter-bonus': ['improved-unarmed-strike'] },
    advancement: [
      advance('fighter', { 'fighter-bonus:fighter:2': ['improved-drag'] }),
      advance('fighter', { 'level-feat:character:3': ['improved-reposition'] }),
      advance('fighter', { 'fighter-bonus:fighter:4': ['dodge'] }),
      advance('fighter', { 'level-feat:character:5': ['crane-style'] }),
      advance('fighter', { 'fighter-bonus:fighter:6': ['crashing-wave-style'] }),
    ],
  });
  const available = (choices: CharacterChoices) => sheet(choices).states.some(({ id }) => id === 'crashing-wave-style');
  expect(available(fighter)).toBe(true);
  expect(available({ ...fighter, baseScores: { ...fighter.baseScores, wis: 12 } })).toBe(false);
  expect(available({ ...fighter, picks: { ...fighter.picks, 'fighter-bonus': [] } })).toBe(false);
  for (const index of [0, 1]) {
    expect(available({
      ...fighter, advancement: fighter.advancement.map((step, i) => i === index ? { ...step, picks: {} } : step),
    })).toBe(false);
  }
  const active = sheet({ ...fighter, activeStates: ['crane-style', 'crashing-wave-style'] })
    .states.filter((state) => state.active).map(({ id }) => id);
  expect(active).toEqual(['crashing-wave-style']);
});

it('buys an Adhesive Strip and retains the owned item when the source is off', () => {
  expect(item('adhesive-strip')).toMatchObject({ price: 500, weight: 0.5 });
  const ids = { key: 'strip', id: 'strip-purchase', at: '2026-12-02T00:00:00Z' };
  const starting = startInventory(1000, 'Starting gold', { ...ids, id: 'starting-gold' });
  if (!starting.ok) throw new Error('Could not fund the character');
  const bought = acquire(starting.inventory, coreCatalog, { itemId: 'adhesive-strip', quantity: 1, size: 'medium' }, ids);
  if (!bought.ok) throw new Error('Could not buy the strip');
  expect(bought.inventory.coins).toBe(500);
  expect(bought.inventory.entries).toContainEqual(expect.objectContaining({ itemId: 'adhesive-strip', quantity: 1 }));
  const off = character('druid', { disabledSources: ['uw'], inventory: bought.inventory });
  expect(characterCatalog(coreCatalog, off).items.some(({ id }) => id === 'adhesive-strip')).toBe(false);
  expect(off.inventory?.entries).toContainEqual(expect.objectContaining({ itemId: 'adhesive-strip' }));
});

it('applies the worn scarab effect and keeps navigation situational', () => {
  const ids = { key: 'scarab', id: 'scarab-purchase', at: '2026-12-02T00:00:00Z' };
  const starting = startInventory(1_300_000, 'Starting gold', { ...ids, id: 'starting-gold' });
  if (!starting.ok) throw new Error('Could not fund the character');
  const bought = acquire(starting.inventory, coreCatalog, { itemId: 'guiding-scarab', quantity: 1, size: 'medium' }, ids);
  if (!bought.ok) throw new Error('Could not buy the scarab');
  const worn = equip(bought.inventory, coreCatalog, ids.key);
  if (!worn.ok) throw new Error('Could not wear the scarab');
  const druid = character('druid', { skillRanks: { 'knowledge-geography': 1, survival: 1 } });
  const before = sheet(druid);
  const after = sheet({ ...druid, inventory: worn.inventory });
  const skill = (result: typeof after, id: string) => result.skills.find((entry) => entry.id === id);
  expect(skill(after, 'knowledge-geography')?.total).toBe(skill(before, 'knowledge-geography')!.total! + 5);
  expect(skill(after, 'survival')?.total).toBe(skill(before, 'survival')?.total);
});

it('limits Jawbreaker to shields other than bucklers and tower shields', () => {
  const ability = coreCatalog.itemAbilities.find(({ id }) => id === 'jawbreaker-shield');
  expect(ability).toMatchObject({ price: { bonus: 2 } });
  expect(abilityProblem(coreCatalog, ability!, item('heavy-wooden-shield'))).toBeUndefined();
  expect(abilityProblem(coreCatalog, ability!, item('buckler'))).toMatch(/buckler/);
  expect(abilityProblem(coreCatalog, ability!, item('tower-shield'))).toMatch(/tower shield/);
});

it('prices a Jawbreaker upgrade and retains the property through a source toggle', () => {
  const ids = { key: 'shield', id: 'shield-purchase', at: '2026-12-02T00:00:00Z' };
  const starting = startInventory(1_000_000, 'Starting gold', { ...ids, id: 'starting-gold' });
  if (!starting.ok) throw new Error(starting.message);
  const bought = acquire(starting.inventory, coreCatalog, { itemId: 'heavy-wooden-shield', quantity: 1, size: 'medium' }, ids);
  if (!bought.ok) throw new Error(bought.message);
  const properties = { enhancement: 1, abilities: ['jawbreaker-shield'] };
  const upgraded = customize(bought.inventory, coreCatalog, ids.key, properties, {}, { ...ids, id: 'shield-upgrade' });
  if (!upgraded.ok) throw new Error(upgraded.message);
  expect(bought.inventory.coins - upgraded.inventory.coins).toBe(915_000);
  const entry = upgraded.inventory.entries.find(({ key }) => key === ids.key)!;
  expect(entry).toMatchObject(properties);
  const off = character('fighter', { inventory: upgraded.inventory, disabledSources: ['uw'] });
  expect(characterCatalog(coreCatalog, off).itemAbilities.some(({ id }) => id === 'jawbreaker-shield')).toBe(false);
  const restored = characterCatalog(coreCatalog, { ...off, disabledSources: [] });
  expect(validateCustomization(restored, entry)).toBeUndefined();
  expect(off.inventory?.entries).toContainEqual(entry);
});
