import { expect, test } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import type { ActivationResource } from '../src/catalog/types';
import { activate, activationRows, restore, type ActivateRequest } from '../src/engine/activation';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { rest, startEncounter, startTurn } from '../src/engine/session';
import { carried, coreCatalog, inventory, worn } from './seeds';

type Spec = Omit<InventoryEntry, 'key'>;
const ids = (n: string) => ({ key: `k-${n}`, id: `i-${n}`, at: '2026-12-04T12:00:00.000Z' });
const request = (entryKey: string, power: string, eventKey: string, more: Partial<ActivateRequest> = {}): ActivateRequest => ({ entryKey, power, eventKey, ...more });
const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error((result as { message?: string }).message);
  return result as Extract<T, { ok: true }>;
};
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const turn = (choices: CharacterChoices) => startTurn(catalogOf(choices), choices, { features: [] }).choices;
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const balances = (choices: CharacterChoices, key = 'e0') => choices.inventory!.entries.find((candidate) => candidate.key === key)!.activationState?.balances;
const rowOf = (choices: CharacterChoices, power: string, entryKey = 'e0') =>
  activationRows(catalogOf(choices), choices).find((row) => row.entryKey === entryKey && row.power === power);

/** Human fighter 1 with Str 16, Dex 14, Con 14. */
function fighter(entries: Spec[], changes: Partial<CharacterChoices> = {}): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, disabledSources: [],
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-int'] },
    advancement: [],
    inventory: inventory(entries),
    ...changes,
  };
}
const inEncounter = (choices: CharacterChoices) => turn({ ...choices, session: startEncounter(emptySession()) });

const pool = (capacity: number, reset: 'rest' | 'never' = 'rest'): ActivationResource => ({ kind: 'round-pool', capacity, reset });
const uses = (capacity: number): ActivationResource => ({ kind: 'uses', capacity, reset: 'rest' });

/** Ledger §1 and §2: owner, power, action, placement, and the resource the power draws on. */
const ledger: [owner: string, power: string, action: string, placement: string, resource?: [string, ActivationResource]][] = [
  ['horn-of-antagonism', 'antagonize', 'standard', 'held', ['antagonize-uses', uses(1)]],
  ['clamor-box', 'clamor', 'standard', 'held'],
  ['scabbard-of-vigor', 'vigor', 'free', 'worn', ['vigor-uses', uses(1)]],
  ['guarding-blade', 'guard', 'trigger', 'wielded'],
  ['dustburst-bullet', 'dust', 'trigger', 'carried'],
  ['burrowing-bullet-lesser', 'burrow', 'trigger', 'carried'],
  ['burrowing-bullet-greater', 'burrow', 'trigger', 'carried'],
  ['shadowform-belt', 'shadowform', 'swift', 'worn', ['shadowform-rounds', pool(10)]],
  ['daredevil-boots', 'daredevil', 'free', 'worn', ['daredevil-rounds', pool(10)]],
  ['caltrop-boots', 'caltrops', 'swift', 'worn', ['caltrops-rounds', pool(10)]],
  ['nightmare-horseshoes', 'nightmare', 'free', 'carried', ['nightmare-rounds', pool(10)]],
  ['jaunt-boots', 'jaunt', 'free', 'worn', ['jaunt-uses', uses(3)]],
  ['claws-of-the-ice-bear', 'climb', 'swift', 'worn', ['climb-uses', uses(3)]],
  ['ghostvision-gloves', 'ghostvision', 'standard', 'worn', ['ghostvision-uses', uses(1)]],
  ['gloves-of-the-shortened-path', 'reach', 'standard', 'worn', ['reach-uses', uses(1)]],
  ['giant-fist-gauntlets', 'giant-fist', 'swift', 'worn', ['giant-fist-rounds', pool(20)]],
  ['gloves-of-reconnaissance', 'scout', 'standard', 'worn', ['scout-rounds', pool(10)]],
  ['pliant-gloves', 'pliant', 'swift', 'worn', ['pliant-rounds', pool(10)]],
  ['spectral-shroud', 'spectral', 'standard', 'worn', ['spectral-uses', uses(1)]],
  ['arrow-magnet', 'magnet', 'standard', 'held'],
  ['chime-of-resounding-silence', 'chime', 'standard', 'held', ['chime-uses', uses(1)]],
  ['bottle-of-shadows', 'shadow', 'standard', 'held',
    ['shadow-charges', { kind: 'charges', capacity: 4, reset: 'event', event: 'Sundown', gain: 'Shadow killed a humanoid' }]],
  ['crown-of-swords', 'swords', 'immediate', 'worn', ['swords-rounds', pool(10)]],
  ['crown-of-conquest', 'conquest', 'trigger', 'worn'],
  ['hourglass-of-last-chances', 'last-chance', 'standard', 'held', ['last-chance-rounds', pool(5, 'never')]],
  ['cloak-of-fangs', 'fangs', 'swift', 'worn', ['fangs-uses', uses(5)]],
  ['cloak-of-fiery-vanishing', 'vanish', 'immediate', 'worn', ['vanish-uses', uses(1)]],
  ['decoy-ring', 'decoy', 'trigger', 'worn'],
  ['masters-perfect-golden-bell', 'ring', 'standard', 'held', ['ring-rounds', pool(10)]],
  ['restless-lockpicks', 'pick', 'standard', 'held', ['pick-rounds', pool(10)]],
  ['void-pennant', 'plant', 'standard', 'carried', ['plant-rounds', pool(10)]],
  ['animated', 'animate', 'move', 'wielded'],
  ['dancing', 'dance', 'standard', 'wielded'],
  ['expeditious', 'expedite', 'swift', 'worn', ['expedite-uses', uses(3)]],
  ['adhesive', 'adhere', 'free', 'worn', ['adhere-rounds', pool(10)]],
  ['righteous', 'might', 'standard', 'worn', ['might-uses', uses(1)]],
  ['unrighteous', 'might', 'standard', 'worn', ['might-uses', uses(1)]],
  ['unbound', 'might', 'standard', 'worn', ['might-uses', uses(1)]],
  ['vigilant', 'might', 'standard', 'worn', ['might-uses', uses(1)]],
];

