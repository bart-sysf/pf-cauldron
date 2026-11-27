import { describe, expect, it } from 'vitest';
import {
  abandonProject, alchemyCheck, alchemyQuote, componentCost, dayBlocker, defaultComponentCp, eligibleSpells, finishMagic, logMagicDay,
  magicHours, magicQuote, projectLabel, startAlchemy, startMagic, unparsedComponentCost, type CraftOutcome,
} from '../src/engine/crafting';
import { createCharacter, type CharacterChoices, type InventoryTransaction } from '../src/engine/character';
import { entry, evaluate, cleric, coreCatalog, inventory, withSession } from './seeds';

let counter = 0;
const ids = () => ({ key: `k${++counter}`, id: `t${counter}`, at: `2026-11-25T00:00:${String(counter % 60).padStart(2, '0')}Z` });
function ok(outcome: CraftOutcome) {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome;
}
const spell = (id: string) => coreCatalog.spells.find((candidate) => candidate.id === id)!;
const text = (id: string) => ({
  'arcane-lock': 'V, S, M (gold dust worth 25 gp)',
  'animate-dead': 'V, S, M (an onyx gem worth at least 25 gp per Hit Die of the undead)',
  augury: 'V, S, M (incense worth at least 25 gp), F (a set of marked sticks or bones worth at least 25 gp)',
  consecrate: 'V, S, M (a vial of holy water and 25 gp worth of silver dust), DF',
  'mage-armor': 'V, S, F (a piece of cured leather)',
} as Record<string, string>)[id];

const scribed = (...spellIds: string[]): InventoryTransaction[] => spellIds.map((spellId, index) =>
  ({ id: `s${index}`, at: '2026-11-25T00:00:00Z', kind: 'scribe', label: `Scribed ${spellId}`, cp: 0, spellId, source: 'other' }));
const purse = (coins: number, log: InventoryTransaction[] = []) => ({ ...inventory([], coins), log });

/** Human cleric 3 with Brew Potion in place of Turn Undead. */
const potionCleric = (changes: Partial<CharacterChoices> = {}) => {
  const base = cleric();
  return cleric({
    advancement: [base.advancement[0]!, entry('cleric', { 'level-feat:character:3': ['brew-potion'] })],
    inventory: purse(100000),
    spells: { favorites: [], classes: { cleric: { prepared: [{ slotLevel: 1, spellId: 'cure-light-wounds', slot: 'regular' }], saved: [] } } },
    ...changes,
  });
};
/** Human cleric 5 with Brew Potion and Craft Wand. */
const wandCleric = (prepared = 3, changes: Partial<CharacterChoices> = {}) => {
  const base = cleric();
  return cleric({
    advancement: [base.advancement[0]!, entry('cleric', { 'level-feat:character:3': ['brew-potion'] }), entry('cleric'),
      entry('cleric', { 'level-feat:character:5': ['craft-wand'] })],
    inventory: purse(10000000),
    spells: { favorites: [], classes: { cleric: { prepared: Array.from({ length: prepared }, () => ({ slotLevel: 2, spellId: 'cure-moderate-wounds', slot: 'regular' as const })), saved: [] } } },
    ...changes,
  });
};
/** Human wizard 3 (Int 16) with Brew Potion and the Scribe Scroll the class grants. */
const wizard = (changes: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'wizard', favoredClassIds: ['wizard'],
  baseScores: { str: 10, dex: 10, con: 10, int: 14, wis: 10, cha: 10 },
  picks: { 'human-adjustment': ['racial-int'] },
  skillRanks: { spellcraft: 1 },
  advancement: [entry('wizard', {}, { spellcraft: 1 }), entry('wizard', { 'level-feat:character:3': ['brew-potion'] }, { spellcraft: 1 })],
  inventory: purse(100000, scribed('arcane-lock', 'invisibility', 'mage-armor', 'shield')),
  spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 2, spellId: 'arcane-lock', slot: 'regular' }], saved: [] } } },
  ...changes,
});
const sorcerer = (changes: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'sorcerer', favoredClassIds: ['sorcerer'],
  baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 14 },
  picks: { 'human-adjustment': ['racial-cha'], 'level-one': ['scribe-scroll'], 'spells:sorcerer:1:1': ['mage-armor', 'shield'] },
  advancement: [], inventory: purse(100000), ...changes,
});

