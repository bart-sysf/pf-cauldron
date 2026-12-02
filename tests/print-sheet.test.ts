import { describe, expect, it } from 'vitest';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter } from '../src/engine/character';
import { cleanChoices, printSheet, type PrintOptions } from '../src/engine/print-sheet';
import { prepContext, preparationSlots } from '../src/engine/spell-preparation';
import { barbarian, cleric, coreCatalog, evaluate, withSession } from './seeds';

const all: PrintOptions = { spells: true, gear: true, companion: true, spellText: false };
const texts = allSpellTexts();
const sheet = (choices = barbarian(), options = all, withTexts = false) =>
  printSheet(coreCatalog, choices, options, withTexts ? texts : undefined);
const blessed = () => cleric({
  spells: { favorites: [], classes: { cleric: { prepared: [{ spellId: 'bless', slotLevel: 1, slot: 'regular', cast: true }], saved: [] } } },
});

describe('clean state', () => {
  it('ignores the session, active toggles and fatigue', () => {
    const played = sheet(withSession(barbarian({ activeStates: ['rage'] }), { damage: 7, effects: ['fatigued'] }));
    const fresh = sheet(barbarian());
    expect(played.combat).toEqual(fresh.combat);
    expect(played.abilities).toEqual(fresh.abilities);
    expect(played.hp).toBe(String(evaluate(barbarian()).stats.hp));
  });

  it('drops cast flags without changing its input', () => {
    const choices = blessed();
    const before = structuredClone(choices);
    const clean = cleanChoices(choices);
    expect(clean.spells?.classes.cleric?.prepared[0]).not.toHaveProperty('cast');
    expect(clean.session).toBeUndefined();
    expect(clean.activeStates).toEqual([]);
    expect(choices).toEqual(before);
  });
});

describe('attacks', () => {
  it('lists the equipped greatsword and the carried longbow with its ammunition', () => {
    const { attacks } = sheet();
    expect(attacks.map(({ name }) => name)).toEqual(expect.arrayContaining([expect.stringMatching(/Greatsword/i), expect.stringMatching(/Longbow/i)]));
    expect(attacks.find(({ name }) => /longbow/i.test(name))?.ammo).toContain('×38');
  });
});

describe('features', () => {
  it('prints tick boxes only for daily uses from 1 to 20', () => {
    const items = sheet(cleric()).features.flatMap(({ items }) => items);
    expect(items.some(({ boxes }) => boxes > 0)).toBe(true);
    const features = evaluate(cleric()).features;
    for (const feature of features) {
      const item = items.find(({ name }) => name === feature.name);
      const ticks = feature.usesPer === 'day' && feature.usesMax !== undefined && feature.usesMax >= 1 && feature.usesMax <= 20 ? feature.usesMax : 0;
      expect(item?.boxes, feature.name).toBe(ticks);
    }
  });
});

describe('spells', () => {
  it('builds a cleric block with slots, domain marks and DCs', () => {
    const { casters } = sheet(cleric());
    expect(casters).toHaveLength(1);
    const [caster] = casters;
    expect(caster).toMatchObject({ classId: 'cleric', ability: 'Wis' });
    const choices = cleric();
    const ctx = prepContext(coreCatalog, choices, evaluate(choices).progression, 'cleric')!;
    const slots = preparationSlots(ctx);
    expect(caster.levels.map(({ dc }) => dc)).toEqual(slots.map(({ dc }) => dc));
    expect(caster.levels.filter(({ level }) => level >= 1).every(({ marks }) => marks.includes('D'))).toBe(true);
  });

  it('prints no casters when spells are off', () => {
    expect(sheet(cleric(), { ...all, spells: false }).casters).toEqual([]);
  });

  it('lists a prepared spell with a stat line from its text', () => {
    const level1 = (withTexts: boolean) => sheet(blessed(), all, withTexts).casters[0].levels.find(({ level }) => level === 1)!;
    const entry = level1(true).spells.find(({ spell }) => spell.id === 'bless');
    expect(entry?.box).toBe(true);
    expect(entry?.spell.line).not.toBe('');
    expect(level1(false).spells.find(({ spell }) => spell.id === 'bless')?.spell.line).toBe('');
  });

  it('adds the appendix only with spell text and texts', () => {
    expect(sheet(blessed(), all, true).appendix).toEqual([]);
    expect(sheet(blessed(), { ...all, spellText: true }, false).appendix).toEqual([]);
    const appendix = sheet(blessed(), { ...all, spellText: true }, true).appendix;
    expect(appendix.map(({ id }) => id)).toContain('bless');
    expect(appendix.find(({ id }) => id === 'bless')?.description.length).toBeGreaterThan(0);
  });
});

describe('gear', () => {
  it('groups equipped and carried gear with the load limits', () => {
    const { gear } = sheet();
    expect(gear?.groups.map(({ label }) => label)).toEqual(['Equipped', 'Carried']);
    const { light, medium, heavy } = evaluate(barbarian()).equipment.load.limits;
    expect(gear?.load.limits).toBe(`Light ${light} · Medium ${medium} · Heavy ${heavy} lb.`);
  });

  it('omits gear when the option is off', () => {
    expect(sheet(barbarian(), { ...all, gear: false }).gear).toBeUndefined();
  });
});

describe('availability', () => {
  it('has no spells for a barbarian', () => {
    expect(sheet().available.spells).toBe(false);
  });

  it('opens an empty character with dashes', () => {
    const empty = sheet(createCharacter());
    expect(empty.available).toMatchObject({ spells: false, gear: false, companion: false });
    const value = (label: string) => empty.combat.find((row) => row.label === label)?.value;
    for (const label of ['BAB', 'Melee', 'CMB', 'CMD', 'Fortitude', 'Reflex', 'Will', 'Speed']) expect(value(label), label).toBe('—');
    expect(empty.name).toBe('Unnamed character');
  });
});
