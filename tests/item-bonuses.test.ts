import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { activate, type ActivateRequest } from '../src/engine/activation';
import {
  createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type InventoryEntry,
} from '../src/engine/character';
import { explain, type ExplainSheet } from '../src/engine/explain';
import { useTableItem } from '../src/engine/item-use';
import { acquire, setPick } from '../src/engine/inventory';
import { printSheet } from '../src/engine/print-sheet';
import { combatSummary } from '../src/engine/progression';
import { endEncounter, rest, startEncounter, startTurn } from '../src/engine/session';
import { coreCatalog, inventory, withSession } from './seeds';

type Spec = Omit<InventoryEntry, 'key'>;
const spec = (itemId: string, extra: Partial<Spec> = {}): Spec => ({ itemId, quantity: 1, location: 'equipped', size: 'medium', ...extra });
const carry = (itemId: string, extra: Partial<Spec> = {}): Spec => spec(itemId, { location: 'carried', ...extra });
const ids = (n: string) => ({ key: `k-${n}`, id: `i-${n}`, at: '2026-12-04T12:00:00.000Z' });
const request = (entryKey: string, power: string, eventKey: string, more: Partial<ActivateRequest> = {}): ActivateRequest => ({ entryKey, power, eventKey, ...more });
const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error((result as { message?: string }).message);
  return result as Extract<T, { ok: true }>;
};
const entry = (classId: string, picks: Record<string, string[]> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks, replacements: [] });

/** Human fighter 1: Str 16, Dex 14, Con 14, Int 14, Wis 10, Cha 10. */
function fighter(entries: Spec[], changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, disabledSources: [],
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'] },
    advancement: [], inventory: inventory(entries), ...changes,
  };
}
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const skill = (choices: CharacterChoices, id: string) => sheet(choices).skills.find((entry) => entry.id === id)!.total!;
const lines = (choices: CharacterChoices, target: string) => sheet(choices).conditionals.filter((entry) => entry.target === target);

describe('R1, R2: item effects follow where the item is', () => {
  it('a Robe of the archmagi over a chain shirt adds one armor AC and spell resistance 18', () => {
    const plain = sheet(fighter([spec('chain-shirt')]));
    const robed = sheet(fighter([spec('chain-shirt'), spec('robe-of-the-archmagi')]));
    expect(robed.stats.ac).toBe(plain.stats.ac! + 1);
    expect(JSON.stringify(robed.defenses)).toMatch(/SR/);
    expect(robed.stats.fort).toBeGreaterThan(plain.stats.fort!);
  });
  it('a wielded Dan bong raises grapple CMB by 2, a carried one changes nothing', () => {
    const grapple = (choices: CharacterChoices) => lines(choices, 'cmb').filter(({ maneuvers }) => maneuvers?.includes('grapple')).map(({ value }) => value);
    expect(grapple(fighter([spec('dan-bong', { grip: 'main' })]))).toEqual([2]);
    expect(grapple(fighter([carry('dan-bong')]))).toEqual([]);
    expect(grapple(fighter([spec('dan-bong', { location: 'stored' })]))).toEqual([]);
  });
  it('carrying a War razor adds a Sleight of Hand line', () => {
    expect(lines(fighter([carry('war-razor')]), 'skill:sleight-of-hand')).toMatchObject([{ value: 2, vs: 'to conceal it', sources: ['War razor'] }]);
    expect(lines(fighter([spec('war-razor', { location: 'stored' })]), 'skill:sleight-of-hand')).toEqual([]);
  });
  it('Softpaw boots give a Stealth line only while worn', () => {
    expect(lines(fighter([carry('softpaw-boots')]), 'skill:stealth')).toEqual([]);
    expect(lines(fighter([spec('softpaw-boots', { worn: 'feet' })]), 'skill:stealth')).toMatchObject([{ value: 1, vs: 'as a catfolk wearer' }]);
  });
  it('a worn Locked gauntlet counts, a carried one does not', () => {
    expect(lines(fighter([carry('locked-gauntlet')]), 'cmd')).toEqual([]);
    expect(lines(fighter([spec('locked-gauntlet', { worn: 'hands' })]), 'cmd')).toHaveLength(1);
  });
  it('the Inquisitor\'s bastion vambraces share one sacred CMD bonus with Protection', () => {
    const inquisitor = (items: Spec[], active: string[]) => fighter(items, {
      classId: 'inquisitor', favoredClassIds: ['inquisitor'], deityId: undefined, alignment: 'Lawful Neutral',
      baseScores: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 10 }, picks: { 'human-adjustment': ['racial-wis'] },
      advancement: Array.from({ length: 10 }, () => entry('inquisitor')), activeStates: active,
    });
    const protection = ['judgment', 'judgment-protection'];
    const off = sheet(inquisitor([], [])).stats.cmd!;
    const bare = sheet(inquisitor([], protection)).stats.cmd!;
    const worn = sheet(inquisitor([spec('inquisitors-bastion-vambraces')], protection)).stats.cmd!;
    expect(bare - off).toBe(3);
    expect(worn).toBe(bare);
    expect(sheet(inquisitor([spec('inquisitors-bastion-vambraces')], [])).stats.cmd).toBe(off);
  });
});

