import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { archetypeSummary, delayTable, sharedFeature } from '../src/engine/archetypes';
import { levelGrants } from '../src/engine/level-grants';
import { evaluateAdvancement } from '../src/engine/progression';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';

const fighterSlot = 'fighter-archetype:fighter:1';
const tactician = 'fighter-archetype-tactician';
const tacticianPicks = { [fighterSlot]: [tactician] };

function character(classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId, raceId: 'human', favoredClassIds: [classId], disabledSources: [],
    baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 12, cha: 10 },
    ...extra,
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'], ...extra.picks },
  };
}

const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);

it('applies the Tactician archetype to fighter rows and class data', () => {
  const catalog = catalogOf(character('fighter', { picks: tacticianPicks }));
  const fighter = catalog.classes.find(({ id }) => id === 'fighter')!;
  expect(fighter.skillRanks).toBe(4);
  const rows = fighter.progression!.levels;
  for (const [level, features, featureIds] of [
    [1, ['Strategic training'], ['fighter-tactician-strategic-training']],
    [2, ['Bonus feat', 'Tactical awareness'], ['bonus-feats-fighter', 'fighter-tactician-tactical-awareness']],
    [3, ['Armor training 1'], ['armor-training']],
    [5, ['Tactician'], ['fighter-tactician-tactician']],
    [9, ['Weapon training 2'], ['weapon-training']],
    [11, ['Cooperative combatant'], ['fighter-tactician-cooperative-combatant']],
    [15, ['Battle insight'], ['fighter-tactician-battle-insight']],
  ] as const) {
    expect(rows[level - 1]).toMatchObject({ features, featureIds });
  }
  expect(fighter.classSkills).toEqual(expect.arrayContaining([
    'diplomacy', 'knowledge-geography', 'knowledge-nobility', 'linguistics', 'sense-motive',
  ]));
  expect(fighter.proficiencies).toEqual(['simple-weapons', 'martial-weapons', 'light-armor', 'medium-armor', 'shields']);
  expect(catalog.features.find(({ id }) => id === 'fighter-armor-training')?.values)
    .toContainEqual(expect.objectContaining({ label: 'Adjustment', amount: { table: [[3, 1], [7, 2]] } }));
  expect(catalog.choiceGrants.some(({ id }) => id === 'fighter-bonus')).toBe(false);
  expect(sheet(character('fighter')).characterClass?.skillRanks).toBe(2);
});

it('reuses the plain catalog when there are no archetype picks', () => {
  const plain = characterCatalog(coreCatalog, { disabledSources: [] });
  expect(catalogOf(character('fighter'))).toBe(plain);
});

const archer = 'fighter-archetype-archer';
const twoHanded = 'fighter-archetype-two-handed-fighter';
const scout = 'rogue-archetype-scout';
const thug = 'rogue-archetype-thug';
const guideSlot = 'ranger-archetype:ranger:1';
const guide = 'ranger-archetype-guide';
const archetype = (id: string) => coreCatalog.choiceOptions.find((entry) => entry.id === id)!.archetype!;
const advance = (classId: string, extra: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 6, skillRanks: {}, picks: {}, replacements: [], ...extra });
const slots = ({ choiceGroups }: ReturnType<typeof sheet>) => choiceGroups.flatMap(({ slots }) => slots);
const grants = (choices: CharacterChoices, classLevel: number) => {
  const catalog = catalogOf(choices);
  const entry = catalog.classes.find(({ id }) => id === choices.classId)!;
  return levelGrants(catalog, entry, classLevel, classLevel);
};

it('finds conflicts only when feature touches overlap', () => {
  const atFive = { classId: 'fighter', replaces: [{ featureId: 'weapon-training', levels: [5] }] };
  expect(sharedFeature(atFive, { classId: 'fighter', replaces: [{ featureId: 'weapon-training', levels: [9] }] })).toBeUndefined();
  expect(sharedFeature(atFive, { classId: 'fighter', alters: [{ featureId: 'weapon-training' }] })).toBe('weapon-training');
  expect(sharedFeature(archetype(archer), archetype(twoHanded))).toBe('bravery');
  expect(sharedFeature(archetype(scout), archetype(thug))).toBeUndefined();
});