const miss = (outcome: CraftOutcome) => {
  expect(outcome.ok).toBe(false);
  return outcome.message;
};
const evaluated = (choices: CharacterChoices) => evaluate(choices);

describe('componentCost', () => {
  it.each([
    ['animate-dead', undefined],
    ['augury', 2500],
    ['consecrate', 2500],
    ['mage-armor', undefined],
    ['arcane-lock', 2500],
  ])('reads %s', (id, expected) => expect(componentCost(text(id))).toBe(expected));
  it('reads text without a material component', () => {
    expect(componentCost('V, S')).toBeUndefined();
    expect(componentCost(undefined)).toBeUndefined();
    expect(componentCost('V, S, M/DF (a pinch of diamond dust worth 1,000 gp)')).toBe(100000);
  });
  it('multiplies by 50 for a wand and flags a cost it cannot read', () => {
    expect(defaultComponentCp('wand', text('arcane-lock'))).toBe(125000);
    expect(defaultComponentCp('scroll', text('arcane-lock'))).toBe(2500);
    expect(defaultComponentCp('potion', text('mage-armor'))).toBeUndefined();
    expect(unparsedComponentCost(text('animate-dead'))).toBe(true);
    expect(unparsedComponentCost(text('arcane-lock'))).toBe(false);
    expect(unparsedComponentCost(text('mage-armor'))).toBe(false);
  });
});

describe('quotes', () => {
  it('prices a potion of Cure Light Wounds', () => {
    const quote = magicQuote(coreCatalog, 'potion', 'cleric', spell('cure-light-wounds'), 1, false, 0);
    expect(quote).toMatchObject({ spellLevel: 1, basePrice: 5000, materialsCp: 2500, hoursNeeded: 2, dc: 6 });
    expect(magicQuote(coreCatalog, 'potion', 'cleric', spell('cure-light-wounds'), 1, true, 0)).toMatchObject({ hoursNeeded: 2, dc: 6, accelerated: false });
  });
  it('prices a scroll with a costly component', () => {
    expect(magicQuote(coreCatalog, 'scroll', 'wizard', spell('arcane-lock'), 3, false, 2500))
      .toMatchObject({ spellLevel: 2, basePrice: 15000, materialsCp: 10000, hoursNeeded: 2, dc: 8, spellKind: 'arcane' });
  });
  it('takes 8 hours for a potion above 250 gp', () => {
    expect(magicQuote(coreCatalog, 'potion', 'wizard', spell('invisibility'), 3, false, 0))
      .toMatchObject({ basePrice: 30000, hoursNeeded: 8, dc: 8 });
  });
  it('prices a wand and accelerates it', () => {
    expect(magicQuote(coreCatalog, 'wand', 'cleric', spell('cure-moderate-wounds'), 3, false, 0))
      .toMatchObject({ basePrice: 450000, materialsCp: 225000, hoursNeeded: 40, dc: 8 });
    expect(magicQuote(coreCatalog, 'wand', 'cleric', spell('cure-moderate-wounds'), 3, true, 0))
      .toMatchObject({ hoursNeeded: 20, dc: 13, accelerated: true });
    expect(magicQuote(coreCatalog, 'wand', 'wizard', spell('arcane-lock'), 3, false, 125000).materialsCp).toBe(225000 + 125000);
  });
  it('computes hours', () => {
    expect(magicHours('scroll', 25000, true)).toBe(2);
    expect(magicHours('scroll', 25001, false)).toBe(8);
    expect(magicHours('scroll', 25001, true)).toBe(4);
    expect(magicHours('wand', 100001, false)).toBe(16);
  });
  it('prices alchemy', () => {
    expect(alchemyQuote(coreCatalog, 'acid', 1)).toEqual({ targetCp: 1000, materialsCp: 333, dc: 15 });
    expect(alchemyQuote(coreCatalog, 'alchemists-fire', 5)).toEqual({ targetCp: 10000, materialsCp: 3333, dc: 20 });
    expect(alchemyQuote(coreCatalog, 'holy-water', 1)).toBeUndefined();
  });
});

