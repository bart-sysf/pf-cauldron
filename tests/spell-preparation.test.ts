import { describe, expect, it } from 'vitest';
import { coreCatalog as catalog } from '../src/catalog/core';
import { characterCatalog } from '../src/catalog/character-catalog';
import type { PreparedSpell } from '../src/engine/character';
import { classCasting } from '../src/engine/spell-progression';
import { createCharacter, evaluateCharacter } from '../src/engine/character';
import { actionGroups, dashboardActions } from '../src/engine/dashboard-actions';
import {
  clearAll, domainSpellMatches, fillDomainSlots, fillEmpty, findSpell, isChanged, load, preparationIssues, preparationSlots, prepare, remove,
  rename, replaceAt, saveAs, spellAvailability, spontaneousSpell, toggleDomain, update, type ClassSpells, type PrepContext,
} from '../src/engine/spell-preparation';

const none = new Set<string>();
function context(classId: string, level: number, score: number | null, features: string[], extra: Partial<PrepContext> = {}): PrepContext {
  const characterClass = catalog.classes.find(({ id }) => id === classId)!;
  const featureSet = new Set(features);
  const casting = classCasting(catalog, characterClass, level, score, featureSet, none)!;
  return {
    catalog, characterClass, casting, classLevel: level, abilityScore: score, features: featureSet, feats: none,
    alignment: 'Neutral Good', deityName: 'Sarenrae', deityAlignment: 'Neutral Good', ...extra,
  };
}
const cleric = (extra: Partial<PrepContext> = {}, features = ['cleric-domain-healing', 'cleric-domain-sun', 'cleric-channel-positive']) =>
  context('cleric', 5, 16, features, extra);
const spell = (id: string) => findSpell(catalog, id)!;
const empty: ClassSpells = { prepared: [], saved: [] };

describe('preparation slots', () => {
  it('splits the cleric 5 slots into regular and domain slots with save DCs', () => {
    expect(preparationSlots(cleric())).toEqual([
      { level: 0, regular: 4, domain: 0, school: 0, dc: 13 },
      { level: 1, regular: 4, domain: 1, school: 0, dc: 14 },
      { level: 2, regular: 3, domain: 1, school: 0, dc: 15 },
      { level: 3, regular: 2, domain: 1, school: 0, dc: 16 },
    ]);
  });
  it('gives a specialist wizard a school slot and a universalist none', () => {
    const evoker = context('wizard', 5, 18, ['wizard-school-evocation', 'wizard-opposition-enchantment', 'wizard-opposition-necromancy']);
    expect(preparationSlots(evoker).filter(({ level }) => level >= 1).every(({ school }) => school === 1)).toBe(true);
    expect(preparationSlots(context('wizard', 5, 18, ['wizard-school-universalist'])).every(({ school }) => school === 0)).toBe(true);
  });
  it('starts paladin preparation at level 4 without orisons, domain or school slots', () => {
    expect(context('paladin', 3, 14, [], { alignment: 'Lawful Good' }).casting).toBeUndefined();
    const paladin = context('paladin', 4, 14, [], { alignment: 'Lawful Good' });
    expect(preparationSlots(paladin)).toEqual([{ level: 1, regular: 1, domain: 0, school: 0, dc: 13 }]);
  });
});

