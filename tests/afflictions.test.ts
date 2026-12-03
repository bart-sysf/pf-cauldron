import { expect, it } from 'vitest';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type TableSession } from '../src/engine/character';
import {
  addAbilityLoss, addAffliction, afflictionLine, clearAbilityLoss, lowerAbilityLoss, removeAffliction, reportSave, type Affliction,
} from '../src/engine/afflictions';
import { endEncounter, rest, startEncounter } from '../src/engine/session';
import { createCharacterStorage } from '../src/storage/character-storage';
import { inventoryOf, owned } from './helpers';
import { barbarian } from './seeds';

const spider = (session: TableSession = emptySession(), id = 'a1') => addAffliction(session, coreCatalog, { itemId: 'medium-spider-venom' }, id);
const only = (session: TableSession): Affliction => session.afflictions![0];

it('ends an affliction resisted on the initial save', () => {
  const added = spider();
  expect(only(added)).toMatchObject({ name: 'Medium spider venom', dc: 14, doses: 1, phase: 'initial', left: 4, total: 4, cure: 1, streak: 0 });
  expect(afflictionLine(only(added))).toBe('Initial save: Fort DC 14');
  const result = reportSave(added, 'a1', true);
  expect(result).toMatchObject({ ended: 'resisted', message: 'You resist Medium spider venom.' });
  expect(result.session.afflictions).toEqual([]);
});

it('counts down the ongoing saves and expires', () => {
  const failed = reportSave(spider(), 'a1', false);
  expect(failed.ended).toBeUndefined();
  expect(failed.damage).toEqual([{ target: 'str', amount: '1d2' }]);
  expect(failed.message).toBe('Medium spider venom: 1d2 Str damage.');
  expect(only(failed.session)).toMatchObject({ phase: 'ongoing', failures: 1, left: 4 });
  expect(afflictionLine(only(failed.session))).toBe('Save every round · 4 left · cure: 1 save in a row');
  let session = failed.session;
  for (let save = 0; save < 3; save += 1) session = reportSave(session, 'a1', false).session;
  expect(only(session)).toMatchObject({ left: 1, failures: 4, streak: 0 });
  const last = reportSave(session, 'a1', false);
  expect(last.ended).toBe('expired');
  expect(last.message).toBe('Medium spider venom: 1d2 Str damage. Medium spider venom has run its course.');
  expect(last.session.afflictions).toEqual([]);
});

it('cures after the needed saves in a row', () => {
  let session = reportSave(addAffliction(emptySession(), coreCatalog, { itemId: 'wyvern-poison' }, 'w'), 'w', false).session;
  expect(afflictionLine(only(session))).toBe('Save every round · 6 left · cure: 2 saves in a row');
  session = reportSave(session, 'w', true).session;
  expect(afflictionLine(only(session))).toBe('Save every round · 5 left · cure: 2 saves in a row (1 so far)');
  session = reportSave(session, 'w', false).session;
  expect(only(session).streak).toBe(0);
  session = reportSave(session, 'w', true).session;
  const cured = reportSave(session, 'w', true);
  expect(cured).toMatchObject({ ended: 'cured', message: 'Cured of Wyvern poison.' });
  expect(cured.session.afflictions).toEqual([]);
});

it('shows an unending poison and its onset', () => {
  const session = addAffliction(emptySession(), coreCatalog, { itemId: 'kings-sleep' }, 'k');
  expect(only(session)).toMatchObject({ onset: '1 day', every: { count: 1, unit: 'day' } });
  expect(only(session).left).toBeUndefined();
  expect(afflictionLine(only(session))).toBe('Onset 1 day · Initial save: Fort DC 19');
  const failed = reportSave(session, 'k', false).session;
  expect(afflictionLine(only(failed))).toBe('Save every day · until cured · cure: 2 saves in a row');
  expect(only(reportSave(failed, 'k', false).session).left).toBeUndefined();
});

it('ends a poison without a frequency after its effect', () => {
  const result = reportSave(addAffliction(emptySession(), coreCatalog, { itemId: 'oil-of-taggit' }, 't'), 't', false);
  expect(result).toMatchObject({ ended: 'expired', message: 'Oil of taggit: Unconscious for 1d3 hours. Oil of taggit has run its course.' });
  expect(result.session.afflictions).toEqual([]);
});

