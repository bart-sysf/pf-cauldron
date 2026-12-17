import { describe, expect, it } from 'vitest';
import { allSpellTexts } from '../src/catalog/spell-texts';
import { createCharacter } from '../src/engine/character';
import { cleanChoices, printSheet, type PrintOptions } from '../src/engine/print-sheet';
import { combatSummary } from '../src/engine/progression';
import { prepContext, preparationSlots } from '../src/engine/spell-preparation';
import { barbarian, cleric, coreCatalog, evaluate, withSession } from './seeds';

const all: PrintOptions = { spells: true, gear: true, companion: true, spellText: false };
const texts = allSpellTexts();
const sheet = (choices = barbarian(), options = all, withTexts = false) =>
  printSheet(coreCatalog, choices, options, withTexts ? texts : undefined);
const blessed = () => cleric({
  spells: { favorites: [], classes: { cleric: { prepared: [{ spellId: 'bless', slotLevel: 1, slot: 'regular', cast: true }], saved: [] } } },
});

it('builds the compact header, saves, AC parts and weapons', () => {
  const choices = barbarian();
  const result = evaluate(choices);
  const combat = combatSummary(coreCatalog, choices, result.progression);
  const compact = sheet(choices);
  expect(compact.header).toMatchObject({ level: 'Barbarian 3', race: 'Human' });
  const [fortitude] = compact.saves;
  expect(fortitude).toMatchObject({ name: 'Fortitude', ability: 'CON', base: '+3' });
  expect(Number(fortitude.total)).toBe(result.stats.fort);
  expect(Number(fortitude.total)).toBe(Number(fortitude.base) + Number(fortitude.abilityMod) + Number(fortitude.misc));
  expect(compact.ac.parts[0]).toEqual({ label: combat.acParts[0].label, value: '+4' });
  expect(compact.ac.parts[0].label).toMatch(/chain shirt/i);
  expect(compact.attackRow).toContainEqual({ label: 'Hit Die', value: 'd12' });
  expect(compact.weapons.find(({ name }) => /longbow/i.test(name))?.increments).toMatch(/^2× /);
  expect(compact.weapons.find(({ name }) => /greatsword/i.test(name))?.increments).toBeUndefined();
});

describe('compact sheet', () => {
  it('prints ranked skills and eligible untrained skills with their misc modifiers', () => {
    const { printedSkills } = sheet();
    expect(printedSkills.some(({ name }) => name === 'Acrobatics')).toBe(true);
    expect(printedSkills.some(({ name }) => /craft \(alchemy\)/i.test(name))).toBe(false);
    const arcana = printedSkills.find(({ name }) => /knowledge \(arcana\)/i.test(name));
    expect(arcana?.ranks ?? 0).toBe(evaluate(barbarian()).skills.find(({ id }) => id === 'knowledge-arcana')?.rank);
    const ranked = sheet(barbarian({ skillRanks: { 'knowledge-arcana': 1 } })).printedSkills;
    expect(ranked.find(({ name }) => /knowledge \(arcana\)/i.test(name))?.ranks).toBe(1);
    for (const skill of printedSkills) {
      expect(Number(skill.misc), skill.name).toBe(Number(skill.total) - skill.ranks - Number(skill.abilityMod));
    }
  });

  it('groups prepared copies of Bless and labels cantrips', () => {
    const choices = blessed();
    const state = choices.spells!.classes.cleric!;
    state.prepared.push({ ...state.prepared[0] });
    const [{ levels }] = sheet(choices).casters;
    expect(levels.find(({ level }) => level === 0)?.head).toBe('Cantrips (Level 0) — at will');
    const rows = levels.find(({ level }) => level === 1)?.rows.filter(({ spell }) => spell.id === 'bless');
    expect(rows).toEqual([expect.objectContaining({ uses: 2 })]);
  });

  it('leaves unavailable compact values empty or marked with a dash', () => {
    const empty = sheet(createCharacter());
    expect(empty.header.level).toBe('');
    expect(empty.saves.map(({ total }) => total)).toEqual(['—', '—', '—']);
    expect(empty.proficiencies.weapons).toBe('None');
  });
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

describe('situational bonuses on the print sheet', () => {
  it('prints every attack and save line, without "vs to", "vs on" or "always"', () => {
    const level = (picks: Record<string, string[]> = {}) => ({ classId: 'fighter', hitDieResult: 4, skillRanks: {}, picks, replacements: [] });
    const halfling = {
      ...createCharacter(), generation: { method: 'manual' as const }, creationStep: null, raceId: 'halfling', classId: 'fighter', favoredClassIds: ['fighter'],
      baseScores: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      picks: { 'level-one': ['low-profile'], 'fighter-bonus': ['dodge'] },
      advancement: [2, 3, 4, 5, 6, 7, 8, 9].map((at) => level({
        ...(at === 3 ? { 'level-feat:character:3': ['shake-it-off'] } : {}), ...(at === 5 ? { 'level-feat:character:5': ['strong-comeback'] } : {}),
        ...(at === 7 ? { 'level-feat:character:7': ['fearless-zeal-story'] } : {}), ...(at === 9 ? { 'level-feat:character:9': ['critical-focus'] } : {}),
        ...(at === 2 ? { 'fighter-bonus:fighter:2': ['mobility'] } : {}), ...(at === 4 ? { 'fighter-bonus:fighter:4': ['outflank'] } : {}),
        ...(at === 6 ? { 'fighter-bonus:fighter:6': ['throw-anything'] } : {}), ...(at === 8 ? { 'fighter-bonus:fighter:8': ['opening-volley'] } : {}),
      })),
    };
    // Open actions such as skill ranks are fine; no pick may fail a rule.
    expect(evaluate(halfling).mechanicalIssues.filter(({ message }) => /prerequisite|require|can't|cannot|not allowed|no longer/i.test(message))).toEqual([]);
    const printed = sheet(halfling);
    const lines = [...printed.saveNotes, ...printed.combatNotes];
    expect(lines).toContain('+4 circumstance attack to confirm critical hits (Critical Focus)');
    expect(lines.join('\n')).not.toMatch(/\bvs (to|on|for|always)\b|\balways\b/);
  });
});
