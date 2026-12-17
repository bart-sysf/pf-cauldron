import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type PreparedSpell } from '../src/engine/character';
import { setRuleChoice } from '../src/engine/rule-fill';
import { dashboardActions } from '../src/engine/dashboard-actions';
import { explain } from '../src/engine/explain';
import { printSheet } from '../src/engine/print-sheet';
import { ruleChoiceText } from '../src/engine/rule-choices';
import { spellNumbers, casterLevelFor } from '../src/engine/spell-modifiers';
import { coreCatalog, inventory, worn } from './seeds';
import fixture from './fixtures/rule-choices.json';

const base = (changes: Partial<CharacterChoices>): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, ...changes,
});
const level = (classId: string, changes: Partial<AdvancementEntry> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks: {}, replacements: [], ...changes });
const row = (spellId: string, slotLevel: number): PreparedSpell => ({ spellId, slotLevel, slot: 'regular' });
const run = (choices: CharacterChoices) => {
  const catalog = characterCatalog(coreCatalog, choices);
  return { catalog, result: evaluateCharacter(catalog, choices) };
};
const spell = (id: string) => coreCatalog.spells.find((entry) => entry.id === id)!;
const dc = (choices: CharacterChoices, spellId: string, slotLevel: number, classId = 'wizard') => {
  const { result } = run(choices);
  return 10 + slotLevel + result.currentAbilities.int.modifier! + spellNumbers(result.progression.spellModifiers, classId, spell(spellId)).dc;
};
const view = (choices: CharacterChoices, id: string) => run(choices).result.progression.ruleChoices.find((entry) => entry.id === id);
const messages = (choices: CharacterChoices) => run(choices).result.mechanicalIssues.map(({ message }) => message);

/** Human wizard 1, base Int 16 and the human bonus in Int (18), Spell Focus (evocation) and Elemental Focus. */
const wizard = (ruleChoices?: Record<string, string[]>, extra: Partial<CharacterChoices> = {}): CharacterChoices => base({
  raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral',
  baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 10 },
  picks: { 'human-adjustment': ['racial-int'], 'level-one': ['spell-focus-evocation'], 'human-bonus': ['elemental-focus'] },
  spells: { favorites: [], classes: { wizard: { prepared: [row('burning-hands', 1), row('grease', 1)], saved: [] } } },
  ...(ruleChoices ? { ruleChoices } : {}), ...extra,
});

describe('the catalog', () => {
  it('holds the 31 rule choices of the design', () => {
    const expected = Object.entries(fixture).flatMap(([source, entries]) => entries.map((entry) => ({ source, entry })));
    expect(expected).toHaveLength(31);
    const sorted = [...coreCatalog.ruleChoices].sort((a, b) => a.id.localeCompare(b.id));
    expect(sorted).toEqual(expected.map(({ entry }) => entry).sort((a, b) => a.id.localeCompare(b.id)));
    for (const { source, entry } of expected) expect(coreCatalog.sourceIdByKind['rule-choices']![entry.id]).toBe(source);
  });
});

describe('Elemental Focus', () => {
  it('asks for the energy type and counts it once picked', () => {
    expect(messages(wizard())).toContain('Elemental Focus: choose the energy type.');
    expect(dc(wizard(), 'burning-hands', 1)).toBe(16);
    const fire = wizard({ 'elemental-focus-energy': ['fire'] });
    expect(messages(fire)).not.toContain('Elemental Focus: choose the energy type.');
    expect(dc(fire, 'burning-hands', 1)).toBe(17);
    expect(dc(fire, 'grease', 1)).toBe(15);
    expect(dc(wizard({ 'elemental-focus-energy': ['cold'] }), 'burning-hands', 1)).toBe(16);
  });
  it('names the pick in the source', () => {
    const { result } = run(wizard({ 'elemental-focus-energy': ['fire'] }));
    expect(result.progression.spellModifiers).toContainEqual(expect.objectContaining({ source: 'Elemental Focus (Fire)', descriptors: ['fire'], feat: true }));
  });
});

