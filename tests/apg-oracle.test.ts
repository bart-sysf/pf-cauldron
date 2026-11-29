import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { rest, useSlot } from '../src/engine/session';
import { componentStatus } from '../src/engine/spell-components';
import { inventory, worn } from './seeds';

const advance = (entry: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId: 'oracle', hitDieResult: 5, skillRanks: {}, picks: {}, replacements: [], ...entry });
function build(mystery: string, level: number): CharacterChoices {
  const choices: CharacterChoices = {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'oracle', favoredClassIds: ['oracle'],
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 18 },
    picks: {
      'oracle-mystery:oracle:1': [`oracle-mystery-${mystery}`],
      'oracle-curse:oracle:1': ['oracle-curse-haunted'],
      'oracle-energy:oracle:1': ['oracle-energy-cure'],
    },
    advancement: Array.from({ length: level - 1 }, () => advance()),
  };
  return choices;
}
const oracle = (mystery: string, level: number) => evaluateCharacter(coreCatalog, build(mystery, level));
const castingOf = (result: ReturnType<typeof oracle>, id = 'oracle') =>
  result.progression.classHistory.find((entry) => entry.id === id)?.casting;
const slotsOf = (result: ReturnType<typeof oracle>) => result.choiceGroups.flatMap(({ slots }) => slots);

it('offers the first-level Battle Oracle class and spell choices', () => {
  const result = oracle('battle', 1);
  const slots = result.choiceGroups.flatMap(({ slots }) => slots);
  expect(slots.map(({ id }) => id)).toEqual(expect.arrayContaining([
    'oracle-mystery:oracle:1', 'oracle-curse:oracle:1', 'oracle-energy:oracle:1', 'oracle-revelation:oracle:1',
  ]));
  expect(slots.find(({ id }) => id === 'spells:oracle:1:0')?.allowed).toBe(4);
  expect(slots.find(({ id }) => id === 'spells:oracle:1:1')?.allowed).toBe(2);
  expect(slots.find(({ id }) => id === 'spells:oracle:1:1')?.options.map(({ id }) => id)).not.toContain('cure-light-wounds');
  expect(result.progression.classHistory.find(({ id }) => id === 'oracle')?.casting?.slots[1])
    .toMatchObject({ level: 1, base: 3, bonus: 1 });
});

it('grants Heal, Mass to Life Oracle 16 at spell level eight without changing the Cleric list', () => {
  const casting = oracle('life', 16).progression.classHistory.find(({ id }) => id === 'oracle')?.casting;
  expect(casting).toMatchObject({
    spellLevels: { 'heal-mass': 8 },
    grantOrigins: { 'heal-mass': 'mystery' },
  });
  expect(coreCatalog.spells.find(({ id }) => id === 'heal-mass')?.levels.cleric).toBe(9);
});

it('grants Enlarge Person at Battle Oracle 2 and preserves Bless for the level 4 swap', () => {
  const choices = build('battle', 3);
  choices.picks['spells:oracle:1:1'] = ['bless'];
  const result = evaluateCharacter(coreCatalog, choices);
  expect(castingOf(result)?.granted.map(({ id }) => id)).toContain('enlarge-person');
  expect(castingOf(result)?.spellLevels?.['enlarge-person']).toBe(1);
  const fourth = evaluateAdvancement(coreCatalog, choices, result, advance({ abilityIncrease: 'cha' }));
  expect(fourth.replacementChoices).toMatchObject([{ previousId: 'bless', options: expect.arrayContaining(['bane']) }]);
  expect(fourth.preview.classHistory.find(({ id }) => id === 'oracle')?.casting?.spellLevels?.['fog-cloud']).toBe(2);
});