describe('eligible spells', () => {
  it('lists a wizard\'s spellbook spells by level and name, and only for the form', () => {
    const choices = wizard();
    const result = evaluated(choices);
    const names = (form: 'potion' | 'scroll' | 'wand') => eligibleSpells(coreCatalog, choices, result, form, 'wizard').map(({ spell: { id }, level }) => `${id}:${level}`);
    expect(names('scroll')).toContain('mage-armor:1');
    expect(names('scroll').indexOf('mage-armor:1')).toBeLessThan(names('scroll').indexOf('arcane-lock:2'));
    expect(names('scroll')).not.toContain('fireball:3');
    expect(names('potion')).toContain('invisibility:2');
    expect(names('potion')).not.toContain('shield:1');
    expect(names('wand')).toContain('arcane-lock:2');
    expect(names('scroll')).toContain('shield:1');
  });
  it('limits a wizard to the spellbook and a cleric to spell levels with slots', () => {
    const noBook = wizard({ inventory: purse(100000) });
    expect(eligibleSpells(coreCatalog, noBook, evaluated(noBook), 'scroll', 'wizard').map(({ spell: { id } }) => id)).not.toContain('mage-armor');
    const choices = potionCleric();
    const levels = new Set(eligibleSpells(coreCatalog, choices, evaluated(choices), 'scroll', 'cleric').map(({ level }) => level));
    expect([...levels].sort()).toEqual([0, 1, 2]);
  });
  it('limits a sorcerer to the spells known', () => {
    const choices = sorcerer();
    const ids = eligibleSpells(coreCatalog, choices, evaluated(choices), 'scroll', 'sorcerer').map(({ spell: { id } }) => id);
    expect(ids).toContain('mage-armor');
    expect(ids).toContain('shield');
    expect(ids).not.toContain('magic-missile');
  });
});