test('every batch 1 power loads', () => {
  const missing: string[] = [];
  for (const [ownerId, power, action, placement, resource] of ledger) {
    const owner = coreCatalog.items.find(({ id }) => id === ownerId) ?? coreCatalog.itemAbilities.find(({ id }) => id === ownerId);
    const activation = owner?.activations?.find(({ id }) => id === power);
    if (!owner || !activation) { missing.push(`${ownerId}:${power}`); continue; }
    expect(activation.action.kind, `${ownerId} action`).toBe(action);
    expect(activation.placement, `${ownerId} placement`).toBe(placement);
    if (resource) expect(owner.activationResources?.[resource[0]], `${ownerId} resource`).toEqual(resource[1]);
    else expect(owner.activationResources, `${ownerId} resource`).toBeUndefined();
  }
  expect(missing).toEqual([]);
  expect(coreCatalog.conditions.find(({ id }) => id === 'righteous-might')).toMatchObject({ category: 'buff', itemOnly: true });
});

test('Daredevil boots add a conditional Acrobatics bonus and spend one pool round per round', () => {
  let choices = inEncounter(fighter([worn('daredevil-boots')]));
  expect(sheet(choices).conditionals.find(({ target }) => target === 'skill:acrobatics')).toBeUndefined();
  choices = must(activate(catalogOf(choices), choices, request('e0', 'daredevil', 'a'), ids('a'))).choices;
  expect(sheet(choices).conditionals).toContainEqual(expect.objectContaining({
    target: 'skill:acrobatics', value: 5, bonusType: 'competence', vs: 'to move through threatened or occupied squares',
  }));
  expect(balances(choices)).toEqual({ 'daredevil-rounds': 9 });
  choices = turn(choices);
  expect(balances(choices)).toEqual({ 'daredevil-rounds': 8 });
});

test('expeditious armor raises speed by 10 ft. for one round, three times per day', () => {
  let choices = inEncounter(fighter([{ ...worn('chain-shirt'), enhancement: 1, abilities: ['expeditious'] }]));
  expect(sheet(choices).stats.speed).toBe(30);
  choices = must(activate(catalogOf(choices), choices, request('e0', 'expedite', 'a', { propertyId: 'expeditious' }), ids('a'))).choices;
  expect(sheet(choices).stats.speed).toBe(40);
  expect(rowOf(choices, 'expedite')!.resource).toBe('2 of 3 uses left per day');
  choices = turn(choices);
  expect(sheet(choices).stats.speed).toBe(30);
});

