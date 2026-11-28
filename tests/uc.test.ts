import { expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { loadSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type TableSession } from '../src/engine/character';
import { firstPrerequisite, prerequisiteReason, type RuleContext } from '../src/engine/prerequisites';
import { evaluateAdvancement } from '../src/engine/progression';
import { endEncounter, rest, startEncounter, toggleStateIds } from '../src/engine/session';
import { inventory, worn } from './seeds';

const book = 'Pathfinder RPG Ultimate Combat';
const advance = (classId: string, picks: CharacterChoices['picks'] = {}, skillRanks: Record<string, number> = {}) => ({
  classId, hitDieResult: 5, skillRanks, picks, replacements: [],
});
const character = (classId: string, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, classId, raceId: 'human',
  alignment: 'Lawful Good', deityId: 'iomedae', favoredClassIds: [classId],
  baseScores: { str: 12, dex: 15, con: 12, int: 10, wis: 15, cha: 8 }, ...extra,
});
const monk = character('monk', {
  picks: {
    'monk-bonus-feat:monk:1': ['monk-bonus-feat-dodge'],
    'human-bonus': ['snapping-turtle-style'], 'favored-benefit': ['favored-hp'],
  },
  advancement: [advance('fighter', { 'fighter-bonus:fighter:1': ['crane-style'] })],
  session: emptySession(),
});
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const featRules = (id: string) => coreCatalog.feats.find((feat) => feat.id === id)!.prerequisites;
const reason = (id: string, kind: string, context: RuleContext) =>
  prerequisiteReason(coreCatalog, featRules(id).find((rule) => rule.kind === kind)!, context);
const slots = (result: ReturnType<typeof sheet>) => result.choiceGroups.flatMap(({ slots }) => slots);
const styleIds = (result: ReturnType<typeof sheet>) => result.states.filter(({ active }) => active).map(({ id }) => id);

it('bundles UC by default and removes its options when disabled', () => {
  expect(coreCatalog.manifests).toContainEqual(expect.objectContaining({ id: 'uc', book }));
  const choices = { ...monk, disabledSources: ['uc'], activeStates: ['snapping-turtle-style'] };
  const catalog = characterCatalog(coreCatalog, choices);
  for (const [kind, entries] of [
    ['feats', catalog.feats], ['spells', catalog.spells], ['features', catalog.features], ['choice-options', catalog.choiceOptions],
  ] as const) {
    expect(entries.some(({ id }) => coreCatalog.sourceByKind[kind][id] === book)).toBe(false);
  }
  const result = sheet(choices);
  expect(result.states.map(({ id }) => id)).not.toContain('snapping-turtle-style');
  expect(result.stats.ac).toBe(sheet({ ...choices, activeStates: [] }).stats.ac);
  for (const name of ['Crane Style', 'Snapping Turtle Style']) {
    expect(result.issues.map(({ message }) => message)).toContainEqual(expect.stringContaining(`${name} comes from ${book}, which is turned off`));
  }
  const inquisitor = sheet(character('inquisitor', {
    disabledSources: ['uc'], picks: { 'spells:inquisitor:1:1': ['litany-of-sloth'] },
  }));
  expect(inquisitor.issues).toContainEqual(expect.objectContaining({
    field: 'choice:spells:inquisitor:1:1:0',
    message: expect.stringContaining(`Litany of Sloth comes from ${book}, which is turned off`),
  }));
});

it('reports a prepared UC spell as an open action while its source is off', () => {
  const choices = character('cleric', {
    spells: { favorites: [], classes: { cleric: { prepared: [{ spellId: 'abundant-ammunition', slotLevel: 1, slot: 'regular' }], saved: [] } } },
  });
  const message = expect.stringContaining(`Abundant Ammunition comes from ${book}, which is turned off`);
  expect(sheet(choices).issues).not.toContainEqual(expect.objectContaining({ message }));
  expect(sheet({ ...choices, disabledSources: ['uc'] }).issues).toContainEqual(expect.objectContaining({
    field: 'spells:cleric:1', message,
  }));
});

