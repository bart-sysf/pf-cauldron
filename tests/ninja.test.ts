import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { startingGold } from '../src/engine/inventory';
import { evaluateAdvancement } from '../src/engine/progression';
import { kiActions, kiCounter, spendKi, spendKiAction } from '../src/engine/ki';
import { rest, spendUse } from '../src/engine/session';
import { entry, coreCatalog, withSession } from './seeds';

function ninja(level: number, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'ninja', alignment: 'Lawful Neutral', disabledSources: [],
    favoredClassIds: ['ninja'],
    baseScores: { str: 10, dex: 14, con: 12, int: 14, wis: 12, cha: 16 },
    picks: { 'human-adjustment': ['racial-con'], 'favored-benefit': ['favored-hp'] },
    advancement: Array.from({ length: level - 1 }, () => entry('ninja')),
    ...extra,
  };
}
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);

test('loads Ultimate Combat Ninja with twenty levels', () => {
  const cls = coreCatalog.classes.find(({ id }) => id === 'ninja');
  expect(cls).toMatchObject({ name: 'Ninja', alternateOf: 'rogue', hitDie: 8, skillRanks: 8 });
  expect(cls?.progression?.levels).toHaveLength(20);
  expect(coreCatalog.sourceIdByKind.classes.ninja).toBe('uc');
  expect(startingGold(coreCatalog, 'ninja')).toEqual({ dice: 4, averageCp: 14000 });
});

test('grants level-one features and the complete medium BAB and good Reflex progression', () => {
  const first = sheet(ninja(1));
  expect(first.baseSaves).toEqual({ fort: 0, ref: 2, will: 0 });
  expect(first.progression.iterativeAttacks).toEqual([0]);
  expect(first.features.map(({ id }) => id)).toEqual(expect.arrayContaining(['ninja-poison-use', 'ninja-sneak-attack']));
  const twentieth = sheet(ninja(20));
  expect(twentieth.baseSaves).toEqual({ fort: 6, ref: 12, will: 6 });
  expect(twentieth.progression.iterativeAttacks).toEqual([15, 10, 5]);
  expect(twentieth.features).toContainEqual(expect.objectContaining({ id: 'ninja-hidden-master' }));
  expect(twentieth.features.find(({ id }) => id === 'ninja-sneak-attack')?.values)
    .toContainEqual(expect.objectContaining({ label: 'Extra damage', text: expect.stringContaining('10d6') }));
});

test('loads 42 direct tricks and 17 borrowed Rogue talents', () => {
  const options = coreCatalog.choiceOptions.filter(({ grantId }) => grantId === 'ninja-trick');
  expect(options.filter(({ id }) => id.startsWith('ninja-trick-'))).toHaveLength(42);
  expect(options.filter(({ id }) => id.startsWith('ninja-rogue-talent-'))).toHaveLength(17);
});

const trickPick = (level: number, id: string) => entry('ninja', { [`ninja-trick:ninja:${level}`]: [id] });
const vanishing = trickPick(2, 'ninja-trick-vanishing-trick');
const chosen = (totalLevel: number, ability: 'wis' | 'cha') =>
  ({ [`shared-ki-ability:character:${totalLevel}`]: [`shared-ki-ability-${ability}`] });
const lastLevel = (choices: CharacterChoices) => {
  const prior = { ...choices, advancement: choices.advancement.slice(0, -1) };
  return evaluateAdvancement(characterCatalog(coreCatalog, choices), prior, sheet(prior), choices.advancement.at(-1)!);
};
const slot = (choices: CharacterChoices, id: string) => lastLevel(choices).groups.flatMap(({ slots }) => slots).find((candidate) => candidate.id === id);
const trick = (choices: CharacterChoices, level: number, suffix: string) =>
  slot(choices, `ninja-trick:ninja:${level}`)?.options.find(({ id }) => id === `ninja-trick-${suffix}`);

test.each([['rogue', 'ninja'], ['ninja', 'rogue']])('rejects adding %s to %s, including during save replay', (added, first) => {
  const choices = ninja(1, { classId: first, advancement: [entry(added), entry('fighter')] });
  const result = sheet(choices);
  expect(result.progression.classHistory.map(({ id }) => id)).toEqual([first, 'fighter']);
  expect(result.mechanicalIssues.some(({ message }) => message.includes("can't have levels in both Rogue and Ninja"))).toBe(true);
  expect(lastLevel({ ...choices, advancement: [entry(added)] }).issues)
    .toContainEqual(expect.objectContaining({ field: 'class' }));
});