describe('domain slots', () => {
  it('uses subdomain spell overrides and preserves replacement notes and alternate choices', () => {
    const ctx = context('cleric', 17, 20, ['cleric-domain-oceans', 'cleric-domain-purity']);
    const slots = fillDomainSlots([], ctx);
    expect(slots).toEqual(expect.arrayContaining([
      { slotLevel: 2, spellId: 'slipstream', slot: 'domain', domain: 'oceans' },
      { slotLevel: 3, spellId: 'water-walk', slot: 'domain', domain: 'oceans' },
      { slotLevel: 9, spellId: 'tsunami', slot: 'domain', domain: 'oceans' },
    ]));
    expect(slots.some(({ spellId }) => spellId === 'fog-cloud')).toBe(false);
    expect(prepare([], 'protection-from-evil', { level: 1, slot: 'domain' }, {}, ctx)).toMatchObject({ ok: true,
      prepared: [{ domain: 'purity', spellId: 'protection-from-evil' }] });
    expect(spellAvailability(spell('protection-from-good'), ctx, { level: 1, slot: 'domain' }).ok).toBe(false);
    const caves = context('cleric', 11, 18, ['cleric-domain-caves']);
    expect(fillDomainSlots([], caves)).toContainEqual({ slotLevel: 6, spellId: 'hungry-pit', slot: 'domain', domain: 'caves' });
    const archon = context('cleric', 11, 18, ['cleric-domain-archon-good']);
    expect(domainSpellMatches('planar-ally', archon)).toEqual([{ level: 6, domain: 'archon-good', note: 'Archon only.' }]);
  });

  it('keeps a disabled saved Ice preparation visible as a source conflict', () => {
    const filtered = characterCatalog(catalog, { disabledSources: ['apg'] });
    const ctx = context('cleric', 17, 20, ['cleric-domain-water'], { catalog: filtered });
    const saved: PreparedSpell[] = [{ slotLevel: 9, spellId: 'polar-ray', slot: 'domain', domain: 'ice' }];
    expect(preparationIssues(saved, ctx)).toEqual([
      expect.objectContaining({ message: expect.stringContaining("Pathfinder RPG Advanced Player's Guide, which is turned off") }),
    ]);
    expect(saved).toHaveLength(1);
  });
  it('fills each domain slot from the first domain and toggles to the other', () => {
    const ctx = cleric();
    const filled = fillDomainSlots([], ctx);
    expect(filled).toEqual([
      { slotLevel: 1, spellId: 'cure-light-wounds', slot: 'domain', domain: 'healing' },
      { slotLevel: 2, spellId: 'cure-moderate-wounds', slot: 'domain', domain: 'healing' },
      { slotLevel: 3, spellId: 'cure-serious-wounds', slot: 'domain', domain: 'healing' },
    ]);
    expect(fillDomainSlots(filled, ctx)).toBe(filled);
    expect(toggleDomain(filled, 2, ctx)[1]).toEqual({ slotLevel: 2, spellId: 'heat-metal', domain: 'sun', slot: 'domain' });
    expect(toggleDomain(toggleDomain(filled, 2, ctx), 2, ctx)).toEqual(filled);
  });
  it('fills the druid bond domain and offers no toggle', () => {
    const druid = context('druid', 3, 16, ['druid-bond-air']);
    const filled = fillDomainSlots([], druid);
    expect(filled.map((entry) => entry.domain)).toEqual(['air', 'air']);
    expect(toggleDomain(filled, 1, druid)).toBe(filled);
  });
});

describe('availability', () => {
  it('limits a domain spell to the domain slot', () => {
    expect(spellAvailability(spell('heat-metal'), cleric(), { level: 2, slot: 'regular' }))
      .toEqual({ ok: false, reason: 'Sun domain spell: domain slot only' });
    expect(spellAvailability(spell('heat-metal'), cleric(), { level: 2, slot: 'domain' })).toEqual({ ok: true });
    expect(spellAvailability(spell('bless'), cleric(), { level: 1, slot: 'domain' })).toEqual({ ok: false, reason: 'Not a domain spell' });
  });
  it('names the opposed alignment of the character, then the deity', () => {
    expect(spellAvailability(spell('protection-from-good'), cleric(), { level: 1, slot: 'regular' }))
      .toEqual({ ok: false, reason: 'Evil spell: your alignment is good' });
    const neutral = cleric({ alignment: 'Neutral', deityAlignment: 'Lawful Good' });
    expect(spellAvailability(spell('protection-from-good'), neutral, { level: 1, slot: 'regular' }))
      .toEqual({ ok: false, reason: 'Evil spell: Sarenrae is good' });
    expect(spellAvailability(spell('protection-from-good'), cleric({ alignment: 'Chaotic Evil', deityAlignment: 'Chaotic Evil' }), { level: 1, slot: 'regular' }))
      .toEqual({ ok: true });
  });
  it('reports a low ability score and a missing caster level', () => {
    const weak = context('cleric', 7, 13, ['cleric-domain-healing', 'cleric-domain-sun']);
    expect(spellAvailability(spell('cure-serious-wounds'), weak, { level: 3, slot: 'regular' })).toEqual({ ok: true });
    expect(spellAvailability(spell('cure-critical-wounds'), weak, { level: 4, slot: 'regular' }))
      .toEqual({ ok: false, reason: 'Needs Wisdom 14 for level 4 spells' });
    const lowLevel = cleric();
    expect(spellAvailability(spell('cure-critical-wounds'), lowLevel, { level: 4, slot: 'regular' }))
      .toEqual({ ok: false, reason: 'Level 4 spells from cleric level 7' });
  });
  it('requires wizard spells to be in the spellbook and the school slot to match', () => {
    const features = ['wizard-school-evocation', 'wizard-opposition-enchantment', 'wizard-opposition-necromancy'];
    const wizard = context('wizard', 5, 18, features, { alignment: 'Neutral', spellbook: new Set(['magic-missile', 'charm-person', 'mage-armor']) });
    expect(spellAvailability(spell('burning-hands'), wizard, { level: 1, slot: 'regular' })).toEqual({ ok: false, reason: 'Not in your spellbook' });
    expect(spellAvailability(spell('mage-armor'), wizard, { level: 1, slot: 'school' })).toEqual({ ok: false, reason: 'Not an evocation spell' });
    expect(spellAvailability(spell('magic-missile'), wizard, { level: 1, slot: 'school' })).toEqual({ ok: true });
    expect(spellAvailability(spell('charm-person'), wizard, { level: 1, slot: 'regular' }))
      .toEqual({ ok: true, note: 'Opposition school · uses 2 slots' });
  });
});