describe('R3: ability checks', () => {
  const belt = fighter([spec('belt-of-dwarvenkind')]);
  it('lists the Belt of dwarvenkind lines under Charisma checks', () => {
    const found = lines(belt, 'check:cha').map(({ value, vs }) => [value, vs]);
    expect(found).toEqual(expect.arrayContaining([
      [4, 'with dwarves (also Charisma-based skills)'], [2, 'with gnomes or halflings (also Charisma-based skills)'], [-2, 'with others (also Charisma-based skills)']]));
  });
  it('shows a line without vs on the dashboard, in Explain and on the print sheet', () => {
    const choices = fighter([spec('breastplate-of-command')]);
    expect(lines(choices, 'check:cha')).toMatchObject([{ value: 2, vs: 'always', bonusType: 'competence' }]);
    const result = sheet(choices);
    const explained = explain({ catalog: catalogOf(choices), choices, characterId: 'c', sheet: result.progression as ExplainSheet, combat: false }, 'ability:cha');
    expect(explained!.situational).toEqual(['Charisma checks +2 competence · Breastplate of command']);
    const printed = printSheet(catalogOf(choices), choices, { spells: false, gear: false, companion: false, spellText: false });
    expect(printed.situational).toContain('+2 competence Charisma checks (Breastplate of command)');
    const base = sheet(fighter([]));
    expect(result.currentAbilities.cha.score).toBe(base.currentAbilities.cha.score);
  });
  it('stacks lines with the same ability and vs like other situational lines', () => {
    const both = lines(fighter([spec('belt-of-dwarvenkind'), spec('breastplate-of-command')]), 'check:cha');
    expect(both.some(({ vs }) => vs === 'always')).toBe(true);
  });
});

describe('R4: consumable buffs', () => {
  it('drinking an Elixir of hiding gives Stealth +10 for 600 rounds', () => {
    const choices = fighter([carry('elixir-of-hiding')]);
    const before = skill(choices, 'stealth');
    const used = must(useTableItem(catalogOf(choices), choices, 'e0', ids('a')));
    const next = { ...choices, inventory: used.inventory, session: used.session! };
    expect(skill(next, 'stealth')).toBe(before + 10);
    expect(next.session!.rounds?.['item-elixir-of-hiding']).toBe(600);
    const slept = rest(catalogOf(next), next, 8);
    expect(skill(slept, 'stealth')).toBe(before);
  });
});