test('enforces trick tiers, requirements, granted feats and one choice per level', () => {
  const second = ninja(2);
  expect(slot(second, 'ninja-trick:ninja:2')?.allowed).toBe(1);
  expect(trick(second, 2, 'evasion')?.reason).toMatch(/Ninja level 10/i);
  expect(trick(second, 2, 'poison-bomb')?.reason).toMatch(/smoke bomb/i);
  expect(trick(second, 2, 'deflect-arrows')?.reason).toMatch(/improved unarmed strike/i);
  const fourth = ninja(4, {
    advancement: [trickPick(2, 'ninja-trick-unarmed-combat-training'), entry('ninja'), trickPick(4, 'ninja-trick-deflect-arrows')],
  });
  const feats = sheet(fourth).progression.ownedFeatIds;
  expect(feats.has('improved-unarmed-strike')).toBe(true);
  expect(feats.has('deflect-arrows')).toBe(true);
  expect(slot(ninja(10), 'ninja-trick:ninja:10')?.allowed).toBe(1);
  expect(trick(ninja(10), 10, 'evasion')?.reason).toBeUndefined();
});

test('requires a valid weapon focus child and retains rejected child picks', () => {
  const withParent = ninja(2, { advancement: [trickPick(2, 'ninja-trick-weapon-training')] });
  const child = 'ninja-weapon-training:ninja:2';
  expect(lastLevel(withParent).issues).toContainEqual(expect.objectContaining({ field: `choice:${child}` }));
  const focus = 'weapon-focus-short-sword';
  const picks = { ...withParent.advancement[0].picks, [child]: [focus] };
  expect(sheet({ ...withParent, advancement: [entry('ninja', picks)] }).progression.ownedFeatIds.has(focus)).toBe(true);
  expect(slot({ ...withParent, advancement: [entry('ninja', { ...picks, 'ninja-trick:ninja:2': ['ninja-trick-evasion'] })] }, child))
    .toBeUndefined();
});

test('replays borrowed Minor Magic, Major Magic and distinct Skill Mastery picks', () => {
  const choices = ninja(10);
  choices.advancement[0] = entry('ninja', {
    'ninja-trick:ninja:2': ['ninja-rogue-talent-minor-magic'], 'ninja-minor-magic:ninja:2': ['ninja-minor-magic-detect-magic'],
  });
  choices.advancement[2] = entry('ninja', {
    'ninja-trick:ninja:4': ['ninja-rogue-talent-major-magic'], 'ninja-major-magic:ninja:4': ['ninja-major-magic-mage-armor'],
  });
  choices.advancement[8] = entry('ninja', {
    'ninja-trick:ninja:10': ['ninja-rogue-talent-skill-mastery'],
    'ninja-skill-mastery:ninja:10': ['ninja-skill-mastery-stealth'],
  });
  const result = sheet(choices);
  expect(result.progression.ownedFeatureIds.has('rogue-talent-major-magic')).toBe(true);
  expect(result.progression.selectedFeatures).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'ninja-minor-magic-detect-magic', name: 'Detect Magic' }),
    expect.objectContaining({ id: 'ninja-major-magic-mage-armor', name: 'Mage Armor' }),
    expect.objectContaining({ id: 'ninja-skill-mastery-stealth', name: 'Stealth' }),
  ]));
  expect(slot(choices, 'ninja-skill-mastery:ninja:10')?.allowed).toBe(5);
  expect(result.progression.classHistory[0].casting).toBeUndefined();
});

test.each([['rogue', 2, 4], ['investigator', 3, 5]] as const)('preserves %s Minor and Major Magic keys', (id, minor, major) => {
  const prefix = id === 'rogue' ? 'rogue-talent' : 'investigator-rogue-talent';
  const choices = ninja(1, { classId: id, advancement: Array.from({ length: major - 1 }, () => entry(id)) });
  choices.advancement[minor - 2] = entry(id, {
    [`${id}-talent:${id}:${minor}`]: [`${prefix}-minor-magic`],
    [`${id}-minor-magic:${id}:${minor}`]: [`${id}-minor-magic-detect-magic`],
  });
  choices.advancement[major - 2] = entry(id, {
    [`${id}-talent:${id}:${major}`]: [`${prefix}-major-magic`],
    [`${id}-major-magic:${id}:${major}`]: [`${id}-major-magic-mage-armor`],
  });
  const owned = sheet(choices).progression.ownedFeatureIds;
  expect(owned.has(`${id}-minor-magic-detect-magic`)).toBe(true);
  expect(owned.has(`${id}-major-magic-mage-armor`)).toBe(true);
});