it('delays arithmetic tables and preserves other values', () => {
  const armor: [number, number][] = [[3, 1], [7, 2], [11, 3], [15, 4]];
  expect(delayTable(armor, new Set([11, 15]))).toEqual([[3, 1], [7, 2]]);
  expect(delayTable(armor, new Set([7]))).toEqual([[3, 1], [11, 2], [15, 3]]);
  expect(delayTable([[13, 2], [17, 5]], new Set([17]))).toEqual([[13, 2]]);
});

it('shows what the Tactician changes before its note', () => {
  const summary = [
    'Replaces Bonus feat (level 1), Bravery, Weapon training (level 5), Armor training (levels 11, 15)',
    'Alters Bonus feat',
    'Class skills: adds Diplomacy, Knowledge (geography), Knowledge (nobility), Linguistics, Sense Motive',
    'Proficiencies: loses Heavy armor, Tower shields',
    'Skill ranks: 4 + Int modifier',
  ];
  expect(archetypeSummary(coreCatalog, archetype(tactician))).toEqual(summary);
  const slot = slots(sheet(character('fighter'))).find(({ id }) => id === fighterSlot);
  expect(slot).toMatchObject({ name: 'Archetype', allowed: 3 });
  expect(slot?.options.map(({ id }) => id)).toEqual([archer, twoHanded, tactician]);
  expect(slot?.options.find(({ id }) => id === tactician)?.detail.slice(0, -1)).toEqual(summary);
  expect(slots(sheet(character('wizard', { disabledSources: ['arcane-anthology'] }))).some(({ name }) => name === 'Archetype')).toBe(false);
  expect(slots(sheet(character('rogue', { disabledSources: ['apg'] }))).some(({ name }) => name === 'Archetype')).toBe(false);
});

it('removes the starting bonus feat and widens later Tactician bonus feat choices', () => {
  const choices = character('fighter', {
    picks: { ...tacticianPicks, 'fighter-bonus': ['improved-initiative'] }, skillRanks: { diplomacy: 1 },
  });
  const result = sheet(choices);
  expect(slots(result).filter(({ id, poolKind }) => id === 'fighter-bonus' && poolKind !== 'unavailable')).toEqual([]);
  expect(result.issues).toContainEqual(expect.objectContaining({
    field: 'choice:fighter-bonus:0', message: 'Replaced by Tactician. Clear this choice.',
  }));
  expect(result.progression.classSkills.has('diplomacy')).toBe(true);
  expect(result.proficiencies.has('heavy-armor')).toBe(false);
  expect(result.proficiencies.has('tower-shields')).toBe(false);
  const options = (fighter: CharacterChoices) => grants(fighter, 2).find(({ id }) => id === 'fighter-bonus:fighter:2')
    ?.options.map(({ id }) => id) ?? [];
  expect(options(choices)).toEqual(expect.arrayContaining(['skill-focus-diplomacy', 'duck-and-cover']));
  expect(options(character('fighter'))).not.toContain('skill-focus-diplomacy');
  expect(options(character('fighter'))).not.toContain('duck-and-cover');
});

it('removes Tactician weapon training at 5 and keeps later rows and grants', () => {
  const choices = character('fighter', { picks: tacticianPicks });
  expect(grants(choices, 5).some(({ id }) => id === 'fighter-weapon-training:fighter:5')).toBe(false);
  for (const level of [9, 13, 17]) {
    expect(grants(choices, level).some(({ id }) => id === `fighter-weapon-training:fighter:${level}`)).toBe(true);
  }
  choices.advancement = Array.from({ length: 14 }, () => advance('fighter'));
  expect(sheet(choices).features.find(({ id }) => id === 'fighter-armor-training')?.values)
    .toContainEqual({ label: 'Adjustment', text: '2' });
});

it('applies the earlier saved archetype and reports the later conflict', () => {
  const choices = character('fighter', { picks: { [fighterSlot]: [archer, twoHanded] } });
  const result = sheet(choices);
  expect(result.issues).toContainEqual(expect.objectContaining({
    field: `choice:${fighterSlot}:1`, message: 'Conflicts with Archer: both change Bravery.',
  }));
  expect(result.characterClass?.progression?.levels[2].features).toEqual(['Trick shot']);
  expect(choices.picks[fighterSlot]).toEqual([archer, twoHanded]);
});

