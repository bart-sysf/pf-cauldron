import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { combatSummary, evaluateAdvancement } from '../src/engine/progression';
import { inventory, worn } from './seeds';

const advance = (classId = 'cavalier', picks: Record<string, string[]> = {}) =>
  ({ classId, hitDieResult: 6, skillRanks: {}, picks, replacements: [] });

const cavalier = (level = 1, order = 'lion', extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId: 'cavalier',
  raceId: 'human', alignment: 'Lawful Good', favoredClassIds: ['cavalier'],
  baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 14 },
  picks: {
    'favored-benefit': ['favored-hp'], 'cavalier-order:cavalier:1': [`cavalier-order-${order}`],
    'cavalier-mount:cavalier:1': ['cavalier-mount-horse'],
  },
  advancement: Array.from({ length: level - 1 }, () => advance()),
  inventory: inventory([worn('longsword', 'main'), worn('dagger', 'main')]),
  ...extra,
});
const evaluate = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const combat = (choices: CharacterChoices) => combatSummary(characterCatalog(coreCatalog, choices), choices, evaluate(choices).progression);
const sheet = (level = 1, order = 'lion', extra?: Partial<CharacterChoices>) => evaluate(cavalier(level, order, extra));
const options = (result: ReturnType<typeof sheet>, id: string) =>
  result.choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id)?.options;
const feature = (result: ReturnType<typeof sheet>, name: string) => result.features.find((entry) => entry.name === name);
const challenging = { activeStates: ['challenge'] };
const againstTarget = 'against your challenge target';

it('loads the APG class in name order with full BAB and good Fortitude', () => {
  const classes = coreCatalog.classes.map(({ name }) => name);
  expect(classes.slice(classes.indexOf('Bard'), classes.indexOf('Bard') + 3)).toEqual(['Bard', 'Cavalier', 'Cleric']);
  expect(coreCatalog.sourceIdByKind.classes.cavalier).toBe('apg');
  const first = sheet();
  expect(first.characterClass).toMatchObject({ hitDie: 10, skillRanks: 4 });
  expect(first.skills.find(({ id }) => id === 'ride')?.classSkill).toBe(true);
  expect(first.proficiencies.has('tower-shields')).toBe(false);
  expect(first.proficiencies.has('heavy-armor')).toBe(true);
  expect(first.stats).toMatchObject({ bab: 1, fort: 4, ref: 1, will: 0 });
  expect(sheet(20).stats.bab).toBe(20);
});

it('rejects advancement from cavalier into samurai', () => {
  const choices = cavalier(2);
  expect(evaluateAdvancement(coreCatalog, choices, evaluate(choices), advance('samurai')).issues).toContainEqual({
    field: 'class', message: "A character can't have levels in both Cavalier and Samurai.",
  });
});

it('removes the cavalier and its options with APG off and UC options with UC off', () => {
  const choices = cavalier(1, 'lion', { disabledSources: ['apg'] });
  const disabled = characterCatalog(coreCatalog, choices);
  expect(disabled.classes.some(({ id }) => id === 'cavalier')).toBe(false);
  expect(disabled.feats.some(({ id }) => id === 'practiced-tactician')).toBe(false);
  expect(evaluate(choices).issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Cavalier.*turned off/));
  const withoutUc = sheet(1, 'lion', { disabledSources: ['uc', 'ui', 'uw'] });
  expect(options(withoutUc, 'cavalier-order:cavalier:1')).toHaveLength(6);
  expect(options(withoutUc, 'cavalier-teamwork-feat:cavalier:1')).toHaveLength(12);
  const withoutUcOrUm = sheet(1, 'lion', { disabledSources: ['uc', 'um', 'ui', 'uw'] });
  expect(options(withoutUcOrUm, 'cavalier-teamwork-feat:cavalier:1')).toHaveLength(11);
});

it.each([[1, 1], [4, 2], [19, 7]])('scales Challenge at level %i', (level, uses) => {
  expect(feature(sheet(level), 'Challenge')).toMatchObject({
    usesMax: uses, values: expect.arrayContaining([expect.objectContaining({ label: 'Extra damage', text: `+${level} on melee damage against the target` })]),
  });
});

it.each([[1, 1, 3], [2, 1, 4], [5, 2, 5], [20, 5, 13]])(
  'scales Tactician at level %i', (level, uses, duration) => {
    expect(feature(sheet(level), 'Tactician')).toMatchObject({ usesMax: uses, values: expect.arrayContaining([
      expect.objectContaining({ label: 'Duration', text: expect.stringMatching(new RegExp(`^${duration}\\b`)) }),
    ]) });
  },
);

it.each([[5, 2, 1], [10, 3, 2], [20, 5, 4]])('scales Banner at level %i', (level, fear, chargeBonus) => {
  expect(feature(sheet(level), 'Banner')?.values.map(({ text }) => text)).toEqual([`+${fear} morale`, `+${chargeBonus} morale`]);
});