it('offers matching first Oracle choices when multiclassing and removes them with APG disabled', () => {
  const choices = { ...build('battle', 1), classId: 'fighter', picks: {} };
  const fighter = evaluateCharacter(coreCatalog, choices);
  const first = evaluateAdvancement(coreCatalog, choices, fighter, advance());
  const oracleSlots = first.groups.flatMap(({ slots }) => slots).filter(({ id }) => id.includes(':oracle:'));
  expect(oracleSlots.map(({ id }) => id)).toEqual(slotsOf(oracle('battle', 1)).filter(({ id }) => id.includes(':oracle:')).map(({ id }) => id));
  const saved = build('battle', 2);
  const disabled = characterCatalog(coreCatalog, { ...saved, disabledSources: ['apg'] });
  expect(evaluateCharacter(disabled, saved).issues.map(({ message }) => message)).toContainEqual(expect.stringMatching(/Oracle.*turned off/));
  expect(disabled.spellGrants.oracle).toEqual({});
  expect(castingOf(evaluateCharacter(characterCatalog(coreCatalog, saved), saved))?.grantOrigins?.['enlarge-person']).toBe('mystery');
});

it('supports two first-level Extra Revelation purchases and removes a dependent pick when the feat is removed', () => {
  const choices = build('battle', 1);
  Object.assign(choices.picks, {
    'level-one': ['extra-revelation'],
    'human-bonus': ['extra-revelation'],
    'oracle-revelation:oracle:1': ['oracle-revelation-battle-skill-at-arms'],
    'oracle-extra-revelation:character:1': ['oracle-revelation-battle-battlecry', 'oracle-revelation-battle-war-sight'],
  });
  const first = evaluateCharacter(coreCatalog, choices);
  expect(slotsOf(first).find(({ id }) => id === 'oracle-extra-revelation:character:1')?.allowed).toBe(2);
  expect(first.features.find(({ id }) => id === 'extra-revelation')?.summary).toContain('Taken 2 times');
  delete choices.picks['human-bonus'];
  const edited = evaluateCharacter(coreCatalog, choices);
  expect(slotsOf(edited).find(({ id }) => id === 'oracle-extra-revelation:character:1')?.selected[1]).toMatchObject({ effective: false });
  expect(edited.progression.ownedFeatureIds.has('oracle-revelation-battle-war-sight')).toBe(false);
});

it('grants a human Oracle a separate favored orison pick', () => {
  const choices = build('battle', 1);
  choices.picks['favored-benefit'] = ['apg-favored-human-oracle'];
  choices.picks['spells:oracle:1:0'] = ['detect-magic', 'read-magic', 'light', 'mending'];
  choices.picks['spells:oracle:1:favored'] = ['guidance'];
  const result = evaluateCharacter(coreCatalog, choices);
  expect(castingOf(result)?.learned.map(({ id }) => id)).toContain('guidance');
  expect(slotsOf(result).find(({ id }) => id === 'spells:oracle:1:favored')?.options.find(({ id }) => id === 'light')?.reason).toBe('Already selected.');
});

it('uses gnome rewards and multiclass levels for curse milestones without improving Channel', () => {
  const choices = build('life', 3);
  choices.raceId = 'gnome';
  choices.picks['favored-benefit'] = ['apg-favored-gnome-oracle'];
  choices.picks['oracle-revelation:oracle:1'] = ['oracle-revelation-life-channel'];
  choices.advancement[0]!.favoredBenefit = 'apg-favored-gnome-oracle';
  choices.advancement.push(advance({ classId: 'fighter' }), advance({ classId: 'fighter' }));
  const result = evaluateCharacter(coreCatalog, choices);
  expect(castingOf(result)?.grantOrigins).toMatchObject({ levitate: 'curse', 'minor-image': 'curse' });
  expect(castingOf(result)?.slots).toHaveLength(2);
  expect(result.features.find(({ id }) => id === 'oracle-revelation-life-channel')).toMatchObject({ dc: 16 });
});