describe('setRuleChoice', () => {
  it('keeps an empty slot before a filled one and drops the empty ends', () => {
    expect(setRuleChoice(undefined, 'a', 1, 'x')).toEqual({ a: ['', 'x'] });
    expect(setRuleChoice({ a: ['', 'x'] }, 'a', 1, '')).toBeUndefined();
    expect(setRuleChoice({ a: ['y'], b: ['z'] }, 'a', 0, '')).toEqual({ b: ['z'] });
  });
});

describe('repeated and chained feats', () => {
  const caster = (levels: AdvancementEntry[], picks: Record<string, string[]>, ruleChoices?: Record<string, string[]>) => wizard(ruleChoices, {
    advancement: levels, picks: { 'human-adjustment': ['racial-int'], 'level-one': ['spell-focus-evocation'], 'human-bonus': ['elemental-focus'], ...picks },
  });
  it('counts Elemental Focus on fire and cold once for a spell with both descriptors', () => {
    const choices = caster([level('wizard'), level('wizard', { picks: { 'level-feat:character:3': ['elemental-focus'] } })], {}, { 'elemental-focus-energy': ['fire', 'cold'] });
    const { result } = run(choices);
    expect(view(choices, 'elemental-focus-energy')!.slots).toHaveLength(2);
    expect(result.progression.spellModifiers).toContainEqual(expect.objectContaining({ source: 'Elemental Focus (Fire, Cold)', descriptors: ['fire', 'cold'] }));
    // Spell Focus (evocation) +1 and Elemental Focus +1, not +2 for the second energy type.
    expect(spellNumbers(result.progression.spellModifiers, 'wizard', spell('dragon-s-breath')).dc).toBe(2);
  });
  it('says there is no other option left for a second Greater Elemental Focus', () => {
    const choices = caster([level('wizard'), level('wizard', { picks: { 'level-feat:character:3': ['greater-elemental-focus'] } }), level('wizard'),
      level('wizard', { picks: { 'level-feat:character:5': ['greater-elemental-focus'] } })], {},
    { 'elemental-focus-energy': ['fire'], 'greater-elemental-focus-energy': ['fire'] });
    const greater = view(choices, 'greater-elemental-focus-energy')!;
    expect(greater.slots.map(({ value, full }) => ({ value, full }))).toEqual([{ value: 'fire', full: undefined }, { value: '', full: true }]);
    expect(messages(choices).filter((message) => message.startsWith('Greater Elemental Focus'))).toEqual([]);
  });
  it('waits for Elemental Focus before Greater Elemental Focus offers anything', () => {
    const choices = caster([level('wizard'), level('wizard', { picks: { 'level-feat:character:3': ['greater-elemental-focus'] } })], {});
    expect(view(choices, 'greater-elemental-focus-energy')).toMatchObject({ options: [], empty: 'Choose for Elemental Focus first.' });
    expect(messages(choices).filter((message) => message.startsWith('Greater Elemental Focus'))).toEqual([]);
  });
});