describe('prepare', () => {
  it('stores Bless with Extend and Silent in a level 3 slot', () => {
    const ctx = cleric({ feats: new Set(['extend-spell', 'silent-spell']) });
    const result = prepare([], 'bless', { level: 3, slot: 'regular' }, { metamagic: ['extend-spell', 'silent-spell'] }, ctx);
    expect(result).toEqual({ ok: true, prepared: [{ slotLevel: 3, spellId: 'bless', slot: 'regular', metamagic: ['extend-spell', 'silent-spell'] }] });
  });
  it('needs the metamagic feat and the matching slot level', () => {
    expect(prepare([], 'bless', { level: 2, slot: 'regular' }, { metamagic: ['extend-spell'] }, cleric()))
      .toEqual({ ok: false, message: "You don't have Extend Spell." });
    const ctx = cleric({ feats: new Set(['extend-spell']) });
    expect(prepare([], 'bless', { level: 3, slot: 'regular' }, { metamagic: ['extend-spell'] }, ctx))
      .toEqual({ ok: false, message: 'That fills a level 2 slot.' });
  });
  it('heightens a spell to the chosen level', () => {
    const ctx = cleric({ feats: new Set(['heighten-spell']) });
    const result = prepare([], 'bless', { level: 3, slot: 'regular' }, { metamagic: ['heighten-spell'], heightenTo: 3 }, ctx);
    expect(result).toMatchObject({ ok: true, prepared: [{ slotLevel: 3, metamagic: ['heighten-spell'], heightenTo: 3 }] });
    expect(prepare([], 'bless', { level: 3, slot: 'regular' }, { metamagic: ['heighten-spell'] }, ctx)).toMatchObject({ ok: false });
  });
  it('refuses a full level and allows the same spell twice', () => {
    const ctx = cleric();
    let prepared: PreparedSpell[] = [];
    for (let i = 0; i < 2; i++) {
      const next = prepare(prepared, 'bless', { level: 1, slot: 'regular' }, {}, ctx);
      if (!next.ok) throw new Error(next.message);
      prepared = next.prepared;
    }
    expect(prepared).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      const next = prepare(prepared, 'shield-of-faith', { level: 1, slot: 'regular' }, {}, ctx);
      if (next.ok) prepared = next.prepared;
    }
    expect(prepare(prepared, 'bless', { level: 1, slot: 'regular' }, {}, ctx)).toEqual({ ok: false, message: 'No free level 1 slot' });
  });
  it('stores an opposition spell as two entries', () => {
    const features = ['wizard-school-evocation', 'wizard-opposition-enchantment', 'wizard-opposition-necromancy'];
    const wizard = context('wizard', 5, 18, features, { alignment: 'Neutral', spellbook: new Set(['charm-person']) });
    const result = prepare([], 'charm-person', { level: 1, slot: 'regular' }, {}, wizard);
    expect(result).toMatchObject({ ok: true, prepared: [{ spellId: 'charm-person' }, { spellId: 'charm-person' }] });
  });
});