describe('starting a magic project', () => {
  const start = (choices: CharacterChoices, input: Parameters<typeof startMagic>[3]) =>
    startMagic(coreCatalog, choices, evaluated(choices), input, ids());
  const potion = { form: 'potion' as const, classId: 'cleric', spellId: 'cure-light-wounds', casterLevel: 1, accelerated: false, componentCp: 0 };

  it('pays half the price and logs the materials', () => {
    const started = ok(start(potionCleric(), potion));
    expect(started.message).toBe('Started Potion of Cure Light Wounds (CL 1)');
    expect(started.choices.inventory!.coins).toBe(100000 - 2500);
    expect(started.choices.inventory!.log.at(-1)).toMatchObject({ kind: 'craft', cp: -2500, label: 'Materials for Potion of Cure Light Wounds (CL 1)' });
    expect(started.choices.crafting!.project).toMatchObject({ kind: 'magic', hoursNeeded: 2, hoursDone: 0, materialsCp: 2500, spellLevel: 1 });
  });
  it('uses carried component items first and pays coins for the rest', () => {
    const base = wizard();
    const choices = wizard({
      advancement: [...base.advancement, entry('wizard'), entry('wizard', { 'level-feat:character:5': ['craft-wand'] })],
      inventory: { ...purse(100000000, scribed('arcane-lock')), entries: [{ key: 'g1', itemId: 'gold-dust-25', quantity: 10, location: 'carried', size: 'medium' }] },
    });
    const started = ok(start(choices, { form: 'wand', classId: 'wizard', spellId: 'arcane-lock', casterLevel: 3, accelerated: false, componentCp: 100000 }));
    expect(started.choices.crafting!.project).toMatchObject({ componentCp: 100000 });
    expect(started.choices.inventory!.entries).toEqual([]);
    const kinds = started.choices.inventory!.log.slice(-2);
    expect(kinds[0]).toMatchObject({ kind: 'component', cp: 0, label: 'Used 10 Gold dust (25 gp) for Wand of Arcane Lock (CL 3)' });
    expect(kinds[1]).toMatchObject({ kind: 'craft', label: 'Materials for Wand of Arcane Lock (CL 3)' });
  });
  it('adds the scroll kind and the component cost', () => {
    const choices = wizard();
    const started = ok(start(choices, { form: 'scroll', classId: 'wizard', spellId: 'arcane-lock', casterLevel: 3, accelerated: false, componentCp: 2500 }));
    expect(started.choices.crafting!.project).toMatchObject({ spellKind: 'arcane', componentCp: 2500, materialsCp: 10000, basePrice: 15000 });
    expect(started.choices.inventory!.coins).toBe(100000 - 10000);
  });
  it('refuses with a reason', () => {
    expect(miss(start(cleric({ inventory: purse(100000) }), potion))).toBe('You need Brew Potion to make a potion.');
    expect(miss(start(potionCleric(), { ...potion, spellId: 'bless', form: 'potion' }))).toBe("That spell can't be made into a potion with Cleric.");
    expect(miss(start(potionCleric(), { ...potion, casterLevel: 4 }))).toBe('Choose a caster level from 1 to 3.');
    expect(miss(start(potionCleric(), { ...potion, spellId: 'cure-moderate-wounds', casterLevel: 2 }))).toBe('Choose a caster level from 3 to 3.');
    expect(miss(start(potionCleric({ inventory: purse(2499) }), potion))).toBe('Costs 25 gp; you have 24 gp 9 sp 9 cp.');
    expect(miss(start(potionCleric({ inventory: undefined }), potion))).toBe('Set starting gold on the Inventory page first.');
    expect(start(potionCleric({ inventory: { ...purse(0), allowDebt: true } }), potion).ok).toBe(true);
  });
  it('allows one project at a time', () => {
    const first = ok(start(potionCleric(), potion)).choices;
    expect(miss(start(first, potion))).toBe('Finish or abandon Potion of Cure Light Wounds (CL 1) first.');
    expect(miss(startAlchemy(coreCatalog, first, { itemId: 'acid', quantity: 1 }, ids()))).toBe('Finish or abandon Potion of Cure Light Wounds (CL 1) first.');
  });
});