it('stacks doses of the same poison', () => {
  let session = reportSave(spider(), 'a1', false).session;
  session = spider(session, 'a2');
  session = spider(session, 'a3');
  expect(session.afflictions).toHaveLength(1);
  expect(only(session)).toMatchObject({ dc: 18, doses: 3, left: 8 });
  expect(afflictionLine(only(session))).toBe('Fort DC 18 · 3 doses · Save every round · 8 left · cure: 1 save in a row');
  const kings = addAffliction(addAffliction(emptySession(), coreCatalog, { itemId: 'kings-sleep' }, 'k'), coreCatalog, { itemId: 'kings-sleep', doses: 2 }, 'k2');
  expect(only(kings)).toMatchObject({ dc: 23, doses: 3 });
  expect(only(kings).left).toBeUndefined();
});

it('takes the rolled number of saves for dice saves and a preserved dose DC', () => {
  const session = addAffliction(emptySession(), coreCatalog, { itemId: 'jackalroot-essence', saves: 5, dc: 20 }, 'j');
  expect(only(session)).toMatchObject({ dc: 20, left: 5, total: 5 });
});

it('adds a poison entered by hand', () => {
  const session = addAffliction(emptySession(), coreCatalog, {
    manual: { name: 'Swamp ooze', dc: 15, every: { count: 1, unit: 'minute' }, cure: 2, effect: 'Sickened' },
  }, 'm');
  expect(only(session)).toMatchObject({ name: 'Swamp ooze', dc: 15, doses: 1, phase: 'initial', cure: 2, effect: 'Sickened' });
  expect(only(session).left).toBeUndefined();
  expect(only(session).itemId).toBeUndefined();
  const failed = reportSave(session, 'm', false);
  expect(failed.damage).toEqual([]);
  expect(afflictionLine(only(failed.session))).toBe('Save every minute · until cured · cure: 2 saves in a row');
  const plain = addAffliction(emptySession(), coreCatalog, { manual: { name: 'Sting', dc: 12, every: { count: 10, unit: 'minute' }, saves: 3, effect: 'Pain' } }, 'p');
  const ongoing = reportSave(plain, 'p', false).session;
  expect(afflictionLine(only(ongoing))).toBe('Save every 10 minutes · 3 left · no cure');
  expect(removeAffliction(ongoing, 'p').afflictions).toEqual([]);
});

it('picks the initial and secondary damage', () => {
  const session = addAffliction(emptySession(), coreCatalog, { itemId: 'burnt-othur-fumes' }, 'b');
  const first = reportSave(session, 'b', false);
  expect(first.damage).toEqual([{ target: 'con', amount: 1, drain: true, when: 'initial' }]);
  const second = reportSave(first.session, 'b', false);
  expect(second.damage).toEqual([{ target: 'con', amount: '1d3', when: 'secondary' }]);
  const sassone = reportSave(addAffliction(emptySession(), coreCatalog, { itemId: 'sassone-leaf-residue' }, 's'), 's', false);
  expect(sassone.damage).toEqual([{ target: 'hp', amount: '2d12', when: 'initial' }]);
});

it('keeps afflictions through rest and the end of an encounter', () => {
  const session = { ...reportSave(spider(), 'a1', false).session, abilityDrain: { con: 2 } };
  const rested = rest(coreCatalog, barbarian({ session }), 0);
  expect(rested.session!.afflictions).toEqual(session.afflictions);
  const fought = endEncounter(coreCatalog, barbarian({ session: startEncounter(session) }), {}).choices;
  expect(fought.session!.afflictions).toEqual(session.afflictions);
  expect(fought.session!.abilityDrain).toEqual({ con: 2 });
});

it('applies ability damage and drain to the sheet', () => {
  const sheet = (session: Partial<TableSession>) => evaluateCharacter(coreCatalog, barbarian({ session: { ...emptySession(), ...session } }));
  const base = sheet({});
  expect(base.currentAbilities.con).toMatchObject({ score: 14, modifier: 2 });
  const damaged = sheet({ abilityDamage: { con: 3 } });
  expect(damaged.currentAbilities.con).toMatchObject({ score: 14, modifier: 1 });
  expect(damaged.stats.hp).toBe(base.stats.hp! - 3);
  expect(sheet({ abilityDamage: { con: 1 } }).currentAbilities.con).toMatchObject({ score: 14, modifier: 2 });
  expect(sheet({ abilityDrain: { con: 2 } }).currentAbilities.con).toMatchObject({ score: 12, modifier: 1 });
});