it('applies Banner, Greater banner and Expert trainer bonuses to the sheet', () => {
  const banner = sheet(5);
  expect(banner.conditionals).toContainEqual(expect.objectContaining({ target: 'saves', value: 2, vs: 'against fear' }));
  expect(sword(sheet(5, 'lion', charge(false)))?.hit).toBe(sword(banner)!.hit + 3);
  expect(sheet(4).conditionals).toContainEqual(expect.objectContaining({ target: 'skill:handle-animal', value: 2, vs: 'with your mount' }));
  expect(sheet(14).conditionals).toContainEqual(expect.objectContaining({ value: 2, vs: 'against charm and compulsion' }));
});

it('offers eight orders and applies the Lion and Cockatrice class skills', () => {
  expect(options(sheet(), 'cavalier-order:cavalier:1')?.map(({ name }) => name)).toEqual([
    'Order of the Cockatrice', 'Order of the Dragon', 'Order of the Lion', 'Order of the Shield',
    'Order of the Star', 'Order of the Sword', 'Order of the Warrior', 'Ronin',
  ]);
  expect(feature(sheet(), 'Order skills')?.group).toBe('Order of the Lion');
  expect(sheet().skills.find(({ id }) => id === 'knowledge-nobility')?.unavailable).toBe(false);
  for (const skill of ['knowledge-local', 'knowledge-nobility']) {
    expect(sheet().skills.find(({ id }) => id === skill)).toMatchObject({ classSkill: true });
  }
  expect(sheet().conditionals).toContainEqual(expect.objectContaining({ target: 'skill:knowledge-nobility', value: 1, vs: 'about your sovereign' }));
  const skills = sheet(1, 'cockatrice').skills.filter(({ id }) => id === 'appraise' || id.startsWith('perform-'));
  expect(skills.length).toBeGreaterThan(1);
  expect(skills.every(({ classSkill }) => classSkill)).toBe(true);
  expect(feature(sheet(8, 'star'), 'For the faith')?.usesMax).toBe(1);
  expect(feature(sheet(20, 'star'), 'For the faith')?.usesMax).toBe(4);
});

it('grants Stand Still and offers Mounted mastery only to the Sword', () => {
  expect(sheet(8, 'shield').progression.ownedFeatIds.has('stand-still')).toBe(true);
  const id = 'cavalier-mounted-mastery:cavalier:8';
  const mastery = (order: string) => {
    const choices = cavalier(7, order);
    return evaluateAdvancement(coreCatalog, choices, evaluate(choices), advance())
      .groups.flatMap(({ slots }) => slots).find((slot) => slot.id === id)?.options;
  };
  expect(mastery('sword')?.map(({ name }) => name)).toEqual([
    'Mounted Combat', 'Ride-By Attack', 'Skill Focus (Ride)', 'Spirited Charge', 'Trample', 'Unseat',
  ]);
  expect(mastery('lion')).toBeUndefined();
});