describe('logging crafting days', () => {
  const clericWand = (accelerated: boolean, prepared = 3) => {
    const choices = wandCleric(prepared);
    return ok(startMagic(coreCatalog, choices, evaluated(choices),
      { form: 'wand', classId: 'cleric', spellId: 'cure-moderate-wounds', casterLevel: 3, accelerated, componentCp: 0 }, ids())).choices;
  };
  const log = (choices: CharacterChoices, mode: 'downtime' | 'adventuring' = 'downtime') => logMagicDay(coreCatalog, choices, evaluated(choices), mode);

  it('logs 8, 8 and 4 hours for an accelerated wand and casts the prepared spell each day', () => {
    let choices = clericWand(true);
    expect(choices.crafting!.project).toMatchObject({ hoursNeeded: 20, materialsCp: 225000, accelerated: true });
    const messages: string[] = [];
    for (let day = 1; day <= 3; day += 1) {
      const outcome = ok(log(choices));
      messages.push(outcome.message);
      choices = outcome.choices;
      expect(choices.spells!.classes.cleric!.prepared.filter(({ cast }) => cast)).toHaveLength(day);
    }
    expect(messages).toEqual([
      'Logged 8 hours on Wand of Cure Moderate Wounds (CL 3) · 12 hours left',
      'Logged 8 hours on Wand of Cure Moderate Wounds (CL 3) · 4 hours left',
      'Logged 4 hours on Wand of Cure Moderate Wounds (CL 3) · ready for the check',
    ]);
    expect(choices.crafting!.project).toMatchObject({ hoursDone: 20, days: 3 });
    expect(miss(log(choices))).toBe('The work is done. Record the check.');
  });
  it('casts the first matching uncast entry each time, then blocks until a rest', () => {
    let choices = clericWand(false, 2);
    choices = ok(log(choices)).choices;
    expect(choices.spells!.classes.cleric!.prepared.map(({ cast }) => cast)).toEqual([true, undefined]);
    choices = ok(log(choices)).choices;
    expect(choices.spells!.classes.cleric!.prepared.map(({ cast }) => cast)).toEqual([true, true]);
    expect(dayBlocker(coreCatalog, choices, evaluated(choices)))
      .toBe('No prepared Cure Moderate Wounds left today. Prepare it on the Spells page or rest on the At the table page.');
    expect(miss(log(choices))).toBe('No prepared Cure Moderate Wounds left today. Prepare it on the Spells page or rest on the At the table page.');
  });
  it('skips entries that were cast, converted, metamagic or heightened', () => {
    const choices = clericWand(false, 4);
    const prepared = choices.spells!.classes.cleric!.prepared;
    const marked = { ...choices, spells: { ...choices.spells!, classes: { cleric: { ...choices.spells!.classes.cleric!, prepared: [
      { ...prepared[0]!, cast: true }, { ...prepared[1]!, castAs: 'cure-light-wounds' }, { ...prepared[2]!, metamagic: ['empower-spell'] }, { ...prepared[3]!, heightenTo: 3 },
    ] } } } };
    expect(dayBlocker(coreCatalog, marked, evaluated(marked))).toMatch(/^No prepared Cure Moderate Wounds left today/);
  });
  it('nets 2 hours while adventuring and caps the last day', () => {
    let choices = clericWand(true);
    expect(ok(log(choices, 'adventuring')).message).toBe('Logged 2 hours on Wand of Cure Moderate Wounds (CL 3) · 18 hours left');
    for (let day = 0; day < 2; day += 1) choices = ok(log(choices)).choices;
    expect(ok(log(choices, 'adventuring')).message).toContain('Logged 2 hours');
  });
  it('expends nothing for a cantrip but needs it prepared', () => {
    const choices = wizard();
    const started = ok(startMagic(coreCatalog, choices, evaluated(choices),
      { form: 'scroll', classId: 'wizard', spellId: 'detect-magic', casterLevel: 1, accelerated: false, componentCp: 0 }, ids())).choices;
    expect(miss(log(started))).toMatch(/^No prepared Detect Magic left today/);
    const prepared = { ...started, spells: { favorites: [], classes: { wizard: { prepared: [{ slotLevel: 0, spellId: 'detect-magic', slot: 'regular' as const }], saved: [] } } } };
    const once = ok(log(prepared));
    expect(once.message).toContain('ready for the check');
    expect(once.choices.spells).toEqual(prepared.spells);
  });
  it('uses a slot a day for a spontaneous caster', () => {
    const choices = sorcerer();
    const result = evaluated(choices);
    const total = (casting: NonNullable<(typeof result)['progression']['classHistory'][number]['casting']>) => casting.slots.filter(({ level }) => level === 1).map((slot) => (slot.base ?? 0) + slot.bonus + slot.extra)[0]!;
    const slots = total(result.progression.classHistory[0]!.casting!);
    const started = ok(startMagic(coreCatalog, choices, result,
      { form: 'scroll', classId: 'sorcerer', spellId: 'mage-armor', casterLevel: 1, accelerated: false, componentCp: 0 }, ids())).choices;
    expect(dayBlocker(coreCatalog, started, evaluated(started))).toBeUndefined();
    const spent = withSession(started, { slotsUsed: { sorcerer: [0, slots] } });
    expect(dayBlocker(coreCatalog, spent, evaluated(spent))).toBe('No level 1 Sorcerer spells left today. Rest on the At the table page.');
    const day = ok(log({ ...started, session: { ...(withSession(started, {}).session!), slotsUsed: { sorcerer: [0, slots - 1] } } }));
    expect(day.choices.session!.slotsUsed.sorcerer![1]).toBe(slots);
  });
});