it.each([[2, false], [4, true]])('applies %i dwarf weapon rewards only to Longsword', (level, proficient) => {
  const choices = build('battle', level);
  choices.raceId = 'dwarf';
  const reward = 'apg-favored-dwarf-oracle';
  choices.picks['favored-benefit'] = [reward];
  choices.picks['oracle-favored-weapon:oracle:1'] = ['longsword'];
  choices.advancement.forEach((entry, i) => {
    entry.favoredBenefit = reward;
    entry.picks[`oracle-favored-weapon:oracle:${i + 2}`] = ['longsword'];
  });
  choices.inventory = inventory([worn('longsword', 'main'), worn('rapier', 'off')]);
  const result = evaluateCharacter(coreCatalog, choices);
  expect(result.progression.nonproficiencyReductions.get('longsword')).toBe(level);
  expect(result.progression.nonproficiencyReductions.has('rapier')).toBe(false);
  expect(result.progression.ownedFeatIds.has('martial-weapon-proficiency-longsword')).toBe(proficient);
  const penalty = (name: string) => result.equipment.weapons.find((weapon) => weapon.name === name)
    ?.breakdown.attack.find(({ label }) => label === 'Not proficient')?.value;
  expect(penalty('Longsword')).toBe(proficient ? undefined : -2);
  expect(penalty('Rapier')).toBe(-4);
});

it.each([
  ['lore', 'sidestep-secret', true, false],
  ['nature', 'natures-whispers', false, true],
])('uses Charisma where %s substitutes it for Dexterity', (mystery, revelation, reflex, cmd) => {
  const choices = build(mystery, 1);
  const normal = evaluateCharacter(coreCatalog, choices);
  choices.picks['oracle-revelation:oracle:1'] = [`oracle-revelation-${mystery}-${revelation}`];
  const sheet = evaluateCharacter(coreCatalog, choices);
  expect(sheet.stats.ac).toBe(normal.stats.ac! + 4);
  expect(sheet.stats.flatFootedAc).toBe(normal.stats.flatFootedAc);
  expect(sheet.stats.ref).toBe(normal.stats.ref! + (reflex ? 4 : 0));
  expect(sheet.stats.cmd).toBe(normal.stats.cmd! + (cmd ? 4 : 0));
  choices.inventory = inventory([worn('breastplate')]);
  const capped = evaluateCharacter(coreCatalog, choices);
  expect(capped.stats.ac! - capped.stats.flatFootedAc!).toBe(3);
});

it('evaluates Life Channel at 7 and the Life final revelation at 20', () => {
  const seventh = build('life', 7);
  seventh.picks['oracle-revelation:oracle:1'] = ['oracle-revelation-life-channel'];
  const feature = evaluateCharacter(coreCatalog, seventh).features.find(({ id }) => id === 'oracle-revelation-life-channel');
  expect(feature).toMatchObject({ dc: 17, usesMax: 5, values: [{ label: 'Positive energy', text: '4d6' }] });
  expect(oracle('life', 20).features.map(({ id }) => id)).toContain('oracle-final-revelation-life');
});

it.each([
  ['bones', 'voice-of-the-grave', 1, 14],
  ['heavens', 'dweller-in-darkness', 11, 19],
])('calculates the %s revelation save DC from Oracle level', (mystery, revelation, level, dc) => {
  const choices = build(mystery, level);
  const featureId = `oracle-revelation-${mystery}-${revelation}`;
  const picks = level === 1 ? choices.picks : choices.advancement.at(-1)!.picks;
  picks[`oracle-revelation:oracle:${level}`] = [featureId];
  expect(evaluateCharacter(coreCatalog, choices).features.find(({ id }) => id === featureId)?.dc).toBe(dc);
});