describe('R5, R6: activations and until-dismissed', () => {
  it('Boots, winged spend one of three uses and give Fly +4 for 50 rounds', () => {
    const choices = fighter([spec('boots-winged')]);
    const before = skill(choices, 'fly');
    const started = must(activate(catalogOf(choices), choices, request('e0', 'fly', 'a'), ids('a'))).choices;
    expect(skill(started, 'fly')).toBe(before + 4);
    expect(started.session!.itemActivations![0]!.rounds).toBe(50);
    expect(started.inventory!.entries[0]!.activationState!.balances).toMatchObject({ uses: 2 });
  });
  it('Highwayman\'s cape: Reversed replaces Bright side, and a rest ends both', () => {
    const choices = fighter([spec('highwaymans-cape')]);
    const bluff = skill(choices, 'bluff');
    const stealth = skill(choices, 'stealth');
    const bright = must(activate(catalogOf(choices), choices, request('e0', 'side', 'a', { outcome: 'bright' }), ids('a'))).choices;
    expect(skill(bright, 'bluff')).toBe(bluff + 5);
    expect(bright.session!.itemActivations![0]).not.toHaveProperty('rounds');
    const again = activate(catalogOf(bright), bright, request('e0', 'side', 'b', { outcome: 'bright' }), ids('b'));
    expect(again).toMatchObject({ ok: false, message: 'Wear a side out is already active.' });
    const reversed = must(activate(catalogOf(bright), bright, request('e0', 'side', 'c', { outcome: 'dark' }), ids('c'))).choices;
    expect(skill(reversed, 'bluff')).toBe(bluff);
    expect(skill(reversed, 'stealth')).toBe(stealth + 5);
    expect(reversed.session!.itemActivations).toHaveLength(1);
    const slept = rest(catalogOf(reversed), reversed, 8);
    expect(slept.session!.itemActivations ?? []).toEqual([]);
    expect(skill(slept, 'stealth')).toBe(stealth);
  });
  it('an until-dismissed power survives Start my turn and ending the encounter', () => {
    const choices = fighter([spec('ring-of-force-shield')]);
    const started = must(activate(catalogOf(choices), choices, request('e0', 'force-shield', 'a'), ids('a'))).choices;
    const encounter = { ...started, session: startEncounter(started.session!) };
    const turned = startTurn(catalogOf(encounter), encounter, { features: [] }).choices;
    expect(turned.session!.itemActivations).toHaveLength(1);
    const ended = endEncounter(catalogOf(turned), turned, {}).choices;
    expect(ended.session!.itemActivations).toHaveLength(1);
    expect(sheet(ended).stats.ac).toBe(sheet(choices).stats.ac! + 2);
  });
});