it.each([
  ['crane-style', { bab: 0, classLevels: new Map([['wizard', 1]]) }, 'Requires base attack bonus +2 or Monk level 1.'],
  ['crane-style', { bab: 0, classLevels: new Map([['monk', 1]]) }, undefined],
  ['crane-style', { bab: 2, classLevels: new Map([['fighter', 2]]) }, undefined],
  ['moonlight-stalker', { raceId: 'human' }, 'Requires the darkvision racial trait or the low-light vision racial trait.'],
  ['moonlight-stalker', { raceId: 'elf', features: new Set(['elf-low-light-vision']) }, undefined],
  ['kirin-style', {}, 'Requires 1 rank in Knowledge (dungeoneering, local, nature, planes or religion).'],
  ['kirin-style', { skillRanks: { 'knowledge-local': 1 } }, undefined],
  ['field-repair', {}, 'Requires 4 ranks in a Craft skill.'],
  ['field-repair', { skillRanks: { 'craft-traps': 4 } }, undefined],
] satisfies [string, RuleContext, string | undefined][])('checks alternative prerequisites for %s', (id, context, expected) => {
  expect(reason(id, 'any-of', context)).toBe(expected);
});

it.each([
  ['combat-style-master', 'feat-count', ['crane-style'], 'Requires 2 style feats.'],
  ['combat-style-master', 'feat-count', ['crane-style', 'tiger-style'], undefined],
  ['enfilading-fire', 'feat-count', [], 'Requires 1 other teamwork feat.'],
  ['enfilading-fire', 'feat-count', ['outflank'], undefined],
  ['master-combat-performer', 'any-of', ['performing-combatant'], undefined],
  ['master-combat-performer', 'any-of', ['dramatic-display', 'mocking-dance', 'savage-display'], undefined],
] satisfies [string, string, string[], string | undefined][])('checks feat counts for %s', (id, kind, feats, expected) => {
  expect(reason(id, kind, { feats: new Set(feats) })).toBe(expected);
});

it('checks race and retained racial traits', () => {
  expect(reason('earth-child-style', 'races', { raceId: 'halfling' })).toBe('Requires Dwarf or Gnome as your race.');
  const gnome = sheet(character('fighter', {
    raceId: 'gnome', baseScores: { ...monk.baseScores, cha: 15 }, skillRanks: { 'knowledge-arcana': 1 },
    picks: { 'apg-gnome-alternate-traits': ['apg-gnome-magical-linguist'] },
  }));
  expect(slots(gnome).find(({ id }) => id === 'level-one')?.options.find(({ id }) => id === 'haunted-gnome')?.reason)
    .toBe('Requires the gnome magic racial trait.');
});

it('applies Sea Legs to Acrobatics, Climb and Swim', () => {
  const ranks = { 'profession-sailor': 1 };
  const baseChoices = character('fighter', {
    skillRanks: ranks, advancement: Array.from({ length: 4 }, () => advance('fighter', {}, ranks)),
  });
  const result = sheet({ ...baseChoices, advancement: [
    ...baseChoices.advancement.slice(0, 3), advance('fighter', { 'level-feat:character:5': ['sea-legs'] }, ranks),
  ] });
  const base = sheet(baseChoices);
  for (const id of ['acrobatics', 'climb', 'swim']) {
    expect(result.skills.find((skill) => skill.id === id)?.total).toBe(base.skills.find((skill) => skill.id === id)!.total! + 2);
  }
});

it('shows the Snake Sidewind situational bonuses', () => {
  const ranks = { acrobatics: 1, 'sense-motive': 1 };
  const result = sheet(character('monk', {
    skillRanks: ranks,
    advancement: [
      advance('monk', {}, ranks), advance('monk', { 'level-feat:character:3': ['snake-style'] }, ranks),
      advance('monk', {}, ranks), advance('monk', {}, ranks),
      advance('monk', { 'monk-bonus-feat:monk:6': ['monk-bonus-feat-dodge'] }, ranks),
      advance('monk', { 'level-feat:character:7': ['snake-sidewind'] }),
    ],
  }));
  for (const [target, vs] of [['cmd', 'trip'], ['skill:acrobatics', 'to avoid being knocked prone'], ['saves', 'to avoid being knocked prone']]) {
    expect(result.conditionals).toContainEqual(expect.objectContaining({ target, vs, value: 4 }));
  }
});