it('uses Oracle class level for gated revelations and rejects Cinder Dance with Lame', () => {
  const gated = Object.fromEntries(coreCatalog.choiceOptions
    .filter(({ id }) => id.startsWith('oracle-revelation-'))
    .flatMap(({ id, prerequisites }) => prerequisites.flatMap((rule) => rule.kind === 'minimum-class-level'
      ? [[id.replace('oracle-revelation-', ''), [rule.id, rule.value]]] : [])));
  expect(gated).toEqual(Object.fromEntries(Object.entries({
    'wind-invisibility': 3, 'battle-combat-healer': 7, 'battle-iron-skin': 11,
    'bones-soul-siphon': 7, 'bones-spirit-walk': 11, 'flame-firestorm': 11, 'flame-form-of-flame': 7, 'flame-wings-of-fire': 7,
    'heavens-dweller-in-darkness': 11, 'heavens-star-chart': 7, 'life-combat-healer': 7, 'life-lifesense': 11,
    'lore-arcane-archivist': 11, 'lore-mental-acuity': 7, 'lore-spontaneous-symbology': 11,
    'nature-life-leach': 7, 'nature-undo-artifice': 11, 'stone-earth-glide': 7, 'stone-steelbreaker-skin': 7,
    'waves-blizzard': 11, 'waves-punitive-transformation': 7, 'waves-water-form': 7,
    'wind-gaseous-form': 7, 'wind-thunderburst': 7, 'wind-wings-of-air': 7,
  }).map(([id, level]) => [id, ['oracle', level]])));
  const choices = build('flame', 1);
  choices.picks['oracle-curse:oracle:1'] = ['oracle-curse-lame'];
  choices.picks['oracle-revelation:oracle:1'] = ['oracle-revelation-flame-cinder-dance'];
  const result = evaluateCharacter(coreCatalog, choices);
  expect(slotsOf(result).find(({ id }) => id === 'oracle-revelation:oracle:1')?.selected[0]).toMatchObject({ effective: false });
  expect(result.stats.speed).toBe(20);
});

it('offers the second Tongues language on a non-Oracle level that reaches curse level 5', () => {
  const choices = build('battle', 4);
  choices.picks['oracle-curse:oracle:1'] = ['oracle-curse-tongues'];
  choices.picks['oracle-tongues:character:1'] = ['oracle-tongues-aquan'];
  choices.advancement.push(advance({ classId: 'fighter' }));
  const prior = evaluateCharacter(coreCatalog, choices);
  expect(prior.languages.automatic).toContain('aquan');
  const milestone = evaluateAdvancement(coreCatalog, choices, prior, advance({ classId: 'fighter' }));
  const language = milestone.groups.flatMap(({ slots }) => slots).find(({ id }) => id === 'oracle-tongues:character:6');
  expect(language?.allowed).toBe(1);
  expect(language?.options.find(({ id }) => id === 'oracle-tongues-aquan')?.reason).toBe('Already selected.');
});

it('keeps the Cleric list and slots separate from Life Oracle levels', () => {
  const choices = build('life', 16);
  choices.advancement.push(advance({ classId: 'cleric', hitDieResult: 4 }));
  const result = evaluateCharacter(coreCatalog, choices);
  expect(castingOf(result)?.spellLevels?.['heal-mass']).toBe(8);
  expect(castingOf(result)?.slots[8]).toMatchObject({ accessible: true, base: 3 });
  expect(castingOf(result, 'cleric')?.spellLevels).toBeUndefined();
  expect(castingOf(result, 'cleric')?.slots[1]).toMatchObject({ level: 1, base: 1 });
  expect(castingOf(result, 'cleric')?.slots[8]).toBeUndefined();
});

it('casts without a divine focus and tracks slots separately per caster', () => {
  expect(componentStatus(coreCatalog, 'bless', 'oracle', undefined)).toEqual([]);
  expect(componentStatus(coreCatalog, 'bless', 'cleric', undefined)).toHaveLength(1);
  const used = useSlot(emptySession(), 'oracle', 8, 1, 3);
  expect(used.slotsUsed.oracle[8]).toBe(1);
  expect(used.slotsUsed.cleric).toBeUndefined();
  expect(rest(coreCatalog, { ...build('life', 16), session: used }, 0).session?.slotsUsed).toEqual({});
});