it('adds only melee damage while challenging and combines the Lion AC bonuses', () => {
  const base = combat(cavalier());
  const lion = combat(cavalier(1, 'lion', challenging));
  const sword = (result: typeof lion) => result.equipment.weapons.find(({ name }) => name === 'Longsword');
  expect(base.stats.ac).toBe(11);
  expect(lion.stats.ac).toBe(9);
  expect(sword(base)).toMatchObject({ hit: 4, damage: '1d8+3' });
  expect(sword(lion)).toMatchObject({
    hit: 4, damage: '1d8+4', breakdown: { damage: expect.arrayContaining([{ label: 'Challenge', value: 1 }]) },
  });
  expect(base.conditionals.some(({ vs }) => vs === againstTarget)).toBe(false);
  expect(lion.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', value: 3, vs: againstTarget }));
  expect(sheet(4, 'lion', challenging).conditionals).toContainEqual(expect.objectContaining({ target: 'ac', value: 4, vs: againstTarget }));
  const ranged = (result: typeof lion) => result.equipment.weapons.find(({ kind }) => kind === 'thrown');
  expect(ranged(base)).toBeDefined();
  expect(ranged(lion)?.damage).toBe(ranged(base)?.damage);
});

it('applies the Star, Warrior and Cockatrice order bonuses only while challenging', () => {
  const star = sheet(1, 'star', challenging);
  for (const save of ['fort', 'ref', 'will'] as const) expect(star.stats[save]).toBe(sheet(1, 'star').stats[save]! + 1);
  for (const [level, value] of [[1, 1], [4, 2]]) {
    expect(sheet(level, 'warrior', challenging).defenses.map(({ label }) => label)).toContain(`DR ${value}/— ${againstTarget}`);
    expect(sheet(level, 'warrior').defenses).toHaveLength(0);
  }
  expect(sheet(1, 'cockatrice', challenging).conditionals).toContainEqual(expect.objectContaining({
    target: 'melee-damage', value: 1, vs: `${againstTarget} when you alone threaten it`,
  }));
});

const charge = (mounted: boolean) => ({
  session: { ...emptySession(), options: { charge: 'turn' as const }, ...(mounted ? { mounted: { mount: 'companion' as const } } : {}) },
});
const sword = (result: Pick<ReturnType<typeof sheet>, 'equipment'>) => result.equipment.weapons.find(({ name }) => name === 'Longsword');

it('improves charge attack and AC only when mounted', () => {
  const base = sheet(3);
  const foot = sheet(3, 'lion', charge(false));
  const mounted = sheet(3, 'lion', charge(true));
  expect(sword(foot)?.hit).toBe(sword(base)!.hit + 2);
  expect(sword(mounted)?.hit).toBe(sword(base)!.hit + 4);
  expect(foot.stats.ac).toBe(base.stats.ac! - 2);
  expect(mounted.stats.ac).toBe(base.stats.ac);
  expect(sheet(8, 'sword', charge(true)).stats.ac).toBe(sheet(8, 'sword').stats.ac! + 4);
});

it.each([false, true])('doubles the melee threat range with Improved Critical selected: %s', (improved) => {
  const choices = cavalier(11, 'lion', charge(true));
  if (improved) choices.advancement[9].picks['level-feat:character:11'] = ['improved-critical-longsword'];
  const result = evaluate(choices);
  expect(result.progression.ownedFeatIds.has('improved-critical-longsword')).toBe(improved);
  const mounted = combatSummary(coreCatalog, choices, result.progression);
  expect(sword(mounted)?.critical).toBe('17–20/×2');
});

it.each([['longsword', 'main', 2], ['lance', 'two-handed', 3]] as const)(
  'multiplies %s damage on a mounted charge at level 20', (weapon, grip, multiplier) => {
    const choices = cavalier(20, 'lion', { ...charge(true), inventory: inventory([worn(weapon, grip)]) });
    expect(combat(choices).equipment.weapons[0]?.notes).toContain(`Mounted charge: ×${multiplier} damage`);
  },
);

it('enforces mount race and level requirements', () => {
  const mounts = (result: ReturnType<typeof sheet>) => options(result, 'cavalier-mount:cavalier:1');
  expect(mounts(sheet())).toHaveLength(6);
  expect(mounts(sheet())?.find(({ name }) => name === 'Pony')?.reason).toBe('Requires Gnome or Halfling as your race.');
  const small = mounts(sheet(1, 'lion', { raceId: 'halfling' }));
  expect(small?.find(({ name }) => name === 'Camel')?.reason).toBe('Requires Dwarf, Elf, Half-Elf, Half-Orc or Human as your race.');
  expect(small?.find(({ name }) => name === 'Dog')?.reason).toBe('Requires Cavalier level 4.');
  const fourth = mounts(sheet(4, 'lion', { raceId: 'halfling' }));
  expect(fourth?.find(({ name }) => name === 'Dog')).toMatchObject({ reason: undefined });
  expect(fourth?.find(({ name }) => name === 'Boar')).toMatchObject({ reason: undefined });
});

it('offers 29 teamwork options, adds Practiced Tactician uses and offers favored class benefits', () => {
  const team = options(sheet(1, 'lion', { disabledSources: ['ui', 'uw'] }), 'cavalier-teamwork-feat:cavalier:1');
  expect(team).toHaveLength(29);
  expect(team?.find(({ name }) => name === 'Outflank')?.reason).toBe('Requires base attack bonus +4.');
  const choices = cavalier();
  choices.picks['level-one'] = ['practiced-tactician'];
  expect(feature(evaluate(choices), 'Tactician')?.usesMax).toBe(2);
  expect(options(sheet(), 'favored-benefit')).toContainEqual(expect.objectContaining({ id: 'apg-favored-human-cavalier' }));
  expect(options(sheet(1, 'lion', { raceId: 'elf' }), 'favored-benefit')).toContainEqual(expect.objectContaining({ id: 'apg-favored-elf-cavalier' }));
});

it.each(['cavalier', 'samurai'])('offers only combat feats in the %s bonus feat slot', (classId) => {
  const choices = cavalier(5, 'lion', {
    classId, favoredClassIds: [classId], advancement: Array.from({ length: 4 }, () => advance(classId)),
  });
  const sixth = evaluateAdvancement(coreCatalog, choices, evaluate(choices), advance(classId));
  const bonus = sixth.groups.flatMap(({ slots }) => slots).find(({ id }) => id === `${classId}-bonus-feat:${classId}:6`);
  expect(bonus?.options.some(({ id }) => id === 'weapon-focus-katana')).toBe(true);
  expect(bonus?.options.some(({ id }) => id === 'toughness')).toBe(false);
});
