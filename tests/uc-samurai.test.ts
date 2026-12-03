import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { inventory, worn } from './seeds';

const advance = (classId = 'samurai', picks: Record<string, string[]> = {}) =>
  ({ classId, hitDieResult: 6, skillRanks: {}, picks, replacements: [] });

function samurai(level = 1, expertise = 'katana', extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    classId: 'samurai', raceId: 'human', alignment: 'Lawful Good', favoredClassIds: ['samurai'],
    baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 14 },
    picks: {
      'favored-benefit': ['favored-hp'], 'samurai-order:samurai:1': ['samurai-order-lion'],
      'samurai-mount:samurai:1': ['samurai-mount-horse'], 'level-one': ['weapon-focus-katana'],
    },
    advancement: Array.from({ length: level - 1 }, (_, index) => advance('samurai', index === 1
      ? { 'samurai-weapon-expertise:samurai:3': [`samurai-weapon-expertise-${expertise}`] } : {})),
    inventory: inventory([worn('katana', 'main'), worn('longsword', 'main')]),
    ...extra,
  };
}

const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const slots = (result: ReturnType<typeof sheet>) => result.choiceGroups.flatMap(({ slots }) => slots);
const expertiseOptions = (choices: CharacterChoices) =>
  evaluateAdvancement(characterCatalog(coreCatalog, choices), choices, sheet(choices), advance())
    .groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'samurai-weapon-expertise:samurai:3')?.options;

it('loads the UC class in name order and rejects the reverse alternate-class advancement', () => {
  const classes = coreCatalog.classes.map(({ name }) => name);
  expect(classes.slice(classes.indexOf('Rogue'), classes.indexOf('Rogue') + 3)).toEqual(['Rogue', 'Samurai', 'Sorcerer']);
  expect(coreCatalog.sourceIdByKind.classes.samurai).toBe('uc');
  const choices = samurai(2);
  const result = sheet(choices);
  expect(result.characterClass?.hitDie).toBe(10);
  expect([...result.proficiencies]).toEqual(expect.arrayContaining(['katana', 'naginata', 'wakizashi']));
  expect(result.stats).toMatchObject({ bab: 2, fort: 5, ref: 1, will: 0 });
  expect(evaluateAdvancement(coreCatalog, choices, result, advance('cavalier')).issues).toContainEqual({
    field: 'class', message: "A character can't have levels in both Cavalier and Samurai.",
  });
});

it('honors source toggles when building a samurai', () => {
  const apgOff = sheet(samurai(1, 'katana', { disabledSources: ['apg'] }));
  expect(slots(apgOff).find(({ id }) => id === 'samurai-order:samurai:1')?.options.map(({ name }) => name))
    .toEqual(['Order of the Warrior', 'Ronin']);
  expect(apgOff.issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Order of the Lion.*turned off/));
  const ucOff = samurai(1, 'katana', { disabledSources: ['uc'] });
  expect(characterCatalog(coreCatalog, ucOff).feats.some(({ id }) => id === 'horse-master')).toBe(false);
  expect(sheet(ucOff).issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Samurai.*turned off/));
  const ueOff = samurai(2, 'longbow', { disabledSources: ['ue'] });
  expect(expertiseOptions(ueOff)?.map(({ name }) => name))
    .toEqual(['Longbow']);
  expect(characterCatalog(coreCatalog, ueOff).feats.some(({ id }) => id === 'weapon-focus-katana')).toBe(false);
});

it.each([
  [1, 'Resolve', 1], [3, 'Resolve', 2], [19, 'Resolve', 10],
  [11, 'Honorable stand', 1], [16, 'Honorable stand', 2], [20, 'Last stand', 1],
] as const)('shows the daily uses at level %i for %s', (level, name, uses) => {
  expect(sheet(samurai(level)).features.find((entry) => entry.name === name)?.usesMax).toBe(uses);
});

it('applies the borrowed Lion challenge at samurai level', () => {
  const lion = sheet(samurai(4, 'katana', { activeStates: ['challenge'] }));
  expect(lion.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', value: 4, vs: 'against your challenge target' }));
});

it.each([[2, 1], [6, 2], [18, 5]])('scales Honor in all things at level %i', (level, uses) => {
  const warrior = samurai(level);
  warrior.picks['samurai-order:samurai:1'] = ['samurai-order-warrior'];
  expect(sheet(warrior).features.find(({ name }) => name === 'Honor in all things')?.usesMax).toBe(uses);
});

it('halves the ranged penalty for mounted archer', () => {
  const archer = samurai(4, 'longbow', { inventory: inventory([worn('longbow', 'two-handed')]) });
  const hit = (choices: CharacterChoices) => sheet(choices).equipment.weapons[0]!.hit;
  for (const [move, penalty] of [['double', 2], ['run', 4]] as const) {
    expect(hit({ ...archer, session: { ...emptySession(), mounted: { mount: 'companion', move } } })).toBe(hit(archer) - penalty);
  }
});

it('offers four weapons and counts only the selected weapon for feat prerequisites', () => {
  expect(expertiseOptions(samurai(2))?.map(({ name }) => name).sort()).toEqual(['Katana', 'Longbow', 'Naginata', 'Wakizashi']);
  for (const weapon of ['katana', 'naginata']) {
    const choices = samurai(4, weapon);
    const fifth = evaluateAdvancement(coreCatalog, choices, sheet(choices), advance('samurai', {
      'level-feat:character:5': ['weapon-specialization-katana'],
    }));
    const selection = fifth.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'level-feat:character:5')
      ?.selected.find(({ id }) => id === 'weapon-specialization-katana');
    expect(selection).toMatchObject(weapon === 'katana'
      ? { effective: true }
      : { effective: false, reason: 'Requires Fighter level 4.' });
  }
});

it('loads ten one-weapon feats per UE weapon, with focused bonuses only on that weapon', () => {
  const feats = coreCatalog.feats.filter(({ id, parameter }) => coreCatalog.sourceIdByKind.feats[id] === 'ue'
    && !parameter?.baseId.endsWith('weapon-proficiency'));
  expect(feats).toHaveLength(930);
  const weapons = coreCatalog.items.filter((item) => item.type === 'weapon' && !item.fixed && coreCatalog.sourceIdByKind.items[item.id] === 'ue');
  for (const { id } of weapons) expect(feats.filter(({ parameter }) => parameter?.target === id)).toHaveLength(10);
  expect(feats.find(({ id }) => id === 'weapon-focus-katana')?.name).toBe('Weapon Focus (Katana)');
  const result = sheet(samurai());
  const katana = result.equipment.weapons.find(({ name }) => name === 'Katana');
  const longsword = result.equipment.weapons.find(({ name }) => name === 'Longsword');
  expect(katana?.hit).toBe(5);
  expect(longsword?.hit).toBe(4);
});
