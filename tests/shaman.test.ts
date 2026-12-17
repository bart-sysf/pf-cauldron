import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { coreCatalog } from '../src/catalog/core';
import { createCharacter, evaluateCharacter, type AdvancementEntry, type CharacterChoices } from '../src/engine/character';
import { evaluateAdvancement } from '../src/engine/progression';
import { evaluateCompanion } from '../src/engine/companion';
import { rest } from '../src/engine/session';
import { startingGold } from '../src/engine/inventory';
import { setShamanDay, shamanDay, spiritMagicSpells, wanderingOptions } from '../src/engine/shaman';
import { witchHexRows } from '../src/engine/witch';
import { entry } from './seeds';

const spirits = ['battle', 'bones', 'flame', 'heavens', 'life', 'lore', 'nature', 'stone', 'waves', 'wind'];
const hexLevels = [2, 4, 8, 10, 12, 16, 18, 20];

/** Human Shaman with Str 10, Dex 12, Con 12, Int 10, Wis 16, Cha 12 at every level. `hexes[level]` is that level's hex pick. */
function shaman(level: number, spirit = 'life', hexes: Record<number, string> = {}, extra: Partial<CharacterChoices> = {}): CharacterChoices {
  const defaults = ['shaman-hex-chant', 'shaman-hex-charm', 'shaman-hex-evil-eye', 'shaman-hex-fetish', 'shaman-hex-fury', 'shaman-hex-healing',
    'shaman-hex-misfortune', 'shaman-hex-secret'];
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null,
    raceId: 'human', classId: 'shaman', alignment: 'Neutral', favoredClassIds: ['shaman'],
    baseScores: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 12 },
    picks: {
      'human-adjustment': ['racial-str'],
      'shaman-spirit:shaman:1': [`shaman-spirit-${spirit}`],
      'shaman-spirit-animal:shaman:1': ['shaman-familiar-cat'],
    },
    advancement: Array.from({ length: level - 1 }, (_, index) => {
      const at = index + 2;
      const hex = hexLevels.includes(at) ? hexes[at] ?? defaults[hexLevels.indexOf(at)] : undefined;
      return { ...entry('shaman', hex ? { [`shaman-hex:shaman:${at}`]: [hex] } : {}), ...(at % 4 === 0 ? { abilityIncrease: 'str' as const } : {}) } satisfies AdvancementEntry;
    }),
    ...extra,
  };
}
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const casting = (choices: CharacterChoices) => sheet(choices).progression.classHistory.find(({ id }) => id === 'shaman')?.casting;
const withDay = (choices: CharacterChoices, day: { wanderingSpirit?: string; wanderingHexes?: string[] }): CharacterChoices => {
  const result = setShamanDay(catalogOf(choices), choices, day);
  if (!result.ok) throw new Error(result.message);
  return result.choices;
};
const active = (choices: CharacterChoices) => new Set(sheet(choices).features.map(({ id }) => id));
const hexSlot = (choices: CharacterChoices, level: number) => {
  const prior = { ...choices, advancement: choices.advancement.slice(0, level - 2) };
  const catalog = catalogOf(prior);
  const draft = evaluateAdvancement(catalog, prior, evaluateCharacter(catalog, prior), { ...choices.advancement[level - 2]!, picks: {} });
  return draft.groups.flatMap(({ slots }) => slots).find(({ id }) => id === `shaman-hex:shaman:${level}`);
};