it('keeps replaced Ranger picks saved and unlocks Ranger’s focus', () => {
  const enemySlot = 'ranger-favored-enemy:ranger:1';
  const choices = character('ranger', { picks: { [guideSlot]: [guide], [enemySlot]: ['ranger-favored-enemy-aberration'] } });
  const result = sheet(choices);
  expect(result.issues).toContainEqual(expect.objectContaining({
    field: `choice:${enemySlot}`, message: 'Replaced by Guide. Clear this choice.',
  }));
  expect(slots(result).find(({ id }) => id === enemySlot)?.selected[0]).toMatchObject({
    id: 'ranger-favored-enemy-aberration', effective: false, reason: 'Replaced by Guide. Clear this choice.',
  });
  expect(result.features.find(({ id }) => id === 'ranger-guide-focus')).toMatchObject({
    usesMax: 1, state: { id: 'ranger-guide-focus', active: false },
  });
  expect(result.features.some(({ id }) => id === 'ranger-favored-enemy')).toBe(false);
  expect(result.progression.ownedFeatureIds.has('favored-enemy')).toBe(false);
  const restored = sheet(character('ranger'));
  expect(restored.features.some(({ id }) => id === 'ranger-favored-enemy')).toBe(true);
  expect(restored.progression.ownedFeatureIds.has('favored-enemy')).toBe(true);
  expect(grants(choices, 4).map(({ id }) => id)).not.toContain('ranger-bond:ranger:4');
  expect(grants(choices, 4).map(({ id }) => id)).not.toContain('ranger-companion:ranger:4');
  expect(grants(choices, 5).map(({ id }) => id)).not.toContain('ranger-favored-enemy-increase:ranger:5');
});

it('stacks Scout and Thug and preserves Rogue talents', () => {
  const choices = character('rogue', {
    picks: { 'rogue-archetype:rogue:1': [scout, thug] },
    skillRanks: { 'disable-device': 1 },
    advancement: Array.from({ length: 3 }, () => advance('rogue')),
  });
  const result = sheet(choices);
  for (const id of ['rogue-scout-charge', 'rogue-thug-frightening', 'rogue-thug-brutal-beating']) {
    expect(result.progression.ownedFeatureIds.has(id)).toBe(true);
  }
  for (const id of ['rogue-uncanny-dodge', 'rogue-trapfinding', 'rogue-trap-sense']) {
    expect(result.progression.ownedFeatureIds.has(id)).toBe(false);
  }
  for (const level of [2, 4]) {
    expect(grants(choices, level).some(({ id }) => id === `rogue-talent:rogue:${level}`)).toBe(true);
  }
  const total = (picks: CharacterChoices['picks']) => sheet({ ...choices, picks }).skills.find(({ id }) => id === 'disable-device')?.total;
  expect(total(choices.picks)).toBe(6);
  expect(total({})).toBe(8);
});

it('suspends a saved archetype when its source is off', () => {
  const choices = character('fighter', {
    picks: tacticianPicks, disabledSources: ['uc'], advancement: [advance('fighter')],
  });
  const result = sheet(choices);
  expect(result.issues).toContainEqual(expect.objectContaining({
    field: `choice:${fighterSlot}:0`, message: expect.stringContaining('Ultimate Combat, which is turned off'),
  }));
  expect(result.features.some(({ id }) => id === 'fighter-bravery')).toBe(true);
  expect(sheet({ ...choices, disabledSources: [] }).features.some(({ id }) => id === 'fighter-bravery')).toBe(false);
});

it('applies Guide to the same level-up that takes Ranger 1', () => {
  const choices = character('rogue', {
    skillRanks: { acrobatics: 1, bluff: 1, climb: 1, diplomacy: 1, disguise: 1, 'escape-artist': 1, perception: 1, stealth: 1, swim: 1 },
  });
  const draft = advance('ranger', {
    picks: { [guideSlot]: [guide] },
    skillRanks: { acrobatics: 1, climb: 1, 'handle-animal': 1, heal: 1, perception: 1, stealth: 1, survival: 1 },
  });
  const catalog = catalogOf({ ...choices, advancement: [draft] });
  const result = evaluateAdvancement(catalog, choices, evaluateCharacter(catalog, choices), draft);
  expect(result.groups.flatMap(({ slots }) => slots).map(({ id }) => id)).not.toContain('ranger-favored-enemy:ranger:1');
  expect(result.issues).toEqual([]);
  expect(result.commit?.advancement[0].picks).toEqual(draft.picks);
});