describe('Magical Knack', () => {
  const knack = (levels: [string, number][], extra: Partial<CharacterChoices> = {}) => base({
    raceId: 'human', classId: levels[0]![0], favoredClassIds: [levels[0]![0]], alignment: 'Lawful Good', deityId: 'sarenrae',
    baseScores: { str: 14, dex: 12, con: 12, int: 16, wis: 14, cha: 14 }, picks: { 'human-adjustment': ['racial-int'], 'character-traits': ['apg-trait-magical-knack'] },
    advancement: levels.flatMap(([classId, count], index) => Array.from({ length: count - (index === 0 ? 1 : 0) }, () => level(classId))),
    ...extra,
  });
  const casterLevel = (choices: CharacterChoices, classId: string) => {
    const { result } = run(choices);
    const casting = result.progression.classHistory.find(({ id }) => id === classId)!.casting!;
    return casterLevelFor(result.progression.spellModifiers, classId, casting.casterLevel);
  };
  it('raises the caster level of the class, never above the character level', () => {
    expect(casterLevel(knack([['wizard', 4], ['rogue', 4]], { ruleChoices: { 'magical-knack-class': ['wizard'] } }), 'wizard')).toBe(6);
    expect(casterLevel(knack([['wizard', 5], ['rogue', 1]], { ruleChoices: { 'magical-knack-class': ['wizard'] } }), 'wizard')).toBe(6);
    expect(casterLevel(knack([['wizard', 5]], { ruleChoices: { 'magical-knack-class': ['wizard'] } }), 'wizard')).toBe(5);
    expect(casterLevel(knack([['paladin', 8]], { ruleChoices: { 'magical-knack-class': ['paladin'] } }), 'paladin')).toBe(7);
  });
  it('gives nothing without a spellcasting class and no open action', () => {
    const choices = knack([['fighter', 1]], { picks: { 'character-traits': ['apg-trait-magical-knack'] } });
    expect(view(choices, 'magical-knack-class')).toMatchObject({ empty: 'No spellcasting class yet.', options: [] });
    expect(messages(choices).filter((message) => message.startsWith('Magical Knack'))).toEqual([]);
  });
  it('raises concentration with the class caster level', () => {
    const { result } = run(knack([['wizard', 4], ['rogue', 4]], { ruleChoices: { 'magical-knack-class': ['wizard'] } }));
    expect(result.progression.spellModifiers).toContainEqual(expect.objectContaining({ stat: 'caster-level', value: 2, classId: 'wizard', source: 'Magical Knack (Wizard)' }));
  });
});

describe('Spell Specialization and Spell Perfection', () => {
  it('counts the feat bonuses twice for the chosen spell only', () => {
    const feats: Record<number, string> = { 3: 'greater-spell-focus-evocation', 5: 'greater-elemental-focus', 7: 'spell-specialization', 15: 'spell-perfection' };
    const choices = base({
      raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral',
      baseScores: { str: 10, dex: 12, con: 12, int: 15, wis: 10, cha: 10 }, skillRanks: { spellcraft: 1 },
      picks: { 'human-adjustment': ['racial-int'], 'level-one': ['spell-focus-evocation'], 'human-bonus': ['elemental-focus'] },
      advancement: Array.from({ length: 14 }, (_, index) => level('wizard', {
        skillRanks: { spellcraft: 1 }, ...(index + 2 === 4 || index + 2 === 8 || index + 2 === 12 ? { abilityIncrease: 'int' as const } : {}),
        picks: feats[index + 2] ? { [`level-feat:character:${index + 2}`]: [feats[index + 2]!] } : {},
      })),
      ruleChoices: {
        'elemental-focus-energy': ['fire'], 'greater-elemental-focus-energy': ['fire'],
        'spell-specialization-spell': ['fireball'], 'spell-perfection-spell': ['fireball'],
      },
    });
    const { result } = run(choices);
    expect(result.currentAbilities.int.modifier).toBe(5);
    const mods = result.progression.spellModifiers;
    const fireball = spellNumbers(mods, 'wizard', spell('fireball'));
    const cone = spellNumbers(mods, 'wizard', spell('cone-of-cold'));
    expect({ dc: 10 + 3 + 5 + fireball.dc, cl: 15 + fireball.casterLevel }).toEqual({ dc: 26, cl: 19 });
    expect({ dc: 10 + 5 + 5 + cone.dc, cl: 15 + cone.casterLevel }).toEqual({ dc: 22, cl: 15 });
  });
});