it('stacks Earth Child Style with defensive training', () => {
  const choices = character('monk', {
    raceId: 'dwarf', skillRanks: { acrobatics: 1 },
    advancement: [advance('monk', {}, { acrobatics: 1 }), advance('monk', { 'level-feat:character:3': ['earth-child-style'] }, { acrobatics: 1 })],
  });
  const value = (result: ReturnType<typeof sheet>) => result.conditionals.find(({ target, vs }) =>
    target === 'ac' && vs === 'monsters of the giant subtype')?.value;
  expect(value(sheet(choices))).toBe(4);
  expect(value(sheet({ ...choices, activeStates: ['earth-child-style'] }))).toBe(6);
});

it('applies the Crane Style attack adjustment and gates its AC on both style and combat option', () => {
  const evaluate = (activeStates: string[] = [], options: TableSession['options'] = {}, choices = monk) =>
    sheet({ ...choices, activeStates, session: { ...choices.session!, options } });
  const base = evaluate();
  expect(base.states.map(({ id }) => id)).toEqual(expect.arrayContaining(['crane-style', 'snapping-turtle-style']));
  const turtle = evaluate(['snapping-turtle-style']);
  expect(turtle.stats.ac).toBe(base.stats.ac! + 1);
  expect(turtle.progression.acParts).toContainEqual({ label: 'Snapping Turtle Style', value: 1 });
  const switched = toggleStateIds(turtle.states, ['snapping-turtle-style'], 'crane-style');
  expect(switched).toEqual({ active: ['crane-style'], note: 'Crane Style replaces Snapping Turtle Style' });
  expect(evaluate(switched.active).stats.ac).toBe(base.stats.ac);
  const defensive = { 'fighting-defensively': 'turn' } as const;
  const untrained = evaluate([], defensive, { ...monk, advancement: [advance('fighter')] });
  expect(untrained.stats.melee).toBe(base.stats.melee! - 4);
  expect(evaluate([], defensive).stats.melee).toBe(base.stats.melee! - 2);
  expect(evaluate(switched.active, defensive).stats.melee).toBe(base.stats.melee! - 2);
  expect(evaluate(switched.active, defensive).stats.ac).toBe(evaluate([], defensive).stats.ac! + 1);
  const totalDefense = { 'total-defense': 'turn' } as const;
  expect(evaluate(switched.active, totalDefense).stats.ac).toBe(evaluate([], totalDefense).stats.ac! + 1);
});

const fighter = character('fighter', {
  picks: { 'level-one': ['improved-unarmed-strike'], 'human-bonus': ['dodge'], 'fighter-bonus': ['snapping-turtle-style'] },
  advancement: [
    advance('fighter', { 'fighter-bonus:fighter:2': ['crane-style'] }),
    advance('fighter', { 'level-feat:character:3': ['tiger-style'] }),
    advance('fighter'),
    advance('fighter'),
    advance('fighter', { 'fighter-bonus:fighter:6': ['combat-style-master'] }),
  ],
});
const savedStyles = ['tiger-style', 'crane-style', 'snapping-turtle-style'];

it('keeps the most recent saved stances and replaces the oldest with Combat Style Master', () => {
  const withoutMaster = { ...fighter, advancement: fighter.advancement.slice(0, -1), activeStates: savedStyles };
  expect(styleIds(sheet(withoutMaster))).toEqual(['snapping-turtle-style']);
  expect(styleIds(sheet({ ...fighter, activeStates: savedStyles })).sort()).toEqual(['crane-style', 'snapping-turtle-style']);
  const active = savedStyles.slice(0, 2);
  const result = sheet({ ...fighter, activeStates: active });
  expect(styleIds(result).sort()).toEqual(['crane-style', 'tiger-style']);
  expect(toggleStateIds(result.states, active, 'snapping-turtle-style')).toEqual({
    active: ['crane-style', 'snapping-turtle-style'], note: 'Snapping Turtle Style replaces Tiger Style',
  });
});