test('preserves Rogue Skill Mastery keys after extracting the shared builder', () => {
  const choices = ninja(1, { classId: 'rogue', advancement: Array.from({ length: 9 }, () => entry('rogue')) });
  choices.advancement[8] = entry('rogue', {
    'rogue-talent:rogue:10': ['rogue-talent-skill-mastery'],
    'rogue-skill-mastery:rogue:10': ['rogue-skill-mastery-stealth'],
  });
  expect(sheet(choices).progression.selectedFeatures).toContainEqual(
    expect.objectContaining({ id: 'rogue-skill-mastery-stealth', name: 'Stealth', note: 'Skill Mastery' }),
  );
});

test('adds both Deadly Range picks and shows the Ninja six No Trace effects', () => {
  const choices = ninja(6);
  choices.advancement[0] = trickPick(2, 'ninja-trick-deadly-range');
  choices.advancement[2] = trickPick(4, 'ninja-trick-deadly-range');
  const result = sheet(choices);
  expect(result.features.find(({ id }) => id === 'ninja-sneak-attack')?.values)
    .toContainEqual({ label: 'Ranged limit', text: '50 ft' });
  expect(result.features.find(({ id }) => id === 'ninja-no-trace')?.values).toContainEqual({ label: 'Track DC', text: '+2' });
  expect(result.skills.find(({ id }) => id === 'disguise')?.total).toBe(5);
  expect(result.conditionals).toContainEqual(expect.objectContaining({ target: 'skill:stealth', value: 2, bonusType: 'insight' }));
});

test('combines uncanny dodge from two eligible classes', () => {
  const choices = ninja(4);
  choices.advancement.push(entry('barbarian'), entry('barbarian'));
  expect(sheet({ ...choices, alignment: 'Neutral' }).features).toContainEqual(expect.objectContaining({
    id: 'multiclass-improved-uncanny-dodge',
    values: expect.arrayContaining([{ label: 'Flanked by', text: 'Rogue or Ninja level 10 or higher' }]),
  }));
});

const ninjaMonk = (ability?: 'wis' | 'cha') => ninja(1, {
  advancement: [vanishing, entry('ninja'), entry('monk'), entry('monk'), entry('monk'), entry('monk', ability ? chosen(7, ability) : {})],
});
const monkNinja = () => ninja(1, {
  classId: 'monk', favoredClassIds: ['monk'],
  advancement: [entry('monk'), entry('monk'), entry('monk'), entry('ninja'),
    entry('ninja', { ...vanishing.picks, ...chosen(6, 'cha') })],
});

test('requires the shared choice on the second unlock in both orders', () => {
  const draft = ninjaMonk();
  expect(slot(draft, 'shared-ki-ability:character:7')?.allowed).toBe(1);
  expect(lastLevel(draft).issues).toContainEqual(expect.objectContaining({ field: 'choice:shared-ki-ability:character:7' }));
  expect(sheet(draft).progression.ki).toBeUndefined();

  const monkFirst = monkNinja();
  expect(slot(monkFirst, 'shared-ki-ability:character:6')?.selected[0]?.effective).toBe(true);
  expect(sheet(monkFirst).progression.ki).toMatchObject({ ability: 'cha', maximum: 6, ninjaLevel: 2, monkLevel: 4 });
  const monkFifth = ninjaMonk('cha');
  monkFifth.advancement.push(entry('monk'));
  expect(slot(monkFifth, 'shared-ki-ability:character:8')).toBeUndefined();
  expect(sheet(monkFifth).progression.ki?.maximum).toBe(7);
  expect(sheet(ninjaMonk('wis')).progression.ki?.maximum).toBe(4);
});

test('counts two effective Extra Ki feats for Ninja without changing the saved key', () => {
  const choices = ninja(5);
  choices.advancement[0] = vanishing;
  choices.advancement[1].picks['level-feat:character:3'] = ['extra-ki'];
  choices.advancement[3].picks['level-feat:character:5'] = ['extra-ki'];
  expect(sheet(choices).progression.ki).toMatchObject({ maximum: 9, left: 9, ability: 'cha' });
});