it('adds, lowers and clears ability damage and drain', () => {
  let session = addAbilityLoss(emptySession(), 'con', 3, false);
  session = addAbilityLoss(session, 'con', 2, false);
  session = addAbilityLoss(session, 'con', 2, true);
  expect(session).toMatchObject({ abilityDamage: { con: 5 }, abilityDrain: { con: 2 } });
  expect(addAbilityLoss(session, 'str', 200, false).abilityDamage).toEqual({ con: 5, str: 99 });
  session = lowerAbilityLoss(session, 'con', false, 1);
  expect(session.abilityDamage).toEqual({ con: 4 });
  expect(lowerAbilityLoss(session, 'con', true, 5).abilityDrain).toEqual({});
  expect(clearAbilityLoss(session, 'con', false).abilityDamage).toEqual({});
});

it('heals ability damage on rest by the preset multiplier', () => {
  const session = { ...emptySession(), abilityDamage: { con: 5, str: 1 }, abilityDrain: { wis: 2 } };
  const night = rest(coreCatalog, barbarian({ session }), 0).session!;
  expect(night.abilityDamage).toEqual({ con: 4 });
  expect(night.abilityDrain).toEqual({ wis: 2 });
  expect(rest(coreCatalog, barbarian({ session }), 0, 0, 24, undefined, 4).session!.abilityDamage).toEqual({ con: 1 });
  const poisoned = { ...reportSave(spider(), 'a1', false).session, abilityDamage: { con: 5, str: 2 } };
  expect(rest(coreCatalog, barbarian({ session: poisoned }), 0, 0, 8, undefined, 2).session!.abilityDamage).toEqual({ con: 3, str: 2 });
});

it('stores the new session and inventory fields', () => {
  const storage = createCharacterStorage({ rulesetVersion: 'pf1e:advancement:1', sourceVersions: { core: '2.0.0' } });
  const session = { ...reportSave(spider(), 'a1', false).session, abilityDamage: { con: 3 }, abilityDrain: { str: 1 } };
  const choices = {
    ...createCharacter(), session,
    inventory: inventoryOf([
      owned('longsword', 'carried', { poisoned: { itemId: 'medium-spider-venom', dc: 14 } }),
      owned('antivenom', 'carried', { poisonId: 'arsenic' }),
      owned('giant-wasp-poison', 'carried', { harvested: '2026-12-03T14:05:00.000Z', poisonDc: 20 }),
    ]),
  };
  const record = storage.exportRecord('poisoned', choices);
  expect(storage.readRecord(record)).toEqual(record);
  const bad = (change: (copy: typeof record) => void) => {
    const copy = structuredClone(record);
    change(copy);
    return storage.readRecord(copy);
  };
  const entries = (copy: typeof record) => copy.choices.inventory!.entries;
  const affliction = (copy: typeof record) => copy.choices.session!.afflictions![0] as unknown as Record<string, unknown>;
  expect(bad((copy) => { entries(copy)[0].poisoned = { itemId: '', dc: 14 }; })).toBeUndefined();
  expect(bad((copy) => { entries(copy)[0].poisoned = { itemId: 'x', dc: 0 }; })).toBeUndefined();
  expect(bad((copy) => { entries(copy)[1].poisonId = 7 as never; })).toBeUndefined();
  expect(bad((copy) => { entries(copy)[2].harvested = 'yesterday'; })).toBeUndefined();
  expect(bad((copy) => { entries(copy)[2].poisonDc = 0; })).toBeUndefined();
  expect(bad((copy) => { copy.choices.session!.abilityDamage = { con: 0 }; })).toBeUndefined();
  expect(bad((copy) => { copy.choices.session!.abilityDamage = { luck: 2 } as never; })).toBeUndefined();
  expect(bad((copy) => { copy.choices.session!.abilityDrain = { str: 100 }; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).phase = 'later'; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).dc = 'high'; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).doses = 0; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).every = { count: 1, unit: 'week' }; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).damage = [{ target: 'luck', amount: 1 }]; })).toBeUndefined();
  expect(bad((copy) => { affliction(copy).name = ''; })).toBeUndefined();
  expect(bad((copy) => { copy.choices.session!.afflictions = {} as never; })).toBeUndefined();
});

it('keeps a higher dose DC when stacking and refuses dice saves without a roll', () => {
  const plain = spider();
  const stacked = addAffliction(plain, coreCatalog, { itemId: 'medium-spider-venom', dc: 16 }, 'a2');
  expect(only(stacked)).toMatchObject({ dc: 18, doses: 2 });
  const none = emptySession();
  expect(addAffliction(none, coreCatalog, { itemId: 'jackalroot-essence' }, 'j')).toBe(none);
});