test('righteous armor grants righteous might for 10 rounds with DR 5/evil', () => {
  const choices = fighter([{ ...worn('full-plate'), enhancement: 1, abilities: ['righteous'] }]);
  const before = sheet(choices);
  const started = must(activate(catalogOf(choices), choices, request('e0', 'might', 'a', { propertyId: 'righteous' }), ids('a'))).choices;
  expect(started.session!.itemActivations).toMatchObject([{ condition: 'righteous-might', rounds: 10 }]);
  const after = sheet(started);
  expect(after.currentAbilities.str.score).toBe(20);
  expect(after.currentAbilities.con.score).toBe(18);
  expect(after.currentAbilities.dex.score).toBe(12);
  // Str +2 modifier, −1 size.
  expect(after.stats.melee).toBe(before.stats.melee! + 1);
  // Full plate caps Dex at +1 either way: natural armor +2, size −1.
  expect(after.stats.ac).toBe(before.stats.ac! + 1);
  // Str +2 modifier, +1 size.
  expect(after.stats.cmb).toBe(before.stats.cmb! + 3);
  // Str +2, size +1, Dex −1.
  expect(after.stats.cmd).toBe(before.stats.cmd! + 2);
  expect(after.defenses.map(({ label }) => label)).toContain('DR 5/evil');
  expect(before.defenses.map(({ label }) => label)).not.toContain('DR 5/evil');
});

test('each alignment armor property names its own DR', () => {
  for (const [property, dr] of [['unrighteous', 'DR 5/good'], ['unbound', 'DR 5/lawful'], ['vigilant', 'DR 5/chaotic']] as const) {
    const choices = fighter([{ ...worn('full-plate'), enhancement: 1, abilities: [property] }]);
    const started = must(activate(catalogOf(choices), choices, request('e0', 'might', 'a', { propertyId: property }), ids('a'))).choices;
    expect(sheet(started).defenses.map(({ label }) => label), property).toContain(dr);
    expect(sheet(started).currentAbilities.str.score, property).toBe(20);
  }
});

test('adhesive armor adds a climb speed and a conditional CMB bonus while active', () => {
  const choices = fighter([{ ...worn('chain-shirt'), enhancement: 1, abilities: ['adhesive'] }]);
  const started = must(activate(catalogOf(choices), choices, request('e0', 'adhere', 'a', { propertyId: 'adhesive' }), ids('a'))).choices;
  const after = sheet(started);
  expect(after.defenses.map(({ label }) => label)).toContain('Climb 20 ft.');
  expect(after.conditionals).toContainEqual(expect.objectContaining({
    target: 'cmb', value: 2, bonusType: 'enhancement', vs: 'natural or unarmed disarm, grapple, reposition, steal and trip',
  }));
  expect(balances(started)).toEqual({ 'adhesive/adhere-rounds': 9 });
});

test('the Scabbard of vigor offers four choices and +2 lasts 5 rounds on attack and damage with the drawn weapon', () => {
  const choices = fighter([worn('scabbard-of-vigor')]);
  expect(rowOf(choices, 'vigor')!.outcomes.map(({ id, name }) => [id, name])).toEqual([
    ['plus-4', '+4 for 1 round'], ['plus-3', '+3 for 3 rounds'], ['plus-2', '+2 for 5 rounds'], ['plus-1', '+1 for 10 rounds'],
  ]);
  const started = must(activate(catalogOf(choices), choices, request('e0', 'vigor', 'a', { outcome: 'plus-2' }), ids('a'))).choices;
  expect(started.session!.itemActivations).toMatchObject([{ rounds: 5, label: 'Scabbard of vigor +2' }]);
  for (const target of ['attack', 'damage']) {
    expect(sheet(started).conditionals).toContainEqual(expect.objectContaining({ target, value: 2, bonusType: 'enhancement', vs: 'with the drawn weapon' }));
  }
  expect(activate(catalogOf(started), started, request('e0', 'vigor', 'b', { outcome: 'plus-1' }), ids('b')).ok).toBe(false);
});

test('the Cloak of fangs adds a bite line for one round, sized for the wearer, five times per day', () => {
  const bite = (choices: CharacterChoices) => sheet(choices).equipment.weapons.find(({ name }) => name === 'Bite');
  const medium = fighter([worn('cloak-of-fangs')]);
  expect(bite(medium)).toBeUndefined();
  const started = must(activate(catalogOf(medium), medium, request('e0', 'fangs', 'a'), ids('a'))).choices;
  expect(bite(started)?.damage).toMatch(/^1d6/);
  expect(balances(started)).toEqual({ 'fangs-uses': 4 });
  const small = fighter([{ ...worn('cloak-of-fangs'), size: 'small' }], { raceId: 'halfling', picks: {} });
  const smallStarted = must(activate(catalogOf(small), small, request('e0', 'fangs', 'a'), ids('a'))).choices;
  expect(bite(smallStarted)?.damage).toMatch(/^1d4/);
});