describe('Shield Specialization', () => {
  const fighter = (shield: string, enhancement = 0, ruleChoices?: Record<string, string[]>) => base({
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'], 'level-one': ['shield-focus'], 'human-bonus': [] },
    advancement: [2, 3, 4, 5, 6, 7, 8].map((at) => level('fighter', {
      ...(at === 4 || at === 8 ? { abilityIncrease: 'str' as const } : {}),
      picks: at === 4 ? { 'fighter-bonus:fighter:4': ['shield-specialization'] } : {},
    })),
    inventory: { ...inventory([worn(shield)]), entries: [{ ...inventory([worn(shield)]).entries[0]!, ...(enhancement ? { enhancement } : {}) }] },
    ...(ruleChoices ? { ruleChoices } : {}),
  });
  it('adds the shield bonus to CMD while the chosen kind is carried', () => {
    const none = run(fighter('heavy-steel-shield', 1)).result;
    const heavy = run(fighter('heavy-steel-shield', 1, { 'shield-specialization-shield': ['equipment-shield-heavy'] })).result;
    expect(heavy.stats.cmd).toBe(none.stats.cmd! + 3);
    expect(heavy.conditionals).toContainEqual(expect.objectContaining({ target: 'ac', vs: 'against rolls to confirm critical hits', value: 2 }));
    const light = run(fighter('light-steel-shield', 1, { 'shield-specialization-shield': ['equipment-shield-heavy'] })).result;
    expect(light.stats.cmd).toBe(run(fighter('light-steel-shield', 1)).result.stats.cmd);
    expect(light.conditionals.filter(({ vs }) => vs === 'against rolls to confirm critical hits')).toEqual([]);
  });
});

describe('favored class options', () => {
  const favoredEntry = (classId: string, favoredBenefit: string, changes: Partial<AdvancementEntry> = {}) => level(classId, { favoredBenefit, ...changes });
  it('adds half a use per pick to the chosen school power', () => {
    const wizardWith = (picks: number, ruleChoices?: Record<string, string[]>) => base({
      raceId: 'elf', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral',
      baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 10 },
      picks: { 'wizard-school:wizard:1': ['wizard-school-abjuration'], 'favored-benefit': ['apg-favored-elf-wizard'] },
      advancement: Array.from({ length: picks - 1 }, () => favoredEntry('wizard', 'apg-favored-elf-wizard')),
      ...(ruleChoices ? { ruleChoices } : {}),
    });
    const uses = (choices: CharacterChoices) => run(choices).result.features.find(({ id }) => id === 'school-abjuration-protective-ward')?.usesMax;
    expect(uses(wizardWith(4, { 'favored-elf-wizard-power': ['school-abjuration-protective-ward'] }))).toBe(9);
    expect(uses(wizardWith(1, { 'favored-elf-wizard-power': ['school-abjuration-protective-ward'] }))).toBe(7);
    expect(uses(wizardWith(4))).toBe(7);
    expect(messages(wizardWith(4))).toContain('+1/2 use of a 1st-level school power: choose the school power.');
  });
  it('adds one to the CMD of each chosen maneuver for each pick, and not to the general CMD', () => {
    const fighterWith = (ruleChoices?: Record<string, string[]>) => base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'], 'favored-benefit': ['apg-favored-human-fighter'] },
      advancement: [favoredEntry('fighter', 'apg-favored-human-fighter'), favoredEntry('fighter', 'apg-favored-human-fighter')],
      ...(ruleChoices ? { ruleChoices } : {}),
    });
    const plain = run(fighterWith()).result;
    const chosen = run(fighterWith({ 'favored-human-fighter-maneuvers': ['trip', 'grapple'] })).result;
    const cmd = (result: typeof plain, id: string) => result.progression.maneuvers.find((maneuver) => maneuver.id === id)!.cmd;
    expect(cmd(chosen, 'trip')).toBe(cmd(plain, 'trip')! + 3);
    expect(cmd(chosen, 'grapple')).toBe(cmd(plain, 'grapple')! + 3);
    expect(cmd(chosen, 'sunder')).toBe(cmd(plain, 'sunder'));
    expect(chosen.stats.cmd).toBe(plain.stats.cmd);
  });
  it('fills energy resistance up to 10 in one slot before the next', () => {
    const paladin = (ruleChoices: Record<string, string[]>) => base({
      raceId: 'human', classId: 'paladin', favoredClassIds: ['paladin'], alignment: 'Lawful Good', deityId: 'sarenrae',
      baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 14 }, picks: { 'human-adjustment': ['racial-cha'], 'favored-benefit': ['apg-favored-human-paladin'] },
      advancement: Array.from({ length: 10 }, () => favoredEntry('paladin', 'apg-favored-human-paladin')), ruleChoices,
    });
    const choices = paladin({ 'favored-human-paladin-energy': ['fire', 'cold'] });
    const slots = view(choices, 'favored-human-paladin-energy')!.slots;
    expect(slots.map(({ steps }) => steps)).toEqual([10, 1]);
    const labels = run(choices).result.progression.defenses.map(({ label }) => label);
    expect(labels).toEqual(expect.arrayContaining(['Resist fire 10', 'Resist cold 1']));
  });
});

