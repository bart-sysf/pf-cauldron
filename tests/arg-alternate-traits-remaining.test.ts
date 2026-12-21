import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, emptySession, evaluateCharacter, type CharacterChoices } from '../src/engine/character';
import { rest, spendUse, spentUseCount } from '../src/engine/session';
import fixture from './fixtures/arg-alternate-traits-remaining.json';

const dwarfGrant = 'apg-dwarf-alternate-traits';
const character = (raceId: string, picks: Record<string, string[]> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices => ({
  ...createCharacter(), generation: { method: 'manual' }, creationStep: null, name: 'Aster Vale', raceId, classId: 'fighter',
  alignment: 'Neutral', favoredClassIds: ['fighter'],
  baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, skillRanks: {},
  picks: { 'favored-benefit': ['favored-hp'], ...picks }, ...extra,
});
const off = (...disabledSources: string[]) => ({ disabledSources } as Partial<CharacterChoices>);
const sheet = (choices: CharacterChoices) => evaluateCharacter(characterCatalog(coreCatalog, choices), choices);
const ids = (choices: CharacterChoices) => sheet(choices).features.map(({ id }) => id);
const slotOf = (choices: CharacterChoices, id: string) => sheet(choices).choiceGroups.flatMap(({ slots }) => slots).find((entry) => entry.id === id);
const feature = (result: ReturnType<typeof sheet>, id: string) => result.features.find((entry) => entry.id === id);
const skill = (result: ReturnType<typeof sheet>, id: string) => result.skills.find((entry) => entry.id === id)!;
const grantOf = (race: string) => ['dwarf', 'gnome', 'half-elf', 'half-orc', 'halfling', 'human'].includes(race) ? `apg-${race}-alternate-traits` : `arg-${race}-alternate-traits`;
const levels = (count: number) => Array.from({ length: count }, () => ({ classId: 'fighter', hitDieResult: 1, skillRanks: {}, picks: {}, replacements: [] }));

it('Giant Hunter shares the dwarf alternate trait slot with Ancient Enmity', () => {
  expect(slotOf(character('dwarf'), dwarfGrant)?.options.map(({ id }) => id)).toContain('arg-dwarf-giant-hunter');
  const both = character('dwarf', { [dwarfGrant]: ['apg-dwarf-ancient-enmity', 'arg-dwarf-giant-hunter'] });
  expect(ids(both)).toContain('dwarf-ancient-enmity');
  expect(ids(both)).not.toContain('arg-dwarf-giant-hunter');
  const slot = slotOf(both, dwarfGrant)!;
  expect(slot.selected.map(({ reason }) => reason)).toEqual([undefined, expect.stringContaining('Hatred')]);
  const cleared = character('dwarf', { [dwarfGrant]: ['arg-dwarf-giant-hunter'] });
  expect(ids(cleared)).toContain('arg-dwarf-giant-hunter');
  expect(ids(cleared)).not.toContain('dwarf-hatred');
  expect(ids(character('dwarf'))).toContain('dwarf-hatred');
});

// The reviewed inventory: entries per race, from the spec.
const inventoryCounts: Record<string, number> = {
  dwarf: 17, gnome: 12, 'half-elf': 9, 'half-orc': 14, halfling: 13, human: 15, aasimar: 9, dhampir: 3, drow: 6, fetchling: 5, goblin: 7,
  hobgoblin: 9, ifrit: 8, kobold: 4, orc: 4, oread: 8, ratfolk: 4, sylph: 8, tengu: 4, tiefling: 7, undine: 9, changeling: 3, duergar: 4,
  gillman: 3, grippli: 4, kitsune: 2, nagaji: 1, samsaran: 1, strix: 5, suli: 1, svirfneblin: 2, vanara: 2, vishkanya: 2, wayang: 1,
};

describe('source ledger', () => {
  const text = readFileSync(new URL('../src/data/pf1e/arg/ALTERNATE-TRAITS.md', import.meta.url), 'utf8');
  const rows = text.split('\n').filter((line) => /^\| [a-z-]+ \| \[/.test(line)).map((line) => {
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim());
    return { race: cells[0]!, name: cells[1]!.replace(/^\[(.*)\]\(.*\)$/, '$1'), replaces: cells[2]!, disposition: cells[3]!, ids: cells[4]!, reason: cells[6]! };
  });
  const byDisposition = (disposition: string) => rows.filter((row) => row.disposition === disposition);

  it('reconciles the 206 reviewed entries (Plagueborn is not part of it: APG-only)', () => {
    expect(rows.length).toBe(206);
    expect(byDisposition('added')).toHaveLength(151);
    expect(byDisposition('reprinted')).toHaveLength(42);
    expect(byDisposition('deferred')).toHaveLength(13);
    const perRace: Record<string, number> = {};
    for (const row of rows) perRace[row.race] = (perRace[row.race] ?? 0) + 1;
    expect(perRace).toEqual(inventoryCounts);
    expect(text).toContain('Totals: 206 entries, 151 added, 42 reprinted, 13 deferred.');
  });

  it('matches each disposition to the catalog', () => {
    for (const row of byDisposition('added')) {
      const [optionId] = row.ids.split(', ');
      const option = coreCatalog.choiceOptions.find(({ id }) => id === optionId);
      expect(option, optionId).toBeDefined();
      expect(coreCatalog.sourceIdByKind['choice-options'][optionId!]).toBe('arg');
      // The Replaces cell is the union of the replaces of the listed options that have one, distinct and in listing order.
      const listedReplaces = row.ids.split(', ')
        .map((id) => coreCatalog.choiceOptions.find((entry) => entry.id === id)?.replaces)
        .filter((replaces): replaces is string[] => replaces !== undefined)
        .flat();
      expect([...new Set(listedReplaces)].join(', ')).toBe(row.replaces);
      for (const id of row.ids.split(', ')) {
        const known = coreCatalog.features.some((entry) => entry.id === id) || coreCatalog.choiceOptions.some((entry) => entry.id === id);
        expect(known, id).toBe(true);
      }
    }
    for (const row of byDisposition('reprinted')) {
      const [optionId] = row.ids.split(', ');
      expect(coreCatalog.sourceIdByKind['choice-options'][optionId!], optionId).toBe('apg');
      expect(coreCatalog.reprintedIn['choice-options']?.[optionId!], optionId).toContain('arg');
      expect(coreCatalog.choiceOptions.find(({ id }) => id === optionId)!.replaces!.join(', ')).toBe(row.replaces);
    }
    for (const row of byDisposition('deferred')) {
      expect(row.reason.length, row.name).toBeGreaterThan(10);
      const prefix = `arg-${row.race}-${row.name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      expect(coreCatalog.choiceOptions.some(({ id }) => id === prefix), prefix).toBe(false);
    }
  });

  it('leaves no empty picker for races without a deliverable option', () => {
    for (const race of ['changeling', 'samsaran', 'suli']) {
      expect(coreCatalog.choiceGrants.some(({ id }) => id === `arg-${race}-alternate-traits`), race).toBe(false);
    }
  });
});

describe('delivery tables', () => {
  type Fx = typeof fixture.options[number];
  it.each(fixture.options as Fx[])('delivers $id as specified', (fx) => {
    const option = coreCatalog.choiceOptions.find(({ id }) => id === fx.id)!;
    expect(option).toMatchObject({ grantId: fx.grantId, replaces: fx.replaces, prerequisites: [{ kind: 'race', id: fx.race }] });
    const main = coreCatalog.features.find(({ id }) => id === fx.id)!;
    expect(main.source).toEqual({ kind: 'option', optionIds: [fx.id], levelOf: [] });
    expect(main.effects).toEqual(fx.effects);
    expect({ type: main.type ?? null, uses: main.uses ?? null, dc: main.dc ?? null, min: main.minimumAbility ?? null })
      .toEqual({ type: fx.type, uses: fx.uses, dc: fx.dc, min: fx.min });
    for (const extra of fx.features) {
      const found = coreCatalog.features.find(({ id }) => id === extra.id)!;
      expect({ type: found.type ?? null, uses: found.uses ?? null, dc: found.dc ?? null, min: found.minimumAbility ?? null }).toEqual({
        type: extra.type, uses: extra.uses, dc: extra.dc, min: extra.min });
    }
    for (const child of fx.children) {
      const found = coreCatalog.choiceOptions.find(({ id }) => id === child.id)!;
      expect(found.grantId).toBe(child.grantId);
      expect(found.effects).toEqual(child.effects);
      expect(coreCatalog.choiceGrants.find(({ id }) => id === child.grantId)).toMatchObject({ requiresOption: [fx.id], required: true });
      if (child.featureEffects) expect(coreCatalog.features.find(({ id }) => id === child.id)!.effects).toEqual(child.featureEffects);
    }
  });

  it('sizes each slot to the distinct base traits in its combined pool', () => {
    const slots = (race: string) => coreCatalog.choiceGrants.find(({ id }) => id === grantOf(race))!.allowance;
    for (const [race, count] of Object.entries(fixture.counts)) {
      if (count > 0) expect(slots(race), race).toEqual({ kind: 'fixed', count });
    }
  });
});

describe('worked cases', () => {
  it('Dhampir Dayborn drops Detect Undead and light sensitivity', () => {
    const result = sheet(character('dhampir', { [grantOf('dhampir')]: ['arg-dhampir-dayborn'] }));
    expect(feature(result, 'dhampir-detect-undead')).toBeUndefined();
    expect(feature(result, 'dhampir-light-sensitivity')).toBeUndefined();
    expect(feature(sheet(character('dhampir')), 'dhampir-light-sensitivity')).toBeDefined();
  });

  it('Drow Surface Infiltrator trades darkvision and light blindness for low-light vision', () => {
    const picks = { [grantOf('drow')]: ['arg-drow-surface-infiltrator'] };
    const result = sheet(character('drow', picks));
    expect(feature(result, 'drow-darkvision')).toBeUndefined();
    expect(feature(result, 'drow-light-blindness')).toBeUndefined();
    for (const id of ['drow-dancing-lights', 'drow-darkness', 'drow-faerie-fire']) expect(feature(result, id)).toBeDefined();
    expect(result.defenses).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'sense', label: expect.stringContaining('Low-light') })]));
    expect(result.defenses.some(({ label }) => /Darkvision/.test(label))).toBe(false);
  });

  it('Drow Ancestral Grudge and Blasphemous Covenant both remove poison use and conflict', () => {
    const grudge = sheet(character('drow', { [grantOf('drow')]: ['arg-drow-ancestral-grudge'] }));
    expect(feature(grudge, 'drow-poison-use')).toBeUndefined();
    const both = character('drow', { [grantOf('drow')]: ['arg-drow-ancestral-grudge', 'arg-drow-blasphemous-covenant'] });
    expect(slotOf(both, grantOf('drow'))!.selected[1]!.reason).toContain('Poison use');
    expect(ids(both)).not.toContain('arg-drow-blasphemous-covenant');
  });

  it('Fetchling World Walker keeps Stealth, drops Knowledge (planes) and conflicts with Shadow Magic', () => {
    const ranked = { skillRanks: { 'knowledge-planes': 1, 'knowledge-nature': 1, 'knowledge-local': 1 }, baseScores: { str: 14, dex: 10, con: 10, int: 14, wis: 10, cha: 10 } };
    const plain = sheet(character('fetchling', {}, ranked));
    const walker = sheet(character('fetchling', { [grantOf('fetchling')]: ['arg-fetchling-world-walker'] }, ranked));
    expect(skill(walker, 'stealth').total).toBe(skill(plain, 'stealth').total);
    expect(skill(walker, 'knowledge-planes').total).toBe(skill(plain, 'knowledge-planes').total! - 2);
    expect(skill(walker, 'knowledge-nature').total).toBe(skill(plain, 'knowledge-nature').total! + 1);
    expect(skill(walker, 'knowledge-local').total).toBe(skill(plain, 'knowledge-local').total! + 1);
    const both = character('fetchling', { [grantOf('fetchling')]: ['arg-fetchling-world-walker', 'arg-fetchling-shadow-magic'] });
    expect(slotOf(both, grantOf('fetchling'))!.selected[1]!.reason).toBeDefined();
  });

  it('Ifrit Efreeti Magic shares one use, survives reload, disappears with its trait and returns after Rest', () => {
    const choices = character('ifrit', { [grantOf('ifrit')]: ['arg-ifrit-efreeti-magic'] });
    const catalog = characterCatalog(coreCatalog, choices);
    const before = feature(sheet(choices), 'arg-ifrit-efreeti-magic')!;
    expect(before).toMatchObject({ usesMax: 1, usesPer: 'day', type: 'Sp' });
    expect(before.summary).toMatch(/enlarge person or reduce person/i);
    expect(feature(sheet(choices), 'ifrit-burning-hands')).toBeUndefined();
    const spent = { ...choices, session: spendUse(emptySession(), 'arg-ifrit-efreeti-magic', 1, 1) };
    const reloaded = JSON.parse(JSON.stringify(spent)) as CharacterChoices;
    expect(spentUseCount(reloaded.session!, 'arg-ifrit-efreeti-magic')).toBe(1);
    expect(feature(sheet(reloaded), 'arg-ifrit-efreeti-magic')).toBeDefined();
    const removed = { ...reloaded, picks: { 'favored-benefit': ['favored-hp'] } };
    expect(feature(sheet(removed), 'arg-ifrit-efreeti-magic')).toBeUndefined();
    const rested = rest(catalog, reloaded, 0);
    expect(spentUseCount(rested.session!, 'arg-ifrit-efreeti-magic')).toBe(0);
  });

  it('Ratfolk Skulk swaps the Tinker bonuses for +2 Stealth', () => {
    const plain = sheet(character('ratfolk'));
    const skulk = sheet(character('ratfolk', { [grantOf('ratfolk')]: ['arg-ratfolk-skulk'] }));
    expect(feature(skulk, 'ratfolk-tinker')).toBeUndefined();
    expect(skill(skulk, 'stealth').total).toBe(skill(plain, 'stealth').total! + 2);
    expect(skill(skulk, 'perception').total).toBe(skill(plain, 'perception').total! - 2);
    expect(skill(skulk, 'craft-alchemy').total).toBe(skill(plain, 'craft-alchemy').total! - 2);
    expect(feature(skulk, 'arg-ratfolk-skulk')?.summary).toContain('-5 instead of -10');
  });

  it('Tiefling Scaled Skin gives +1 natural armor and exactly the selected resistance', () => {
    const grant = grantOf('tiefling'), child = 'arg-tiefling-scaled-skin-energy';
    const resists = (element: string) => sheet(character('tiefling', { [grant]: ['arg-tiefling-scaled-skin'], [child]: [`arg-tiefling-scaled-skin-${element}`] }))
      .defenses.filter(({ kind }) => kind === 'resist').map(({ label }) => label);
    expect(resists('fire')).toHaveLength(1);
    expect(resists('fire')[0]).toMatch(/fire/i);
    expect(resists('cold')).toHaveLength(1);
    expect(resists('cold')[0]).toMatch(/cold/i);
    const plain = sheet(character('tiefling'));
    const skin = sheet(character('tiefling', { [grant]: ['arg-tiefling-scaled-skin'], [child]: ['arg-tiefling-scaled-skin-cold'] }));
    expect(skin.stats.ac).toBe(plain.stats.ac! + 1);
    expect(feature(skin, 'tiefling-fiendish-resistance')).toBeUndefined();
    expect(sheet(character('tiefling', { [grant]: ['arg-tiefling-scaled-skin'] })).issues.map(({ field }) => field)).toContain(`choice:${child}`);
  });

  it('Dwarf Surface Survivalist shows the chosen climate rule', () => {
    const picks = { [dwarfGrant]: ['arg-dwarf-surface-survivalist'], 'arg-dwarf-surface-survivalist-climate': ['arg-dwarf-surface-survivalist-cold'] };
    const result = sheet(character('dwarf', picks));
    expect(feature(result, 'arg-dwarf-surface-survivalist-cold')?.summary).toMatch(/cold climate/);
    expect(feature(result, 'arg-dwarf-surface-survivalist-hot')).toBeUndefined();
    expect(feature(result, 'dwarf-darkvision')).toBeUndefined();
    expect(feature(sheet(character('dwarf', { 'arg-dwarf-surface-survivalist-climate': ['arg-dwarf-surface-survivalist-cold'] })), 'arg-dwarf-surface-survivalist-cold')).toBeUndefined();
  });

  it('Strix Wing-Clipped trades Flight for a poor Fly 20 ft.', () => {
    const result = sheet(character('strix', { [grantOf('strix')]: ['arg-strix-wing-clipped'] }));
    expect(feature(result, 'strix-flight')).toBeUndefined();
    expect(result.defenses).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'movement', label: expect.stringMatching(/Fly.*20.*poor/) })]));
    expect(feature(result, 'arg-strix-wing-clipped')?.summary).toContain('DC 30');
  });

  it('Kitsune Fast Shifter drops the tagged Dancing Lights but keeps the Change Shape state', () => {
    const picks = { [grantOf('kitsune')]: ['arg-kitsune-fast-shifter'] };
    const result = sheet(character('kitsune', picks));
    expect(feature(result, 'kitsune-dancing-lights')).toBeUndefined();
    expect(feature(result, 'kitsune-change-shape')).toBeDefined();
    expect(feature(result, 'arg-kitsune-fast-shifter')?.summary).toContain('move action');
  });

  it('Duergar Daysighted removes light sensitivity, and Blood Enmity conflicts with Deep Magic', () => {
    const day = sheet(character('duergar', { [grantOf('duergar')]: ['arg-duergar-daysighted'] }));
    expect(feature(day, 'duergar-light-sensitivity')).toBeUndefined();
    expect(day.defenses.some(({ label }) => /Darkvision/.test(label))).toBe(true);
    const enmity = character('duergar', { [grantOf('duergar')]: ['arg-duergar-blood-enmity'] });
    expect(ids(enmity)).toContain('duergar-enlarge-person');
    expect(ids(enmity)).not.toContain('duergar-invisibility');
    const both = character('duergar', { [grantOf('duergar')]: ['arg-duergar-blood-enmity', 'arg-duergar-deep-magic'] });
    expect(ids(both)).not.toContain('arg-duergar-deep-magic');
  });

  it('Vishkanya Sensual selects and clears its Perform specialty', () => {
    const grant = grantOf('vishkanya'), child = 'arg-vishkanya-sensual-skill', sing = 'arg-vishkanya-sensual-perform-sing';
    const plain = sheet(character('vishkanya'));
    const picked = sheet(character('vishkanya', { [grant]: ['arg-vishkanya-sensual'], [child]: [sing] }));
    expect(skill(picked, 'perform-sing').total).toBe(skill(plain, 'perform-sing').total! + 2);
    expect(skill(picked, 'perform-act').total).toBe(skill(plain, 'perform-act').total);
    expect(skill(picked, 'perception').total).toBe(skill(plain, 'perception').total! - 2);
    const stale = character('vishkanya', { [child]: [sing] });
    expect(skill(sheet(stale), 'perform-sing').total).toBe(skill(plain, 'perform-sing').total);
    expect(slotOf(stale, child)!.selected[0]).toMatchObject({ effective: false, reason: 'Requires Sensual. Clear this choice.' });
    expect(sheet(stale).issues).toContainEqual(expect.objectContaining({ field: `choice:${child}:0`, message: 'Requires Sensual. Clear this choice.' }));
  });

  it('Svirfneblin Healthy swaps the +2 saves for +4 Fortitude against poison and disease', () => {
    const plain = sheet(character('svirfneblin'));
    const healthy = sheet(character('svirfneblin', { [grantOf('svirfneblin')]: ['arg-svirfneblin-healthy'] }));
    expect(healthy.stats.fort).toBe(plain.stats.fort! - 2);
    expect(healthy.conditionals).toContainEqual(expect.objectContaining({ target: 'fort', value: 4 }));
  });
});

describe('mechanic families', () => {
  it('computes skill bonuses and class skills', () => {
    const grant = grantOf('kobold');
    const ranked = { skillRanks: { 'handle-animal': 1 } };
    const plain = sheet(character('kobold', {}, ranked));
    const bond = sheet(character('kobold', { [grant]: ['arg-kobold-beast-bond'] }, ranked));
    expect(skill(bond, 'handle-animal').total).toBe(skill(plain, 'handle-animal').total! + 2);
    expect(skill(bond, 'ride').classSkill).toBe(true);
    const jester = sheet(character('kobold', { [grant]: ['arg-kobold-jester'] }));
    expect(skill(jester, 'perform-sing')).toMatchObject({ classSkill: true });
    expect(skill(jester, 'perform-sing').total).toBe(skill(plain, 'perform-sing').total! + 2);
  });

  it('gives Half-Orc Skilled one extra rank per level and Shaman\'s Apprentice a feat', () => {
    const rankBudget = (picks: Record<string, string[]>, level: number) => {
      const choices = character('half-orc', { 'half-orc-adjustment': ['racial-str'], ...picks }, { advancement: levels(level - 1) });
      return sheet(choices).progression.skillBudget;
    };
    const skilled = { [grantOf('half-orc')]: ['arg-half-orc-skilled'] };
    expect(rankBudget(skilled, 1)).toBe(rankBudget({}, 1)! + 1);
    expect(rankBudget(skilled, 2)).toBe(rankBudget({}, 2)! + 2);
    const apprentice = sheet(character('half-orc', { 'half-orc-adjustment': ['racial-str'], [grantOf('half-orc')]: ['arg-half-orc-shamans-apprentice'] }));
    expect(apprentice.progression.ownedFeatIds.has('endurance')).toBe(true);
  });

  it('computes natural attacks, initiative, senses, speed and resistances', () => {
    const goblin = sheet(character('goblin', { [grantOf('goblin')]: ['arg-goblin-hard-head-big-teeth'] }));
    expect(goblin.equipment.weapons.find(({ key }) => key === 'natural-bite')).toMatchObject({ name: 'Bite' });
    const claws = sheet(character('tiefling', { [grantOf('tiefling')]: ['arg-tiefling-maw-or-claw'], 'arg-tiefling-maw-or-claw-attack': ['arg-tiefling-maw-or-claw-claws'] }));
    expect(claws.equipment.weapons.find(({ key }) => key === 'natural-claw')).toMatchObject({ name: 'Claws', attacks: expect.any(Array) });
    const plain = sheet(character('ifrit'));
    expect(sheet(character('ifrit', { [grantOf('ifrit')]: ['arg-ifrit-wildfire-heart'] })).stats.initiative).toBe(plain.stats.initiative! + 4);
    const sylphBase = sheet(character('sylph')).stats.speed!;
    expect(sheet(character('sylph', { [grantOf('sylph')]: ['arg-sylph-like-the-wind'] })).stats.speed).toBe(sylphBase + 5);
    const sonic = sheet(character('sylph', { [grantOf('sylph')]: ['arg-sylph-thunderous-resilience'] }));
    expect(sonic.defenses.filter(({ kind }) => kind === 'resist').map(({ label }) => label.toLowerCase())).toEqual([expect.stringContaining('sonic')]);
    const scaled = sheet(character('kobold', { [grantOf('kobold')]: ['arg-kobold-dragon-scaled'], 'arg-kobold-dragon-scaled-color': ['arg-kobold-dragon-scaled-blue'] }));
    expect(scaled.defenses.filter(({ kind }) => kind === 'resist').map(({ label }) => label.toLowerCase())).toEqual([expect.stringContaining('electricity')]);
    expect(sheet(character('half-orc', { 'half-orc-adjustment': ['racial-str'], [grantOf('half-orc')]: ['arg-half-orc-acute-darkvision'] }))
      .defenses.some(({ label }) => /Darkvision.*90/.test(label))).toBe(true);
  });

  it('tracks an elemental healing pool of 2 HP per level', () => {
    const picks = { [grantOf('ifrit')]: ['arg-ifrit-fire-in-the-blood'] };
    const choices = character('ifrit', picks, { advancement: levels(3) });
    const pool = feature(sheet(choices), 'arg-ifrit-fire-in-the-blood')!;
    expect(pool).toMatchObject({ usesMax: 8, usesPer: 'points' });
    const spent = { ...choices, session: spendUse(emptySession(), pool.id, 2, 8) };
    expect(8 - spentUseCount(spent.session!, pool.id)).toBe(6);
    expect(spentUseCount(rest(characterCatalog(coreCatalog, spent), spent, 0).session!, pool.id)).toBe(0);
  });

  it('unlocks the four Fell Magic uses at Wisdom 11 and spends them independently', () => {
    const picks = { [grantOf('gnome')]: ['arg-gnome-fell-magic'] };
    const fellIds = ['bleed', 'chill-touch', 'detect-poison', 'touch-of-fatigue'].map((spell) => `arg-gnome-fell-magic-${spell}`);
    const low = sheet(character('gnome', picks, { baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 8, cha: 10 } }));
    for (const id of fellIds) expect(feature(low, id)?.usesMax).toBeUndefined();
    // Gnomes take no Wisdom adjustment, so a base 11 is enough.
    const choices = character('gnome', picks, { baseScores: { str: 14, dex: 10, con: 10, int: 10, wis: 11, cha: 10 } });
    const open = sheet(choices);
    for (const id of fellIds) expect(feature(open, id)).toMatchObject({ usesMax: 1, usesPer: 'day' });
    const spent = spendUse(emptySession(), fellIds[1]!, 1, 1);
    expect(fellIds.map((id) => spentUseCount(spent, id))).toEqual([0, 1, 0, 0]);
    expect(feature(open, 'gnome-dancing-lights')).toBeUndefined();
  });
});

describe('sources and saved picks', () => {
  it.each([[[], true], [['apg'], true], [['arg'], true], [['apg', 'arg'], false]])('Core reprints follow either source (disabled %j)', (disabled, available) => {
    const picks = { [dwarfGrant]: ['apg-dwarf-craftsman'] };
    const choices = character('dwarf', picks, off(...disabled));
    expect(ids(choices).includes('dwarf-craftsman')).toBe(available);
    const slot = slotOf(choices, dwarfGrant)!;
    expect(slot.selected.map(({ id }) => id)).toEqual(['apg-dwarf-craftsman']);
    expect(slot.selected[0]!.reason === undefined).toBe(available);
  });

  it('restores a reprint pick when a supporting source comes back', () => {
    const picks = { [dwarfGrant]: ['apg-dwarf-craftsman'] };
    const both = character('dwarf', picks, off('apg', 'arg'));
    expect(slotOf(both, dwarfGrant)!.selected[0]!.reason).toBeDefined();
    expect(ids(character('dwarf', both.picks, off('apg')))).toContain('dwarf-craftsman');
  });

  it('keeps APG-only options on APG', () => {
    const picks = { 'half-orc-adjustment': ['racial-str'], [grantOf('half-orc')]: ['apg-half-orc-plagueborn'] };
    expect(ids(character('half-orc', picks, off('arg')))).toContain('half-orc-plagueborn');
    expect(ids(character('half-orc', picks, off('apg')))).not.toContain('half-orc-plagueborn');
    const pool = slotOf(character('half-orc', { 'half-orc-adjustment': ['racial-str'] }, off('apg')), grantOf('half-orc'))!.options.map(({ id }) => id);
    expect(pool).not.toContain('apg-half-orc-plagueborn');
    expect(pool).toContain('apg-half-orc-toothy');
    expect(pool).toContain('arg-half-orc-acute-darkvision');
  });

  it('reports the combined pool for Plagueborn', () => {
    const picks = { 'half-orc-adjustment': ['racial-str'], [grantOf('half-orc')]: ['apg-half-orc-plagueborn'] };
    const slot = slotOf(character('half-orc', picks), grantOf('half-orc'))!;
    // Eight APG options plus Acute Darkvision and Shaman's Apprentice also replace Intimidating or Orc ferocity.
    const conflicting = slot.options.filter(({ reason }) => reason?.includes('Plagueborn')).length;
    expect(conflicting).toBe(10);
  });

  it('turns ARG-owned picks into the source issue and restores them', () => {
    const picks = { [grantOf('tiefling')]: ['arg-tiefling-prehensile-tail'] };
    const disabled = sheet(character('tiefling', picks, off('arg')));
    expect(disabled.issues.find(({ field }) => field === 'race')?.message).toContain('turned off');
    expect(disabled.features.map(({ id }) => id)).not.toContain('arg-tiefling-prehensile-tail');
    expect(ids(character('tiefling', picks))).toContain('arg-tiefling-prehensile-tail');
    expect(ids(character('tiefling', picks))).not.toContain('tiefling-fiendish-sorcery');
  });

  it('keeps old saves and characters without picks unchanged', () => {
    const plain = sheet(character('dwarf'));
    expect(plain.features.map(({ id }) => id)).toEqual(expect.arrayContaining(['dwarf-hatred', 'dwarf-stonecunning']));
    const apgOnly = character('dwarf', { [dwarfGrant]: ['apg-dwarf-ancient-enmity'] }, off('arg'));
    expect(ids(apgOnly)).toContain('dwarf-ancient-enmity');
    expect(JSON.parse(JSON.stringify(apgOnly))).toEqual(apgOnly);
  });

  it('keeps a child pick inert when its parent is unavailable', () => {
    const child = 'arg-kobold-dragon-scaled-color';
    const stale = character('kobold', { [child]: ['arg-kobold-dragon-scaled-red'] });
    expect(sheet(stale).defenses.filter(({ kind }) => kind === 'resist')).toHaveLength(0);
    const sourceOff = character('kobold', { [grantOf('kobold')]: ['arg-kobold-dragon-scaled'], [child]: ['arg-kobold-dragon-scaled-red'] }, off('arg'));
    expect(sheet(sourceOff).defenses.filter(({ kind }) => kind === 'resist')).toHaveLength(0);
  });
});