test('uses the original Monk spend through source changes and resets it with rest', () => {
  const choices = withSession(ninjaMonk('cha'), { spentUses: { [kiCounter]: 1 } });
  const result = sheet(choices);
  const pool = result.progression.ki!;
  expect(pool).toMatchObject({ maximum: 6, left: 5, ability: 'cha' });
  expect(result.features.filter(({ id, usesMax }) => [kiCounter, 'ninja-ki-pool'].includes(id) && usesMax !== undefined))
    .toMatchObject([{ id: 'ninja-ki-pool', usesMax: 6 }]);
  expect(kiActions(pool, result.progression.ownedFeatureIds).map(({ id }) => id)).toEqual(
    ['extra-strike', 'speed', 'stealth', 'vanishing-trick', 'manual'],
  );
  expect(spendKiAction(choices.session!, pool, result.progression.ownedFeatureIds, 'darkvision').ok).toBe(false);
  const outcome = spendKiAction(choices.session!, pool, result.progression.ownedFeatureIds, 'vanishing-trick');
  expect(outcome).toMatchObject({ ok: true, session: { spentUses: { [kiCounter]: 2 } } });
  if (!outcome.ok) throw new Error(outcome.message);
  expect(sheet({ ...choices, session: outcome.session }).progression.ki?.left).toBe(4);
  expect(sheet(choices).progression.ki?.left).toBe(5);
  expect(sheet(rest(coreCatalog, { ...choices, session: outcome.session }, 0)).progression.ki?.left).toBe(6);

  const off = { ...choices, disabledSources: ['uc'] };
  const withoutNinja = sheet(off);
  expect(withoutNinja.progression.ki).toMatchObject({ ninjaLevel: 0, left: 2, maximum: 3, ability: 'wis' });
  expect(withoutNinja.progression.ownedFeatureIds.has('ninja-trick-vanishing-trick')).toBe(false);
  expect(withoutNinja.mechanicalIssues.some(({ message }) => /Ultimate Combat.*turned off/i.test(message))).toBe(true);
  expect(sheet({ ...off, disabledSources: [] }).progression.ki).toEqual(pool);
});

test('preserves a Monk-only save and rejects nonpositive, noninteger and unaffordable spends', () => {
  const choices = monkNinja();
  choices.advancement = choices.advancement.slice(0, 3);
  const existing = spendUse(emptySession(), kiCounter, 1, 3);
  const pool = sheet({ ...choices, session: existing }).progression.ki!;
  expect(pool).toMatchObject({ maximum: 3, left: 2, ability: 'wis' });
  for (const cost of [-1, 0, 0.5]) expect(spendKi(existing, pool, cost).ok).toBe(false);
  const empty = spendUse(existing, kiCounter, 2, 3);
  expect(spendKi(empty, pool, 1)).toEqual({ ok: false, message: 'Not enough ki.' });
  expect(empty.spentUses[kiCounter]).toBe(3);
});

test('uses Ninja level and Charisma for a trick DC even with Wisdom-based shared ki', () => {
  const choices = ninjaMonk('wis');
  choices.advancement[0] = trickPick(2, 'ninja-trick-ki-charge');
  const result = sheet(choices);
  expect(result.progression.ki?.ability).toBe('wis');
  expect(result.features.find(({ id }) => id === 'ninja-power-ki-charge')?.dc).toBe(14);
});

test('allows another Skill Mastery choice but excludes skills already mastered', () => {
  const choices = ninja(12);
  choices.advancement[8] = entry('ninja', {
    'ninja-trick:ninja:10': ['ninja-rogue-talent-skill-mastery'],
    'ninja-skill-mastery:ninja:10': ['stealth', 'acrobatics', 'disguise', 'bluff', 'swim'].map((id) => `ninja-skill-mastery-${id}`),
  });
  choices.advancement[10] = trickPick(12, 'ninja-rogue-talent-skill-mastery');
  const mastery = slot(choices, 'ninja-skill-mastery:ninja:12');
  expect(mastery?.allowed).toBe(5);
  expect(mastery?.options.find(({ id }) => id === 'ninja-skill-mastery-stealth')?.reason).toMatch(/already selected/i);
  expect(mastery?.options.find(({ id }) => id === 'ninja-skill-mastery-perception')?.reason).toBeUndefined();
});