describe('Aspect of the Beast', () => {
  const aspect = (raceId: string, adjustment: string[]) => base({
    raceId, classId: 'druid', favoredClassIds: ['druid'], alignment: 'Neutral', baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 14, cha: 10 },
    picks: { ...(adjustment.length ? { [`${raceId}-adjustment`]: adjustment } : {}) },
    advancement: [level('druid'), level('druid'), level('druid'), level('druid', { picks: { 'level-feat:character:5': ['aspect-of-the-beast'] } })],
    ruleChoices: { 'aspect-of-the-beast-manifestation': ['night-senses'] },
  });
  it('gives low-light vision, or 30 feet of darkvision on top of what the race has', () => {
    const senses = (choices: CharacterChoices) => run(choices).result.progression.defenses.filter(({ kind }) => kind === 'sense').map(({ label }) => label);
    expect(senses(aspect('human', ['racial-str']))).toContain('Low-light vision');
    expect(senses(aspect('elf', []))).toEqual(['Low-light vision', 'Darkvision 30 ft']);
    expect(senses(aspect('dwarf', []))).toEqual(['Darkvision 90 ft']);
  });
});

describe('lost, repeated and cleared picks', () => {
  const twice = (ruleChoices?: Record<string, string[]>) => wizard(ruleChoices, {
    advancement: [level('wizard'), level('wizard', { picks: { 'level-feat:character:3': ['elemental-focus'] } })],
  });
  it('keeps a pick that is no longer allowed as a conflict that gives no bonus', () => {
    const choices = wizard({ 'elemental-focus-energy': ['sonic'] });
    expect(messages(choices)).toContain('Elemental Focus: sonic is no longer available. Choose again.');
    expect(dc(choices, 'burning-hands', 1)).toBe(16);
    expect(view(choices, 'elemental-focus-energy')!.slots[0]).toMatchObject({ value: 'sonic', reason: 'unavailable' });
    const action = dashboardActions(run(choices).result).find(({ field }) => field === 'rule:elemental-focus-energy:0')!;
    expect(action).toMatchObject({ label: 'Elemental Focus', conflict: true, section: 'feats' });
  });
  it('gives each copy its own choice and rejects the same pick twice', () => {
    const choices = twice({ 'elemental-focus-energy': ['fire', 'fire'] });
    expect(view(choices, 'elemental-focus-energy')!.slots.map(({ reason }) => reason)).toEqual([undefined, 'duplicate']);
    expect(messages(choices)).toContain('Elemental Focus: Fire is already chosen.');
    expect(messages(twice())).toEqual(expect.arrayContaining(['Elemental Focus: choose the energy type 1.', 'Elemental Focus: choose the energy type 2.']));
  });
  it('opens an action for an empty choice and links it to its field', () => {
    const action = dashboardActions(run(wizard()).result).find(({ field }) => field === 'rule:elemental-focus-energy:0')!;
    expect(action).toMatchObject({ message: 'Elemental Focus: choose the energy type.', conflict: false, section: 'feats' });
  });
  it('changes the numbers when the pick changes and the levels stay the same', () => {
    const fire = wizard({ 'elemental-focus-energy': ['fire'] });
    const cold = { ...fire, ruleChoices: { 'elemental-focus-energy': ['cold'] } };
    expect(cold.advancement).toBe(fire.advancement);
    expect([dc(fire, 'burning-hands', 1), dc(cold, 'burning-hands', 1)]).toEqual([17, 16]);
  });
});