describe('the class', () => {
  it('has the class statistics, proficiencies, class skills and starting wealth', () => {
    const result = sheet(shaman(1));
    expect(coreCatalog.classes.find(({ id }) => id === 'shaman')).toMatchObject({
      hitDie: 8, skillRanks: 4, bab: 0, fort: 0, ref: 0, will: 2, proficiencies: ['simple-weapons', 'light-armor', 'medium-armor'],
    });
    expect(result.stats.bab).toBe(0);
    expect(result.baseSaves).toEqual({ fort: 0, ref: 0, will: 2 });
    const skills = coreCatalog.classes.find(({ id }) => id === 'shaman')!.classSkills;
    const wanted = ['diplomacy', 'fly', 'handle-animal', 'heal', 'knowledge-nature', 'knowledge-planes', 'knowledge-religion', 'ride', 'spellcraft', 'survival',
      ...coreCatalog.skills.filter(({ id }) => id.startsWith('craft-') || id.startsWith('profession-')).map(({ id }) => id)];
    expect([...skills].sort()).toEqual([...wanted].sort());
    expect(startingGold(coreCatalog, 'shaman')?.dice).toBe(3);
  });

  it('is a starting class only while the Advanced Class Guide is on', () => {
    expect(catalogOf(shaman(1)).classes.some(({ id }) => id === 'shaman')).toBe(true);
    expect(catalogOf(shaman(1, 'life', {}, { disabledSources: ['acg'] })).classes.some(({ id }) => id === 'shaman')).toBe(false);
  });

  it('prepares Wisdom spells: three orisons and two first-level slots at Wis 16', () => {
    const slots = casting(shaman(1))?.slots;
    expect(slots?.slice(0, 2).map(({ base, bonus }) => (base ?? 0) + bonus)).toEqual([3, 2]);
    expect(slots?.[0]?.atWill).toBe(true);
  });

  it('gives Shaman levels to 354 catalog spells', () => {
    expect(coreCatalog.spells.filter(({ levels }) => levels.shaman !== undefined)).toHaveLength(354);
  });

  it('keeps Channel and the Life spirit at Shaman 1: 2 uses, DC 11, 1d6', () => {
    const channel = sheet(shaman(1)).features.find(({ id }) => id === 'shaman-spirit-life-ability');
    expect(channel).toMatchObject({ usesMax: 2, dc: 11 });
    expect(channel?.values.find(({ label }) => label === 'Damage or healing')?.text).toBe('1d6');
    const nine = sheet(shaman(9)).features.find(({ id }) => id === 'shaman-spirit-life-ability');
    expect(nine).toMatchObject({ usesMax: 2, dc: 15 });
    expect(nine?.values.find(({ label }) => label === 'Damage or healing')?.text).toBe('5d6');
  });

  it('offers the 80 shaman familiar copies', () => {
    const slot = sheet(shaman(1)).choiceGroups.flatMap(({ slots }) => slots).find(({ id }) => id === 'shaman-spirit-animal:shaman:1');
    const options = coreCatalog.choiceOptions.filter(({ grantId }) => grantId === 'shaman-spirit-animal');
    expect(options).toHaveLength(80);
    expect(slot?.options.filter(({ reason }) => !reason || reason === 'Already selected.')).toHaveLength(80);
  });
});

describe('hexes', () => {
  it('offers 12 general, 17 Witch Hex and five Life hexes at level 2, and no other spirit hex', () => {
    const choices = shaman(2);
    const slot = hexSlot(choices, 2)!;
    const free = slot.options.filter(({ reason }) => !reason).map(({ id }) => id);
    expect(free).toHaveLength(34);
    expect(free.filter((id) => id.startsWith('shaman-witch-hex-'))).toHaveLength(17);
    expect(free.filter((id) => /^shaman-hex-(deny-succor|enhanced-cures|life-link|life-sight|curse-of-suffering)$/.test(id))).toHaveLength(5);
    expect(free.some((id) => id.startsWith('shaman-hex-battle-'))).toBe(false);
    const blocked = slot.options.filter(({ reason }) => reason).map(({ id }) => id);
    expect(blocked).toContain('shaman-hex-battle-ward');
    expect(blocked.filter((id) => id.startsWith('shaman-hex-'))).toHaveLength(44);
    expect(blocked).not.toContain('shaman-hex-curse-of-suffering');
    expect(slot.options.some(({ id }) => /witch-hex-(agony|charm|major-healing|death-curse)/.test(id))).toBe(false);
    expect(slot.options.some(({ id }) => id === 'shaman-witch-hex-charm')).toBe(false);
  });

  it('offers Curse of Suffering to Battle and Life only', () => {
    expect(hexSlot(shaman(2, 'battle'), 2)!.options.find(({ id }) => id === 'shaman-hex-curse-of-suffering')?.reason).toBeUndefined();
    expect(hexSlot(shaman(2, 'flame'), 2)!.options.find(({ id }) => id === 'shaman-hex-curse-of-suffering')?.reason).toBeDefined();
  });

  it('keeps Chant and the Witch hex Cackle apart', () => {
    const chant = shaman(4, 'life', { 2: 'shaman-hex-chant' });
    expect(hexSlot(chant, 4)!.options.find(({ id }) => id === 'shaman-witch-hex-cackle')?.reason).toBeDefined();
    const cackle = shaman(4, 'life', { 2: 'shaman-witch-hex-cackle' });
    expect(hexSlot(cackle, 4)!.options.find(({ id }) => id === 'shaman-hex-chant')?.reason).toBeDefined();
  });

  it('shows the Witch hex row of a Shaman with Wisdom and shaman level', () => {
    const choices = shaman(2, 'life', { 2: 'shaman-witch-hex-slumber' });
    const rows = witchHexRows(catalogOf(choices), sheet(choices));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'witch-hex-slumber', classId: 'shaman', dc: 14 });
    expect(rows[0]!.values[0]).toBe('Shaman: Wisdom and shaman level');
  });

  it('shows a Shaman hex with DC 10 + half level + Wisdom', () => {
    const choices = shaman(4, 'life', { 2: 'shaman-hex-charm' });
    const row = witchHexRows(catalogOf(choices), sheet(choices)).find(({ id }) => id === 'shaman-hex-charm');
    expect(row).toMatchObject({ classId: 'shaman', dc: 15, action: 'Standard action', range: '30 ft.', save: 'Will negates', cooldown: 'attempt' });
  });

  it('leaves a Witch hex row to the Witch', () => {
    const witch: CharacterChoices = {
      ...createCharacter(), generation: { method: 'manual' }, creationStep: null, raceId: 'human', classId: 'witch',
      alignment: 'Neutral', favoredClassIds: ['witch'], baseScores: { str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 10 },
      picks: { 'witch-patron:witch:1': ['witch-patron-death'], 'witch-familiar:witch:1': ['witch-familiar-cat'], 'witch-hex:witch:1': ['witch-hex-slumber'] },
      advancement: [],
    };
    const rows = witchHexRows(catalogOf(witch), sheet(witch));
    expect(rows[0]).toMatchObject({ id: 'witch-hex-slumber', classId: 'witch', dc: 14 });
  });
});