describe('replace a prepared spell', () => {
  it('swaps the spell in place and keeps the slot position', () => {
    const ctx = cleric();
    const prepared: PreparedSpell[] = [
      { slotLevel: 1, spellId: 'bless', slot: 'regular' },
      { slotLevel: 1, spellId: 'bless', slot: 'regular' },
      { slotLevel: 1, spellId: 'bless', slot: 'regular' },
      { slotLevel: 1, spellId: 'bless', slot: 'regular' },
    ];
    expect(prepare(prepared, 'shield-of-faith', { level: 1, slot: 'regular' }, {}, ctx)).toMatchObject({ ok: false });
    expect(replaceAt(prepared, 1, 'shield-of-faith', {}, ctx)).toEqual({
      ok: true, index: 1,
      prepared: [prepared[0], { slotLevel: 1, spellId: 'shield-of-faith', slot: 'regular' }, prepared[2], prepared[3]],
    });
  });
  it('keeps the original spell when the replacement does not fit', () => {
    const prepared: PreparedSpell[] = [{ slotLevel: 1, spellId: 'bless', slot: 'regular' }];
    expect(replaceAt(prepared, 0, 'spiritual-weapon', {}, cleric())).toMatchObject({ ok: false });
  });
});

describe('spontaneous spells', () => {
  it('finds the highest cure, inflict or summon spell of a level', () => {
    expect(spontaneousSpell(2, cleric())?.id).toBe('cure-moderate-wounds');
    expect(spontaneousSpell(2, cleric({}, ['cleric-domain-healing', 'cleric-domain-sun', 'cleric-channel-negative']))?.id).toBe('inflict-moderate-wounds');
    expect(spontaneousSpell(2, cleric({}, ['cleric-domain-healing']))).toBeUndefined();
    expect(spontaneousSpell(3, context('druid', 5, 16, ['druid-bond-air']))?.name).toBe("Summon Nature's Ally III");
    expect(spontaneousSpell(1, context('wizard', 5, 16, []))).toBeUndefined();
  });
});

describe('fill empty and clear all', () => {
  it('fills favorites by level without replacing, and reports what stays open', () => {
    const ctx = cleric();
    const start: PreparedSpell[] = [{ slotLevel: 1, spellId: 'bless', slot: 'regular' }];
    const result = fillEmpty(start, ['shield-of-faith', 'bless', 'protection-from-good', 'light'], ctx);
    expect(result.prepared.filter((entry) => entry.slot === 'domain')).toHaveLength(3);
    expect(result.prepared).toContainEqual({ slotLevel: 1, spellId: 'shield-of-faith', slot: 'regular' });
    expect(result.prepared).toContainEqual({ slotLevel: 0, spellId: 'light', slot: 'regular' });
    expect(result.prepared.filter((entry) => entry.spellId === 'bless')).toHaveLength(1);
    expect(result.prepared.some((entry) => entry.spellId === 'protection-from-good')).toBe(false);
    expect(result.prepared[0]).toBe(start[0]);
    expect(result.filled).toBe(result.prepared.length - 1);
    expect(result.open).toBe(4 + 4 + 3 + 2 - (result.prepared.length - 3));
  });
  it('clears everything except domain slots', () => {
    const prepared = [...fillDomainSlots([], cleric()), { slotLevel: 1, spellId: 'bless', slot: 'regular' as const }];
    expect(clearAll(prepared)).toHaveLength(3);
  });
});

describe('validation', () => {
  it('reports overfull levels, unavailable spells and missing metamagic feats', () => {
    const ctx = cleric();
    const prepared: PreparedSpell[] = [
      { slotLevel: 3, spellId: 'bless', slot: 'regular', metamagic: ['extend-spell'] },
      { slotLevel: 3, spellId: 'prayer', slot: 'regular' },
      { slotLevel: 3, spellId: 'dispel-magic', slot: 'regular' },
      { slotLevel: 1, spellId: 'protection-from-good', slot: 'regular' },
    ];
    const messages = preparationIssues(prepared, ctx).map(({ message }) => message);
    expect(messages).toContain('Level 3 has 1 spell more than its slots');
    expect(messages).toContain("Protection from Good can't be prepared: Evil spell: your alignment is good");
    expect(messages).toContain('Extended Bless needs Extend Spell');
    expect(preparationIssues(fillDomainSlots([], ctx), ctx)).toEqual([]);
  });
});