describe('pools that have nothing to offer', () => {
  it('says there is no favored enemy yet for Favored Defense', () => {
    const ranger = base({
      raceId: 'human', classId: 'ranger', favoredClassIds: ['ranger'], baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 10 },
      picks: { 'human-adjustment': ['racial-dex'], 'level-one': ['favored-defense'] },
    });
    expect(view(ranger, 'favored-defense-enemy')).toMatchObject({ empty: 'No favored enemy yet.', options: [] });
    expect(messages(ranger).filter((message) => message.startsWith('Favored Defense'))).toEqual([]);
  });
  it('says there is no daily power of the class yet for a favored option', () => {
    const elf = base({
      raceId: 'elf', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral', baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 10 },
      picks: { 'favored-benefit': ['apg-favored-elf-wizard'] },
    });
    expect(view(elf, 'favored-elf-wizard-power')).toMatchObject({ empty: 'No daily power of this class yet.' });
  });
});

describe('where the choice shows', () => {
  it('puts a line on the feature list, the print sheet and the explanation', () => {
    const choices = wizard({ 'elemental-focus-energy': ['fire'] });
    const { catalog, result } = run(choices);
    expect(ruleChoiceText(result.progression.ruleChoices, 'feat', 'elemental-focus')).toBe('Energy type: Fire');
    expect(ruleChoiceText(run(wizard()).result.progression.ruleChoices, 'feat', 'elemental-focus')).toBe('Energy type: not chosen yet');
    const printed = printSheet(catalog, choices, { spells: false, gear: false, companion: false, spellText: false });
    expect(printed.feats.find(({ name }) => name === 'Elemental Focus')!.note).toMatch(/^Energy type: Fire\. /);
  });
  it('shows the class of Magical Knack as a value of the feature', () => {
    const choices = base({
      raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral', baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-int'], 'character-traits': ['apg-trait-magical-knack'] }, ruleChoices: { 'magical-knack-class': ['wizard'] },
    });
    const features = run(choices).result.features;
    expect(features.find(({ id }) => id === 'trait-magical-knack')!.values).toContainEqual({ label: 'Class', text: 'Wizard' });
  });
  it('names the pick in the calculation popup of the shield', () => {
    const choices = base({
      raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'], baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'], 'level-one': ['shield-focus'] },
      advancement: [2, 3, 4].map((at) => level('fighter', { picks: at === 4 ? { 'fighter-bonus:fighter:4': ['shield-specialization'] } : {} })),
      inventory: inventory([worn('heavy-steel-shield')]), ruleChoices: { 'shield-specialization-shield': ['equipment-shield-heavy'] },
    });
    const { catalog, result } = run(choices);
    const popup = explain({ catalog, choices, characterId: 'c', sheet: result.progression, combat: false }, 'cmd')!;
    expect(popup.sections[0]!.parts.map(({ label }) => label)).toContain('Shield Specialization (Heavy shield)');
  });
});

describe('sources', () => {
  it('drops a rule choice with its feat when the source is off and keeps the saved pick', () => {
    const choices = wizard({ 'elemental-focus-energy': ['fire'] }, { disabledSources: ['apg'] });
    expect(view(choices, 'elemental-focus-energy')).toBeUndefined();
    expect(choices.ruleChoices).toEqual({ 'elemental-focus-energy': ['fire'] });
  });
  it('keeps the choice and the bonus of Magical Knack while a source that reprints it is on', () => {
    const knack = (disabledSources: string[]) => base({
      raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'], alignment: 'Neutral', baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 10 },
      picks: { 'human-adjustment': ['racial-int'], 'character-traits': ['apg-trait-magical-knack'] }, ruleChoices: { 'magical-knack-class': ['wizard'] },
      advancement: [level('rogue')], disabledSources,
    });
    expect(view(knack(['apg']), 'magical-knack-class')!.slots[0]).toMatchObject({ value: 'wizard' });
    expect(run(knack(['apg'])).result.progression.spellModifiers).toContainEqual(expect.objectContaining({ source: 'Magical Knack (Wizard)', value: 1 }));
    expect(view(knack(['apg', 'uca']), 'magical-knack-class')).toBeUndefined();
  });
});