describe('the magic completion check', () => {
  /** Wizard scroll of Arcane Lock at CL 3: DC 8, two hours. */
  const ready = () => {
    const choices = wizard();
    const started = ok(startMagic(coreCatalog, choices, evaluated(choices),
      { form: 'scroll', classId: 'wizard', spellId: 'arcane-lock', casterLevel: 3, accelerated: false, componentCp: 2500 }, ids())).choices;
    return ok(logMagicDay(coreCatalog, started, evaluated(started), 'downtime')).choices;
  };
  const finish = (choices: CharacterChoices, total: number, skillId = 'spellcraft') =>
    finishMagic(coreCatalog, choices, evaluated(choices), { skillId, total }, ids());

  it('crafts at the DC', () => {
    const outcome = ok(finish(ready(), 8));
    expect(outcome.message).toBe('Crafted Scroll of Arcane Lock (arcane, CL 3)');
    expect(outcome.choices.crafting).toEqual({ history: [expect.objectContaining({ label: 'Scroll of Arcane Lock (arcane, CL 3)', outcome: 'crafted' })] });
    const made = outcome.choices.inventory!;
    expect(made.entries).toEqual([expect.objectContaining({ itemId: 'scroll', spellId: 'arcane-lock', casterLevel: 3, spellKind: 'arcane' })]);
    expect(made.entries[0]!.cursed).toBeUndefined();
    expect(made.coins).toBe(100000 - 10000);
    expect(made.log.at(-1)).toMatchObject({ kind: 'crafted', cp: 0, label: 'Crafted Scroll of Arcane Lock (arcane, CL 3)' });
  });
  it('wastes the materials when it misses by 1 to 4', () => {
    const outcome = ok(finish(ready(), 4));
    expect(outcome.message).toBe('The scroll failed. The materials and time are lost.');
    expect(outcome.choices.inventory!.entries).toEqual([]);
    expect(outcome.choices.crafting).toEqual({ history: [expect.objectContaining({ outcome: 'failed' })] });
  });
  it('makes a cursed item when it misses by 5 or more', () => {
    const outcome = ok(finish(ready(), 3));
    expect(outcome.message).toBe('Crafted Scroll of Arcane Lock (arcane, CL 3), but it is cursed. Your GM decides what the curse does.');
    expect(outcome.choices.inventory!.entries[0]).toMatchObject({ itemId: 'scroll', cursed: true });
    expect(outcome.choices.crafting!.history[0]).toMatchObject({ outcome: 'cursed' });
  });
  it('checks the total, the skill and the work done', () => {
    expect(miss(finish(ready(), Number.NaN))).toBe('Enter the check total, for example 17.');
    expect(miss(finish(ready(), 1.5))).toBe('Enter the check total, for example 17.');
    expect(miss(finish(ready(), 9, 'craft-alchemy'))).toBe('Choose a skill to use for the scroll.');
    expect(ok(finish(ready(), 9, 'craft-calligraphy')).message).toMatch(/^Crafted/);
    const choices = wandCleric();
    const started = ok(startMagic(coreCatalog, choices, evaluated(choices),
      { form: 'wand', classId: 'cleric', spellId: 'cure-moderate-wounds', casterLevel: 3, accelerated: false, componentCp: 0 }, ids())).choices;
    expect(miss(finish(started, 20, 'craft-jewelry'))).toBe('40 hours of work are left.');
  });
  it('gives a wand 50 charges and a bonus for the accelerated DC', () => {
    let choices = wandCleric(3);
    choices = ok(startMagic(coreCatalog, choices, evaluated(choices),
      { form: 'wand', classId: 'cleric', spellId: 'cure-moderate-wounds', casterLevel: 3, accelerated: true, componentCp: 0 }, ids())).choices;
    for (let day = 0; day < 3; day += 1) choices = ok(logMagicDay(coreCatalog, choices, evaluated(choices), 'downtime')).choices;
    expect(ok(finish(choices, 12, 'craft-jewelry')).message).not.toContain('cursed');
    expect(ok(finish(choices, 8, 'craft-jewelry')).choices.inventory!.entries.at(-1)!.cursed).toBe(true);
    expect(ok(finish(choices, 11, 'craft-jewelry')).message).toContain('failed');
    const made = ok(finish(choices, 13, 'craft-jewelry')).choices.inventory!.entries.at(-1)!;
    expect(made).toMatchObject({ itemId: 'wand', usesLeft: 50, usesTotal: 50 });
  });
  it('abandons a project and keeps a history of at most 20', () => {
    const choices = ready();
    const abandoned = ok(abandonProject(coreCatalog, choices, ids()));
    expect(abandoned.message).toBe('Abandoned Scroll of Arcane Lock (arcane, CL 3)');
    expect(abandoned.choices.crafting).toEqual({ history: [expect.objectContaining({ outcome: 'abandoned' })] });
    expect(abandoned.choices.inventory!.coins).toBe(choices.inventory!.coins);
    const long = { ...choices, crafting: { ...choices.crafting!, history: Array.from({ length: 20 }, (_, index) => ({ id: `h${index}`, at: '2026-11-01T00:00:00Z', label: 'x', outcome: 'failed' as const })) } };
    const after = ok(abandonProject(coreCatalog, long, ids())).choices.crafting!.history;
    expect(after).toHaveLength(20);
    expect(after[0]!.outcome).toBe('abandoned');
    expect(after.at(-1)!.id).toBe('h18');
    expect(miss(abandonProject(coreCatalog, wizard(), ids()))).toBe('There is no project to abandon.');
  });
});