it('ends styles at encounter end and on rest without spending uses', () => {
  const choices = { ...monk, activeStates: ['crane-style'], session: startEncounter(emptySession()) };
  expect(endEncounter(coreCatalog, choices, {}).choices.activeStates).toEqual([]);
  expect(rest(coreCatalog, choices, 0).activeStates).toEqual([]);
  expect(sheet(choices).features.find(({ id }) => id === 'crane-style')).toMatchObject({ name: 'Crane Style' });
  expect(sheet(choices).features.find(({ id }) => id === 'crane-style')?.usesMax).toBeUndefined();
});

it('uses the strongest shield bonus and prefers a worn shield on a tie', () => {
  const choices = character('fighter', {
    picks: { 'level-one': ['improved-unarmed-strike'], 'human-bonus': ['improved-grapple'], 'fighter-bonus': ['snapping-turtle-style'] },
    advancement: [
      advance('fighter'), advance('fighter', { 'level-feat:character:3': ['snapping-turtle-clutch'] }),
      advance('fighter'), advance('fighter', { 'level-feat:character:5': ['snapping-turtle-shell'] }),
    ],
  });
  const activeStates = ['snapping-turtle-style'];
  expect(sheet({ ...choices, activeStates }).stats.ac).toBe(sheet(choices).stats.ac! + 2);
  const shielded = { ...choices, inventory: inventory([worn('heavy-steel-shield')]) };
  const withStyle = sheet({ ...shielded, activeStates });
  expect(withStyle.stats.ac).toBe(sheet(shielded).stats.ac);
  expect(withStyle.progression.acParts).toEqual(sheet(shielded).progression.acParts);
});

it('adds two rounds of bane to Inquisitor 5', () => {
  const choices = character('inquisitor', {
    advancement: [
      advance('inquisitor'), advance('inquisitor'), advance('inquisitor'),
      advance('inquisitor', { 'level-feat:character:5': ['extra-bane'] }),
    ],
  });
  const uses = (result: ReturnType<typeof sheet>) => result.features.find(({ id }) => id === 'inquisitor-bane')?.usesMax;
  expect(uses(sheet(choices))).toBe(7);
  expect(uses(sheet({ ...choices, advancement: choices.advancement.map(({ picks, ...entry }) => ({ ...entry, picks: {} })) }))).toBe(5);
});

it('offers UC teamwork feats to inquisitors with their prerequisites', () => {
  const choices = character('inquisitor', { advancement: [advance('inquisitor')] });
  const third = evaluateAdvancement(coreCatalog, choices, sheet(choices), advance('inquisitor'));
  const options = third.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'inquisitor-teamwork-feat:inquisitor:3')!.options;
  expect(options.filter(({ id }) => coreCatalog.sourceByKind['choice-options'][id] === book)).toHaveLength(17);
  expect(options.find(({ id }) => id === 'inquisitor-teamwork-back-to-back')?.reason).toBe('Requires 3 ranks in Perception.');
  const charge = coreCatalog.choiceOptions.find(({ id }) => id === 'inquisitor-teamwork-coordinated-charge')!;
  expect(firstPrerequisite(coreCatalog, charge.prerequisites, { bab: 10 })).toBe('Requires 2 other teamwork feats.');
  const feats = new Set(['outflank', 'lookout']);
  expect(firstPrerequisite(coreCatalog, charge.prerequisites, { bab: 9, feats })).toBe('Requires base attack bonus +10.');
  expect(firstPrerequisite(coreCatalog, charge.prerequisites, { bab: 10, feats })).toBeUndefined();
});

it('lets a first-level inquisitor learn Litany of Sloth and loads its text', async () => {
  const choices = character('inquisitor', { picks: { 'spells:inquisitor:1:1': ['litany-of-sloth'] } });
  const selected = slots(sheet(choices)).find(({ id }) => id === 'spells:inquisitor:1:1');
  expect(selected?.options.find(({ id }) => id === 'litany-of-sloth')).toMatchObject({ name: 'Litany of Sloth' });
  expect(sheet(choices).progression.classHistory.find(({ id }) => id === 'inquisitor')?.casting?.learned.map(({ id }) => id)).toContain('litany-of-sloth');
  expect((await loadSpellTexts()).get('litany-of-sloth')?.description.join(' ')).toContain('attacks of opportunity');
});