describe('notes, Prodigy and Favored Defense', () => {
  it('shows what to apply by hand for an option without effects', () => {
    const druid = base({
      raceId: 'human', classId: 'druid', favoredClassIds: ['druid'], alignment: 'Neutral', baseScores: { str: 14, dex: 12, con: 12, int: 10, wis: 14, cha: 10 },
      picks: { 'human-adjustment': ['racial-str'] },
      advancement: [level('druid'), level('druid'), level('druid'), level('druid', { picks: { 'level-feat:character:5': ['aspect-of-the-beast'] } })],
      ruleChoices: { 'aspect-of-the-beast-manifestation': ['leap'] },
    });
    expect(view(druid, 'aspect-of-the-beast-manifestation')!.slots[0]).toMatchObject({ text: "Predator's Leap", note: 'Running jumps need no 10-foot run.' });
  });
  it('counts Prodigy at +2, and +4 with 10 ranks, and asks for two skills per copy', () => {
    const bard = (ranks: Record<string, number>, copies: number, ruleChoices: Record<string, string[]>) => base({
      raceId: 'human', classId: 'bard', favoredClassIds: ['bard'], alignment: 'Neutral', baseScores: { str: 10, dex: 12, con: 12, int: 10, wis: 10, cha: 16 },
      picks: { 'human-adjustment': ['racial-cha'], 'level-one': ['prodigy'], ...(copies > 1 ? { 'human-bonus': ['prodigy'] } : {}) },
      skillRanks: ranks, ruleChoices,
    });
    expect(view(bard({}, 2, {}), 'prodigy-skills')!.slots).toHaveLength(4);
    expect(view(bard({}, 1, {}), 'prodigy-skills')!.slots).toHaveLength(2);
    const skill = (choices: CharacterChoices, id: string) => run(choices).result.skills.find((entry) => entry.id === id)!;
    const one = bard({ 'craft-alchemy': 1 }, 1, { 'prodigy-skills': ['craft-alchemy', 'perform-sing'] });
    const plain = bard({ 'craft-alchemy': 1 }, 1, {});
    expect(skill(one, 'craft-alchemy').total).toBe(skill(plain, 'craft-alchemy').total! + 2);
  });
  it('adds half the favored enemy bonus against the picked enemy', () => {
    const ranger = (ruleChoices?: Record<string, string[]>) => base({
      raceId: 'human', classId: 'ranger', favoredClassIds: ['ranger'], baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 14, cha: 10 },
      picks: { 'human-adjustment': ['racial-dex'], 'level-one': ['favored-defense'], 'ranger-favored-enemy:ranger:1': ['ranger-favored-enemy-undead'] },
      advancement: [level('ranger'), level('ranger'), level('ranger'), level('ranger', { picks: {
        'ranger-favored-enemy:ranger:5': ['ranger-favored-enemy-aberration'], 'ranger-favored-enemy-increase:ranger:5': ['ranger-favored-enemy-increase-undead'] } })],
      ...(ruleChoices ? { ruleChoices } : {}),
    });
    const lines = run(ranger({ 'favored-defense-enemy': ['ranger-favored-enemy-undead'] })).result.conditionals;
    expect(lines).toContainEqual(expect.objectContaining({ target: 'cmd', vs: 'against undead creatures', value: 2 }));
    expect(lines).toContainEqual(expect.objectContaining({ target: 'ac', vs: 'against undead creatures', value: 2 }));
  });
});