describe('wandering spirit and hexes', () => {
  const battle = (level: number, hexes: Record<number, string> = {}) => shaman(level, 'battle', hexes);

  it('adds the wandering spirit to spirit magic and turns on its ability', () => {
    const choices = withDay(battle(4), { wanderingSpirit: 'shaman-spirit-life' });
    const result = sheet(choices);
    const spiritMagic = casting(choices)?.spiritMagic;
    expect(spiritMagic).toEqual([
      { level: 1, spells: [{ id: 'enlarge-person', spirit: 'shaman-spirit-battle' }, { id: 'detect-undead', spirit: 'shaman-spirit-life' }] },
      { level: 2, spells: [{ id: 'fog-cloud', spirit: 'shaman-spirit-battle' }, { id: 'restoration-lesser', spirit: 'shaman-spirit-life' }] },
    ]);
    const ids = active(choices);
    expect(ids.has('shaman-spirit-battle-ability')).toBe(true);
    expect(ids.has('shaman-spirit-battle-animal')).toBe(true);
    expect(ids.has('shaman-spirit-life-ability')).toBe(true);
    expect(ids.has('shaman-spirit-life-animal')).toBe(false);
    const channel = result.features.find(({ id }) => id === 'shaman-spirit-life-ability');
    expect(channel).toMatchObject({ usesMax: 2, dc: 13 });
    expect(channel?.values.find(({ label }) => label === 'Damage or healing')?.text).toBe('2d6');
  });

  it('refuses the main spirit as the wandering spirit', () => {
    const result = setShamanDay(catalogOf(battle(4)), battle(4), { wanderingSpirit: 'shaman-spirit-battle' });
    expect(result).toEqual({ ok: false, message: 'Pick a spirit other than your own.' });
  });

  it('ignores a saved wandering spirit equal to the main spirit and loads', () => {
    const choices: CharacterChoices = { ...battle(4), session: { damage: 0, nonlethal: 0, temp: 0, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '', shaman: { wanderingSpirit: 'shaman-spirit-battle' } } };
    expect(shamanDay(catalogOf(choices), choices)).toEqual({ wanderingHexes: [] });
    expect(active(choices).has('shaman-spirit-life-ability')).toBe(false);
    expect(casting(choices)?.spiritMagic?.[0]?.spells).toEqual([{ id: 'enlarge-person', spirit: 'shaman-spirit-battle' }]);
  });

  it('ignores picks that no longer fit: a low level, an unknown spirit and too many hexes', () => {
    const base = battle(5);
    const session = (shaman: Record<string, unknown>) => ({ ...base, session: { damage: 0, nonlethal: 0, temp: 0, effects: [], custom: [], spentUses: {}, slotsUsed: {}, notes: '', shaman } });
    const catalog = catalogOf(base);
    const lowLevel = battle(3);
    expect(shamanDay(catalogOf(lowLevel), { ...lowLevel, session: session({ wanderingSpirit: 'shaman-spirit-life' }).session } as CharacterChoices)).toEqual({ wanderingHexes: [] });
    expect(shamanDay(catalog, session({ wanderingSpirit: 'nonsense' }) as CharacterChoices)).toEqual({ wanderingHexes: [] });
    const six = battle(6);
    const sixCatalog = catalogOf(six);
    const tooMany = { ...six, session: { ...session({}).session, shaman: { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight', 'shaman-hex-life-link'] } } } as CharacterChoices;
    expect(shamanDay(sixCatalog, tooMany).wanderingHexes).toEqual(['shaman-hex-life-sight']);
  });

  it('gives one wandering hex at level 6 and drops it when the wandering spirit changes', () => {
    const choices = withDay(battle(6), { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight'] });
    const life = sheet(choices).features.find(({ id }) => id === 'shaman-hex-life-sight');
    expect(life).toBeDefined();
    expect(life?.usesMax).toBe(6);
    expect(life?.usesPer).toBe('rounds');
    const view = wanderingOptions(catalogOf(choices), choices);
    expect(view?.hexes.map(({ id }) => id)).toContain('shaman-hex-battle-ward');
    const changed = withDay(choices, { wanderingSpirit: 'shaman-spirit-flame', wanderingHexes: ['shaman-hex-life-sight'] });
    expect(shamanDay(catalogOf(changed), changed).wanderingHexes).toEqual([]);
    expect(active(changed).has('shaman-hex-life-sight')).toBe(false);
  });

  it('offers a second wandering hex at level 14 and refuses a third', () => {
    const choices = battle(14);
    const catalog = catalogOf(choices);
    const two = setShamanDay(catalog, choices, { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight', 'shaman-hex-life-link'] });
    expect(two.ok).toBe(true);
    const three = setShamanDay(catalog, choices, { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight', 'shaman-hex-life-link', 'shaman-hex-deny-succor'] });
    expect(three).toEqual({ ok: false, message: 'Pick at most 2 wandering hexes.' });
    expect(setShamanDay(catalogOf(battle(6)), battle(6), { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight', 'shaman-hex-life-link'] }))
      .toEqual({ ok: false, message: 'Pick at most 1 wandering hex.' });
  });

  it('never offers a hex the Shaman already has, and never grants a prerequisite through a wandering hex', () => {
    const choices = shaman(6, 'battle', { 4: 'shaman-hex-battle-ward' });
    const view = wanderingOptions(catalogOf(choices), withDay(choices, { wanderingSpirit: 'shaman-spirit-life' }));
    expect(view?.hexes.map(({ id }) => id)).not.toContain('shaman-hex-battle-ward');
    const withHex = withDay(choices, { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight'] });
    expect(sheet(withHex).choiceGroups.flatMap(({ slots }) => slots).some(({ id }) => id === 'shaman-hex:shaman:6')).toBe(false);
    expect(Object.values(withHex.picks).flat()).not.toContain('shaman-hex-life-sight');
  });

  it('scales the wandering spirit with the full level: greater at 12, true at 20, never its manifestation', () => {
    const twelve = active(withDay(battle(12), { wanderingSpirit: 'shaman-spirit-life' }));
    expect(twelve.has('shaman-spirit-life-greater')).toBe(true);
    expect(twelve.has('shaman-spirit-life-true')).toBe(false);
    expect(twelve.has('shaman-spirit-battle-greater')).toBe(true);
    expect(twelve.has('shaman-spirit-battle-true')).toBe(false);
    const twenty = active(withDay(battle(20), { wanderingSpirit: 'shaman-spirit-life' }));
    expect(twenty.has('shaman-spirit-life-true')).toBe(true);
    expect(twenty.has('shaman-spirit-life-manifestation')).toBe(false);
    expect(twenty.has('shaman-spirit-life-animal')).toBe(false);
    expect(twenty.has('shaman-spirit-battle-manifestation')).toBe(true);
  });

  it('turns the spirit abilities on by tier for the main spirit', () => {
    const at = (level: number) => active(shaman(level, 'wind'));
    expect(at(7).has('shaman-spirit-wind-greater')).toBe(false);
    expect(at(8).has('shaman-spirit-wind-greater')).toBe(true);
    expect(at(15).has('shaman-spirit-wind-true')).toBe(false);
    expect(at(16).has('shaman-spirit-wind-true')).toBe(true);
    expect(at(19).has('shaman-spirit-wind-manifestation')).toBe(false);
    expect(at(20).has('shaman-spirit-wind-manifestation')).toBe(true);
  });

  it('gives Battle Spirit +1 morale on attack and damage while it is on', () => {
    const off = shaman(4, 'battle');
    const on = { ...off, activeStates: ['battle-spirit'] };
    expect(sheet(on).stats.melee! - sheet(off).stats.melee!).toBe(1);
  });

  it('keeps Wind sources out when APG is off', () => {
    const off = shaman(4, 'wind', {}, { disabledSources: ['apg'] });
    expect(casting(off)?.spiritMagic?.[0]).toEqual({ level: 1, spells: [] });
    expect(casting(shaman(4, 'wind'))?.spiritMagic?.[0]?.spells.map(({ id }) => id)).toEqual(['alter-winds']);
  });

  it('lists a spell shared by both spirits once', () => {
    const map = spiritMagicSpells(coreCatalog, 'shaman-spirit-battle', 'shaman-spirit-flame');
    expect(map.get(4)?.map(({ spell }) => spell.id)).toEqual(['wall-of-fire']);
    expect(map.get(5)?.find(({ spell }) => spell.id === 'summon-monster-v')?.note).toBe('Fire elementals only');
  });
});

describe('Extra Hex', () => {
  const witchStart = {
    'human-adjustment': ['racial-str'], 'witch-patron:witch:1': ['witch-patron-death'], 'witch-familiar:witch:1': ['witch-familiar-cat'],
    'witch-hex:witch:1': ['witch-hex-slumber'],
  };
  /** The slot ids a draft level offers when the new level takes Extra Hex as its feat. */
  const extraSlots = (prior: CharacterChoices, classId: string, picks: Record<string, string[]> = {}) => {
    const catalog = catalogOf(prior);
    const draft = evaluateAdvancement(catalog, prior, evaluateCharacter(catalog, prior), entry(classId, { 'level-feat:character:3': ['extra-hex'], ...picks }));
    return draft.groups.flatMap(({ slots }) => slots).filter(({ id }) => id.includes('extra-hex'));
  };

  it('adds a Shaman Extra Hex slot that offers the shaman hexes', () => {
    const slots = extraSlots(shaman(2), 'shaman');
    expect(slots.map(({ id }) => id)).toEqual(['shaman-extra-hex:character:3:1']);
    const ids = slots[0]!.options.filter(({ reason }) => !reason).map(({ id }) => id);
    expect(ids).toContain('shaman-hex-life-sight');
    expect(ids).not.toContain('shaman-hex-battle-ward');
    expect(slots[0]!.options.find(({ id }) => id === 'shaman-hex-battle-ward')?.reason).toBeDefined();
  });

  it('gives the slot to the class with more levels, the Witch on a tie', () => {
    const witchFirst = { ...shaman(1), classId: 'witch', favoredClassIds: ['witch'], picks: witchStart, advancement: [entry('witch')] };
    expect(extraSlots(witchFirst, 'shaman').map(({ id }) => id)).toEqual(['witch-extra-hex:character:3:1']);
    const shamanFirst = { ...shaman(2), advancement: [entry('shaman', { 'shaman-hex:shaman:2': ['shaman-hex-chant'] })] };
    expect(extraSlots(shamanFirst, 'witch', { 'witch-patron:witch:3': ['witch-patron-death'] }).map(({ id }) => id)).toEqual(['shaman-extra-hex:character:3:1']);
    const tie = { ...shaman(1), advancement: [entry('witch', witchStart)] };
    expect(extraSlots(tie, 'fighter').map(({ id }) => id)).toEqual(['witch-extra-hex:character:3:1']);
  });

  it('accepts Extra Hex as a feat for a Shaman', () => {
    const catalog = catalogOf(shaman(1));
    const feat = catalog.feats.find(({ id }) => id === 'extra-hex')!;
    expect(feat.prerequisites[0]).toMatchObject({ kind: 'any-of' });
  });
});

describe('spirit animal', () => {
  it('is a familiar at the full Shaman level with the spirit line', () => {
    const choices = shaman(5, 'life');
    const familiar = evaluateCompanion(catalogOf(choices), choices, sheet(choices));
    expect(familiar).toMatchObject({ kind: 'familiar', classId: 'shaman', level: 5 });
    expect(familiar?.special.at(-1)).toBe('Spirit (Life): Fast healing 1, or +1 to existing fast healing.');
  });

  it('gives a Wizard 1 / Shaman 1 one familiar of level 2 and no second grant', () => {
    const wizard: CharacterChoices = {
      ...shaman(1), classId: 'wizard', favoredClassIds: ['wizard'], baseScores: { str: 10, dex: 12, con: 12, int: 14, wis: 14, cha: 12 },
      picks: { 'human-adjustment': ['racial-int'], 'wizard-school:wizard:1': ['wizard-school-universalist'], 'wizard-bond:wizard:1': ['wizard-bond-familiar'], 'wizard-familiar:wizard:1': ['wizard-familiar-cat'] },
      advancement: [entry('shaman', { 'shaman-spirit:shaman:2': ['shaman-spirit-life'] })],
    };
    const catalog = catalogOf(wizard);
    const prior = { ...wizard, advancement: [] };
    const draft = evaluateAdvancement(catalog, prior, evaluateCharacter(catalog, prior), wizard.advancement[0]!);
    const grants = draft.groups.flatMap(({ slots }) => slots).map(({ id }) => id);
    expect(grants).not.toContain('shaman-spirit-animal:shaman:2');
    const familiar = evaluateCompanion(catalog, wizard, evaluateCharacter(catalog, wizard));
    expect(familiar?.level).toBe(2);
  });
});

describe('favored class options', () => {
  it('has the seven Core race options as notes', () => {
    const options = coreCatalog.choiceOptions.filter(({ id }) => /^acg-favored-.*-shaman$/.test(id));
    expect(options.map(({ id }) => id).sort()).toEqual(['dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling', 'human'].map((race) => `acg-favored-${race}-shaman`));
    for (const option of options) {
      expect(option).toMatchObject({ groupId: 'favored-benefit', grantId: 'favored-benefit', effects: [] });
      expect(option.prerequisites.map(({ kind }) => kind).sort()).toEqual(['class', 'race']);
    }
  });
});

describe('rest and storage', () => {
  it('clears the wandering picks and the spirit magic slots on rest', () => {
    const choices = withDay(shaman(6, 'battle'), { wanderingSpirit: 'shaman-spirit-life', wanderingHexes: ['shaman-hex-life-sight'] });
    const used = { ...choices, session: { ...choices.session!, slotsUsed: { 'shaman-spirit-magic': [0, 1] } } };
    expect(used.session.shaman).toBeDefined();
    const rested = rest(catalogOf(used), used, 0);
    expect(rested.session?.shaman).toBeUndefined();
    expect(rested.session?.slotsUsed['shaman-spirit-magic']).toBeUndefined();
    expect(wanderingOptions(catalogOf(rested), rested)?.missing).toBe("Choose today's wandering spirit.");
  });
});

describe('the catalog', () => {
  it('holds 10 spirits with 9 spirit spells and five features each, and 78 hex options', () => {
    const options = coreCatalog.choiceOptions;
    expect(options.filter(({ grantId }) => grantId === 'shaman-spirit').map(({ id }) => id).sort())
      .toEqual(spirits.map((spirit) => `shaman-spirit-${spirit}`).sort());
    for (const spirit of spirits) {
      const id = `shaman-spirit-${spirit}`;
      expect(coreCatalog.spellGrants.shaman[id]?.map(({ level }) => level).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(coreCatalog.features.filter(({ shamanSpirit, source }) => shamanSpirit && source.kind === 'option' && source.optionIds[0] === id)).toHaveLength(5);
    }
    expect(options.filter(({ grantId }) => grantId === 'shaman-hex')).toHaveLength(78);
  });

  it('has a feature for every hex option, with a hex block except the bonus feats', () => {
    const hexes = coreCatalog.choiceOptions.filter(({ grantId, id }) => grantId === 'shaman-hex' && id.startsWith('shaman-hex-'));
    expect(hexes).toHaveLength(61);
    for (const hex of hexes) {
      const feature = coreCatalog.features.find(({ id }) => id === hex.id);
      expect(feature?.witchHex, hex.id).toBeDefined();
    }
  });

  it('gives bonus feats from Cinder Dance and Stone Stability by level', () => {
    const at = (level: number) => active(shaman(level, 'flame', { 2: 'shaman-hex-cinder-dance' }));
    expect(at(4).has('shaman-hex-cinder-dance-nimble-moves')).toBe(false);
    expect(at(5).has('shaman-hex-cinder-dance-nimble-moves')).toBe(true);
    expect(at(10).has('shaman-hex-cinder-dance-acrobatic-steps')).toBe(true);
  });
});