describe('alchemy', () => {
  const begin = (itemId: string, quantity = 1, coins = 100000) => {
    const choices = cleric({ inventory: purse(coins) });
    return ok(startAlchemy(coreCatalog, choices, { itemId, quantity }, ids())).choices;
  };
  const check = (choices: CharacterChoices, total: number, period: 'week' | 'day' = 'week', harder = false) =>
    alchemyCheck(coreCatalog, choices, { period, harder, total }, ids());

  it('starts an alchemy project and pays a third of the price', () => {
    const started = ok(startAlchemy(coreCatalog, cleric({ inventory: purse(100000) }), { itemId: 'alchemists-fire', quantity: 5 }, ids()));
    expect(started.message).toBe('Started 5 Alchemist\'s fire (flask)');
    expect(started.choices.inventory!.coins).toBe(100000 - 3333);
    expect(started.choices.crafting!.project).toMatchObject({ kind: 'alchemy', targetCp: 10000, originalMaterialsCp: 3333, materialsCp: 3333, quantity: 5, checks: 0 });
    expect(projectLabel(coreCatalog, started.choices.crafting!.project!)).toBe('5 Alchemist\'s fire (flask)');
  });
  it('refuses a bad quantity, a non-alchemical item and short coins', () => {
    const choices = cleric({ inventory: purse(100) });
    expect(miss(startAlchemy(coreCatalog, choices, { itemId: 'acid', quantity: 0 }, ids()))).toBe('Choose a quantity from 1 to 99.');
    expect(miss(startAlchemy(coreCatalog, choices, { itemId: 'acid', quantity: 100 }, ids()))).toBe('Choose a quantity from 1 to 99.');
    expect(miss(startAlchemy(coreCatalog, choices, { itemId: 'holy-water', quantity: 1 }, ids()))).toBe("That item can't be made with Craft (alchemy).");
    expect(miss(startAlchemy(coreCatalog, choices, { itemId: 'acid', quantity: 1 }, ids()))).toBe('Costs 3 gp 3 sp 3 cp; you have 1 gp.');
  });
  it('finishes acid in one week with a total of 20', () => {
    const outcome = ok(check(begin('acid'), 20));
    expect(outcome.message).toBe('Crafted Acid (flask)');
    expect(outcome.choices.crafting).toEqual({ history: [expect.objectContaining({ label: 'Acid (flask)', outcome: 'crafted' })] });
    expect(outcome.choices.inventory!.entries).toEqual([expect.objectContaining({ itemId: 'acid', quantity: 1 })]);
  });
  it('works by the day, 428 cp at a time', () => {
    let choices = begin('acid');
    for (let day = 0; day < 2; day += 1) {
      const outcome = ok(check(choices, 20, 'day'));
      expect(outcome.message.startsWith('Progress')).toBe(true);
      choices = outcome.choices;
    }
    expect(choices.crafting!.project).toMatchObject({ progressCp: 856, checks: 2 });
    expect(ok(check(choices, 20, 'day')).message).toBe('Crafted Acid (flask)');
  });
  it('makes no progress within 4 of the DC and still counts the check', () => {
    const outcome = ok(check(begin('acid'), 13));
    expect(outcome.message).toBe('No progress this week.');
    expect(outcome.choices.crafting!.project).toMatchObject({ progressCp: 0, checks: 1 });
    expect(ok(check(begin('acid'), 14, 'day')).message).toBe('No progress this day.');
  });
  it('replaces half the materials when ruined', () => {
    const started = begin('acid');
    const outcome = ok(check(started, 10));
    expect(outcome.message).toBe('Ruined half the materials · paid 1 gp 6 sp 6 cp');
    expect(outcome.choices.inventory!.coins).toBe(started.inventory!.coins - 166);
    expect(outcome.choices.inventory!.log.at(-1)).toMatchObject({ kind: 'craft', cp: -166, label: 'Replaced ruined materials for Acid (flask)' });
    expect(outcome.choices.crafting!.project).toMatchObject({ materialsCp: 499, originalMaterialsCp: 333, checks: 1 });
  });
  it('records nothing when ruined materials cannot be replaced', () => {
    const started = ok(startAlchemy(coreCatalog, cleric({ inventory: purse(333) }), { itemId: 'acid', quantity: 1 }, ids())).choices;
    expect(miss(check(started, 10))).toBe('Ruined materials: replacing half costs 1 gp 6 sp 6 cp; you have 0 gp. Add gold on the Inventory page or abandon the project.');
    expect(ok(check({ ...started, inventory: { ...started.inventory!, allowDebt: true } }, 10)).choices.inventory!.coins).toBe(-166);
  });
  it('tracks alchemist\'s fire by the week', () => {
    let choices = begin('alchemists-fire', 5);
    choices = ok(check(choices, 22)).choices;
    expect(choices.crafting!.project).toMatchObject({ progressCp: 4400 });
    choices = ok(check(choices, 22)).choices;
    expect(choices.crafting!.project).toMatchObject({ progressCp: 8800 });
    const done = ok(check(choices, 22));
    expect(done.message).toBe('Crafted 5 Alchemist\'s fire (flask)');
    expect(done.choices.inventory!.entries[0]).toMatchObject({ itemId: 'alchemists-fire', quantity: 5 });
  });
  it('adds 10 to the DC for faster progress', () => {
    const started = begin('acid');
    expect(ok(check(started, 26, 'week', true)).message).toBe('Crafted Acid (flask)');
    expect(ok(check(started, 24, 'week', true)).message).toBe('No progress this week.');
    expect(ok(check(started, 20, 'week', true)).message).toMatch(/^Ruined/);
    const bigger = begin('alchemists-fire', 5);
    expect(ok(check(bigger, 30, 'week', true)).choices.crafting!.project).toMatchObject({ progressCp: 9000 });
  });
  it('checks the total and the project', () => {
    expect(miss(check(begin('acid'), 1.5))).toBe('Enter the check total, for example 17.');
    expect(miss(check(cleric({ inventory: purse(1000) }), 20))).toBe('There is no alchemy project in progress.');
  });
});