describe('saved sets', () => {
  const ctx = cleric({ feats: new Set(['extend-spell']) });
  const base: ClassSpells = { prepared: [
    ...fillDomainSlots([], ctx),
    { slotLevel: 1, spellId: 'bless', slot: 'regular' },
  ], saved: [] };
  it('saves, detects changes, updates, renames and removes', () => {
    const saved = saveAs(base, '  Dungeon crawl ', 'a');
    if (!saved.ok) throw new Error(saved.message);
    expect(saved.state).toMatchObject({ basedOn: 'a', saved: [{ id: 'a', name: 'Dungeon crawl' }] });
    expect(isChanged(saved.state)).toBe(false);
    expect(isChanged({ ...saved.state, prepared: [...saved.state.prepared].reverse() })).toBe(false);
    const changed = { ...saved.state, prepared: saved.state.prepared.slice(1) };
    expect(isChanged(changed)).toBe(true);
    const updated = update(changed, 'a');
    expect(updated.ok && isChanged(updated.state)).toBe(false);
    expect(saveAs(saved.state, 'dungeon CRAWL', 'b')).toEqual({ ok: false, message: 'A saved preparation with that name exists.' });
    expect(saveAs(saved.state, '', 'b')).toMatchObject({ ok: false });
    expect(saveAs(saved.state, 'x'.repeat(41), 'b')).toMatchObject({ ok: false });
    const renamed = rename(saved.state, 'a', 'Travel day');
    expect(renamed.ok && renamed.state.saved[0].name).toBe('Travel day');
    expect(remove(saved.state, 'a')).toEqual({ prepared: saved.state.prepared, saved: [] });
  });
  it('loads a set and drops entries that no longer fit, naming them', () => {
    const state: ClassSpells = { prepared: [], saved: [{ id: 's', name: 'Undead hunt', prepared: [
      { slotLevel: 1, spellId: 'bless', slot: 'regular' },
      { slotLevel: 1, spellId: 'protection-from-good', slot: 'regular' },
      { slotLevel: 3, spellId: 'prayer', slot: 'regular', metamagic: ['silent-spell'] },
    ] }] };
    const loaded = load(state, 's', ctx);
    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.dropped).toEqual(['Protection from Good', 'Prayer']);
    expect(loaded.state.basedOn).toBe('s');
    expect(loaded.state.prepared.map((entry) => entry.spellId)).toEqual(['bless', 'cure-light-wounds', 'cure-moderate-wounds', 'cure-serious-wounds']);
  });
});

describe('saved preparations on the character', () => {
  const base = () => ({
    ...createCharacter(), generation: { method: 'manual' as const }, creationStep: null, raceId: 'human', classId: 'cleric',
    favoredClassIds: ['cleric'], deityId: 'sarenrae', alignment: 'Neutral Good',
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 14, cha: 10 },
    picks: { 'human-adjustment': ['racial-wis'], 'cleric-domain:cleric:1': ['cleric-domain-healing', 'cleric-domain-sun'], 'cleric-channel:cleric:1': ['cleric-channel-positive'] },
  });
  it('adds spell issues to the open actions under a Spells group', () => {
    const choices = { ...base(), spells: { favorites: [], classes: { cleric: { saved: [], prepared: [
      { slotLevel: 1, spellId: 'protection-from-good', slot: 'regular' as const },
      { slotLevel: 1, spellId: 'bless', slot: 'regular' as const, metamagic: ['extend-spell'] },
    ] } } } };
    const result = evaluateCharacter(catalog, choices);
    const spells = result.mechanicalIssues.filter(({ field }) => field.startsWith('spells:'));
    expect(spells.map(({ message }) => message)).toEqual([
      "Protection from Good can't be prepared: Evil spell: your alignment is good",
      'Extended Bless needs Extend Spell',
    ]);
    expect(actionGroups(dashboardActions(result)).map(({ label }) => label)).toContain('Spells');
  });
  it('has no spell issues without saved preparations', () => {
    expect(evaluateCharacter(catalog, base()).mechanicalIssues.filter(({ field }) => field.startsWith('spells:'))).toEqual([]);
  });
});