test('a confirmed critical with the Crown of conquest adds Prayer for 5 rounds', () => {
  const choices = fighter([worn('crown-of-conquest')]);
  const started = must(activate(catalogOf(choices), choices, request('e0', 'conquest', 'a'), ids('a'))).choices;
  expect(started.session!.itemActivations).toMatchObject([{ condition: 'prayer', rounds: 5 }]);
  expect(sheet(started).stats.melee).toBe(sheet(choices).stats.melee! + 1);
});

test('the Hourglass of last chances pauses conditions and holds five rounds for good', () => {
  let choices = inEncounter(fighter([worn('hourglass-of-last-chances')]));
  choices = { ...choices, session: { ...choices.session!, effects: ['stunned', 'fatigued'], rounds: { stunned: 3 } } };
  const stunnedAc = sheet(choices).stats.ac;
  choices = must(activate(catalogOf(choices), choices, request('e0', 'last-chance', 'a'), ids('a'))).choices;
  expect(sheet(choices).stats.ac).toBeGreaterThan(stunnedAc!);
  for (let round = 0; round < 4; round++) choices = turn(choices);
  expect(choices.session!.rounds).toEqual({ stunned: 3 });
  expect(balances(choices)).toEqual({ 'last-chance-rounds': 0 });
  choices = turn(choices);
  expect(choices.session!.itemActivations ?? []).toEqual([]);
  const left = choices.session!.rounds?.stunned ?? 0;
  expect(turn(choices).session!.rounds?.stunned).toBe(left - 1);
  const slept = rest(catalogOf(choices), choices, 8);
  expect(balances(slept)).toEqual({ 'last-chance-rounds': 0 });
  expect(rowOf(slept, 'last-chance')).toMatchObject({ unmet: 'No rounds left' });
  expect(rowOf(slept, 'last-chance')!.resource).toBeUndefined();
  expect(activate(catalogOf(slept), slept, request('e0', 'last-chance', 'b'), ids('b')).ok).toBe(false);
});

test('uses and round pools reset on rest', () => {
  let choices = fighter([worn('jaunt-boots'), worn('giant-fist-gauntlets')]);
  choices = must(activate(catalogOf(choices), choices, request('e0', 'jaunt', 'a'), ids('a'))).choices;
  choices = must(activate(catalogOf(choices), choices, request('e1', 'giant-fist', 'b'), ids('b'))).choices;
  expect(balances(choices, 'e0')).toEqual({ 'jaunt-uses': 2 });
  expect(balances(choices, 'e1')).toEqual({ 'giant-fist-rounds': 19 });
  const slept = rest(catalogOf(choices), choices, 8);
  expect(balances(slept, 'e0')).toBeUndefined();
  expect(balances(slept, 'e1')).toBeUndefined();
});

test('the Bottle of shadows spends a charge each round, keeps its charges through rest, and recovers at sundown or one per kill', () => {
  let choices = inEncounter(fighter([worn('bottle-of-shadows')]));
  choices = must(activate(catalogOf(choices), choices, request('e0', 'shadow', 'a'), ids('a'))).choices;
  expect(balances(choices)).toEqual({ 'shadow-charges': 3 });
  choices = turn(choices);
  expect(balances(choices)).toEqual({ 'shadow-charges': 2 });
  const row = rowOf(choices, 'shadow')!;
  expect(row.recovery).toMatchObject({ resource: 'shadow-charges', kind: 'restore', label: 'Recover Sundown' });
  expect(row.gain).toEqual({ resource: 'shadow-charges', label: 'Shadow killed a humanoid' });
  const slept = rest(catalogOf(choices), choices, 8);
  expect(balances(slept)).toEqual({ 'shadow-charges': 2 });
  const killed = must(restore(catalogOf(slept), slept, 'e0', undefined, 'shadow-charges', 1)).choices;
  expect(balances(killed)).toEqual({ 'shadow-charges': 3 });
  const full = must(restore(catalogOf(killed), killed, 'e0', undefined, 'shadow-charges', 1)).choices;
  expect(balances(full)).toEqual({ 'shadow-charges': 4 });
  expect(rowOf(full, 'shadow')!.gain).toBeUndefined();
  expect(restore(catalogOf(full), full, 'e0', undefined, 'shadow-charges', 1).ok).toBe(false);
  const sundown = must(restore(catalogOf(slept), slept, 'e0', undefined, 'shadow-charges')).choices;
  expect(balances(sundown)).toEqual({ 'shadow-charges': 4 });
});