describe('R7: item picks', () => {
  const bought = (inv: ReturnType<typeof inventory>, itemId: string, pick?: string) => must(acquire(inv, coreCatalog, {
    itemId, quantity: 1, size: 'medium', ...(pick ? { custom: { choices: { pick } } } : {}),
  }, ids(`${itemId}-${pick ?? 'none'}`)));
  const rich = inventory([], 10_000_000);
  it('a masterwork tool with thieves\' tools counts as one circumstance bonus', () => {
    const carriedAll = (inv: ReturnType<typeof inventory>) => ({ ...inv, entries: inv.entries.map((entry) => ({ ...entry, location: 'carried' as const })) });
    const ranked = (inv?: ReturnType<typeof inventory>) => fighter([], { skillRanks: { 'disable-device': 1 }, ...(inv ? { inventory: carriedAll(inv) } : {}) });
    const tool = bought(rich, 'masterwork-tool', 'disable-device').inventory;
    const both = bought(tool, 'masterwork-thieves-tools').inventory;
    expect(skill(ranked(tool), 'disable-device')).toBe(skill(ranked(), 'disable-device') + 2);
    expect(skill(ranked(both), 'disable-device')).toBe(skill(ranked(), 'disable-device') + 2);
  });
  it('copies with different picks stay separate stacks, and a copy without a pick gives nothing', () => {
    let inv = bought(rich, 'masterwork-tool', 'disable-device').inventory;
    inv = bought(inv, 'masterwork-tool', 'climb').inventory;
    expect(inv.entries.filter(({ itemId }) => itemId === 'masterwork-tool')).toHaveLength(2);
    const none = bought(rich, 'masterwork-tool').inventory;
    const carried = fighter([], { inventory: { ...none, entries: none.entries.map((entry) => ({ ...entry, location: 'carried' as const })) } });
    expect(skill(carried, 'climb')).toBe(skill(fighter([]), 'climb'));
  });
  it('setPick refuses an unknown entry, an item without a pick, a bad value and a second pick', () => {
    const none = bought(rich, 'masterwork-tool').inventory;
    const key = none.entries.find(({ itemId }) => itemId === 'masterwork-tool')!.key;
    expect(setPick(none, coreCatalog, 'missing', 'climb')).toMatchObject({ ok: false });
    expect(setPick(none, coreCatalog, key, 'not-a-skill')).toMatchObject({ ok: false, message: 'Choose a skill.' });
    const set = must(setPick(none, coreCatalog, key, 'climb'));
    expect(set.inventory.entries.find(({ key: other }) => other === key)!.choices).toEqual({ pick: 'climb' });
    expect(setPick(set.inventory, coreCatalog, key, 'swim')).toMatchObject({ ok: false });
    const rope = must(acquire(rich, coreCatalog, { itemId: 'hemp-rope', quantity: 1, size: 'medium' }, ids('rope')));
    expect(setPick(rope.inventory, coreCatalog, rope.inventory.entries.find(({ itemId }) => itemId === 'hemp-rope')!.key, 'climb')).toMatchObject({ ok: false });
  });
  it('Gauntlets of the skilled maneuver add CMB for the chosen maneuver', () => {
    const choices = fighter([spec('gauntlets-of-the-skilled-maneuver', { choices: { pick: 'trip' } })]);
    expect(lines(choices, 'cmb').filter(({ maneuvers }) => maneuvers?.includes('trip'))).toMatchObject([{ value: 2 }]);
  });
});

describe('R8, R9, R10: tomes and saved characters', () => {
  const read = (choices: CharacterChoices, key: string) => {
    const used = must(useTableItem(catalogOf(choices), choices, key, ids(`read-${key}-${choices.inherentBonuses?.length ?? 0}`)));
    return { ...choices, inventory: used.inventory, inherentBonuses: used.inherentBonuses!, effectName: used.effectName };
  };
  it('reads a Tome of clear thought +2, then a +1 tome changes nothing', () => {
    const choices = fighter([carry('tome-of-clear-thought-2'), carry('tome-of-clear-thought-1')]);
    const intelligence = sheet(choices).currentAbilities.int.score!;
    const first = read(choices, 'e0');
    expect(first.effectName).toBe('+2 inherent Intelligence');
    expect(sheet(first).currentAbilities.int.score).toBe(intelligence + 2);
    expect(first.inventory.entries.some(({ itemId }) => itemId === 'tome-of-clear-thought-2')).toBe(false);
    const second = read(first, 'e1');
    expect(second.inherentBonuses).toHaveLength(2);
    expect(sheet(second).currentAbilities.int.score).toBe(intelligence + 2);
    expect(sheet(second).abilitySources.int.map(({ source }) => source)).toEqual(expect.arrayContaining(['Tome of clear thought +2', 'Tome of clear thought +1']));
  });
  it('a record without inherentBonuses evaluates as before', () => {
    const choices = withSession(fighter([]), {});
    expect(sheet(choices).currentAbilities.int.score).toBe(sheet(fighter([])).currentAbilities.int.score);
  });
});

describe('print sheet and combat summary use the same lines', () => {
  it('a combat summary still builds with a worn Robe of the archmagi', () => {
    const choices = fighter([spec('robe-of-the-archmagi')]);
    expect(() => combatSummary(catalogOf(choices), choices, sheet(choices).progression)).not.toThrow();
  });
});