test('the dustburst and burrowing bullets start the entered timer on a hit and are spent on a miss', () => {
  for (const [itemId, label, min, max] of [
    ['dustburst-bullet', 'Dust cloud (Fort DC 13: sickened and blinded 1 round)', 1, 6],
    ['burrowing-bullet-lesser', 'Staggered (Heal DC 15 removes)', 1, 3],
    ['burrowing-bullet-greater', 'Staggered (Heal DC 20 removes)', 3, 5],
  ] as const) {
    const power = itemId === 'dustburst-bullet' ? 'dust' : 'burrow';
    const choices = fighter([carried(itemId, 2)]);
    const catalog = catalogOf(choices);
    expect(activate(catalog, choices, request('e0', power, 'x', { outcome: 'hit', roll: max + 1 }), ids('x')).ok, itemId).toBe(false);
    expect(activate(catalog, choices, request('e0', power, 'x', { outcome: 'hit', roll: min - 1 }), ids('x')).ok, itemId).toBe(false);
    const hit = must(activate(catalog, choices, request('e0', power, 'a', { outcome: 'hit', roll: max, targets: ['Ogre'] }), ids('a'))).choices;
    expect(hit.inventory!.entries[0]!.quantity, itemId).toBe(1);
    expect(hit.session!.itemActivations, itemId).toMatchObject([{ rounds: max, label, target: { name: 'Ogre' } }]);
    const miss = must(activate(catalog, choices, request('e0', power, 'b', { outcome: 'miss' }), ids('b'))).choices;
    expect(miss.inventory!.entries[0]!.quantity, itemId).toBe(1);
    expect(miss.session?.itemActivations ?? [], itemId).toEqual([]);
  }
});

test('a specific item\'s fixed properties provide their powers', () => {
  const shield = fighter([worn('belligerent-shield')]);
  expect(rowOf(shield, 'animate')).toMatchObject({ name: 'Loose the shield', propertyId: 'animated' });
  must(activate(catalogOf(shield), shield, request('e0', 'animate', 'a', { propertyId: 'animated' }), ids('a')));
  const blade = fighter([worn('guarding-blade', 'main')]);
  const powers = activationRows(catalogOf(blade), blade).filter(({ entryKey }) => entryKey === 'e0').map(({ power, name }) => [power, name]);
  expect(powers).toEqual([['guard', 'Guard the fallen wielder'], ['dance', 'Loose the weapon']]);
  const apprentice = fighter([worn('cutthroats-apprentice', 'main')]);
  // Cutthroat's apprentice dances 8 rounds twice per day with its own power instead of the dancing property's.
  expect(rowOf(apprentice, 'dance')).toMatchObject({ name: 'Dance' });
  expect(rowOf(apprentice, 'dance')?.propertyId).toBeUndefined();
});

test('disabling apg hides the APG items\' powers with the items', () => {
  const choices = fighter([worn('horn-of-antagonism'), worn('guarding-blade', 'main'), worn('daredevil-boots')]);
  expect(rowOf(choices, 'antagonize', 'e0')).toBeDefined();
  const off = { ...choices, disabledSources: ['apg'] };
  const rows = activationRows(catalogOf(off), off);
  expect(rows.filter(({ entryKey }) => entryKey === 'e0')).toEqual([]);
  // The Guarding blade is reprinted in Ultimate Equipment, so it stays with its powers.
  expect(rows.filter(({ entryKey }) => entryKey === 'e1').map(({ power }) => power)).toEqual(['guard', 'dance']);
  expect(rows.find(({ entryKey }) => entryKey === 'e2')?.power).toBe('daredevil');
});

test('the Crown of swords spends its pool each round on the attacker\'s timer and the empty bottle reads No charges left', () => {
  let choices = inEncounter(fighter([worn('crown-of-swords')]));
  choices = must(activate(catalogOf(choices), choices, request('e0', 'swords', 'a', { targets: ['Ogre'] }), ids('a'))).choices;
  expect(choices.session!.itemActivations).toMatchObject([{ target: { name: 'Ogre' }, label: 'Spiritual weapon attacks' }]);
  expect(balances(choices)).toEqual({ 'swords-rounds': 9 });
  choices = turn(choices);
  expect(balances(choices)).toEqual({ 'swords-rounds': 8 });
  const empty = fighter([{ ...worn('bottle-of-shadows'), activationState: { balances: { 'shadow-charges': 0 } } }]);
  expect(rowOf(empty, 'shadow')).toMatchObject({ unmet: 'No charges left' });
});
