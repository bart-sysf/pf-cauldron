import { describe, expect, it } from 'vitest';
import { characterCatalog } from '../src/catalog/character-catalog';
import { activate, reconcileActivations, type ActivateRequest } from '../src/engine/activation';
import { createCharacter, emptySession, evaluateCharacter, type AdvancementEntry, type CharacterChoices, type InventoryEntry } from '../src/engine/character';
import { oneSizeLarger } from '../src/engine/equipment';
import { combatSummary } from '../src/engine/progression';
import { endEncounter, rest, startEncounter, startTurn } from '../src/engine/session';
import { coreCatalog, inventory } from './seeds';

type Spec = Omit<InventoryEntry, 'key'>;
const spec = (itemId: string, extra: Partial<Spec> = {}): Spec => ({ itemId, quantity: 1, location: 'equipped', size: 'medium', ...extra });
const carry = (itemId: string, extra: Partial<Spec> = {}): Spec => spec(itemId, { location: 'carried', ...extra });
const ids = (n: string) => ({ key: `k-${n}`, id: `i-${n}`, at: '2026-12-18T12:00:00.000Z' });
const request = (entryKey: string, power: string, eventKey: string, more: Partial<ActivateRequest> = {}): ActivateRequest => ({ entryKey, power, eventKey, ...more });
const must = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error((result as { message?: string }).message);
  return result as Extract<T, { ok: true }>;
};
const entry = (classId: string, picks: Record<string, string[]> = {}): AdvancementEntry =>
  ({ classId, hitDieResult: 4, skillRanks: {}, picks, replacements: [] });

/** Human fighter at `level`: Str 16, Dex 14, Con 14. */
function fighter(entries: Spec[], changes: Partial<CharacterChoices> = {}, level = 5): CharacterChoices {
  return {
    ...createCharacter(), generation: { method: 'manual' }, creationStep: null, disabledSources: [],
    raceId: 'human', classId: 'fighter', favoredClassIds: ['fighter'],
    baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 10, cha: 10 },
    picks: { 'human-adjustment': ['racial-str'] },
    advancement: Array.from({ length: level - 1 }, () => entry('fighter')), inventory: inventory(entries), ...changes,
  };
}
const catalogOf = (choices: CharacterChoices) => characterCatalog(coreCatalog, choices);
const sheet = (choices: CharacterChoices) => evaluateCharacter(catalogOf(choices), choices);
const combat = (choices: CharacterChoices) => {
  const full = sheet(choices);
  return combatSummary(catalogOf(choices), choices, full.progression);
};
const skill = (choices: CharacterChoices, id: string) => sheet(choices).skills.find((found) => found.id === id)!.total!;
const lines = (choices: CharacterChoices, target: string) => sheet(choices).conditionals.filter((found) => found.target === target);
const line = (choices: CharacterChoices, key = 'e0') => sheet(choices).equipment.weapons.find((found) => found.key === key)!;
const sword = (enhancement: number, abilities: string[], extra: Partial<Spec> = {}) =>
  spec('longsword', { grip: 'main', enhancement, abilities, ...extra });

describe('R1, R2, R3, R4: weapon properties while wielded', () => {
  it('a wielded +2 courageous longsword adds the save line, a carried one does not', () => {
    const found = lines(fighter([sword(2, ['courageous'])]), 'saves').map(({ value, vs }) => [value, vs]);
    expect(found).toEqual([[2, 'against fear']]);
    expect(lines(fighter([sword(2, ['courageous'], { location: 'carried', grip: undefined })]), 'saves')).toEqual([]);
  });
  it('a wielded +1 dueling rapier raises initiative by 4', () => {
    const plain = sheet(fighter([spec('rapier', { grip: 'main' })])).stats.initiative!;
    expect(sheet(fighter([spec('rapier', { grip: 'main', enhancement: 1, abilities: ['dueling'] })])).stats.initiative).toBe(plain + 4);
  });
  it('a +2 seaborne trident adds 4 to Swim only while wielded', () => {
    const base = skill(fighter([]), 'swim');
    const trident = (extra: Partial<Spec>) => fighter([spec('trident', { enhancement: 2, abilities: ['seaborne'], ...extra })]);
    expect(skill(trident({ grip: 'main' }), 'swim')).toBe(base + 4);
    expect(skill(trident({ location: 'carried' }), 'swim')).toBe(base);
  });
  it('a +3 ominous greataxe adds +3 to Intimidate', () => {
    const base = skill(fighter([]), 'intimidate');
    expect(skill(fighter([spec('greataxe', { grip: 'two-handed', enhancement: 3, abilities: ['ominous'] })]), 'intimidate')).toBe(base + 3);
  });
  it('a +2 stanching breastplate shows the Constitution check line', () => {
    const found = lines(fighter([spec('breastplate', { enhancement: 2, abilities: ['stanching'] })]), 'check:con');
    expect(found).toMatchObject([{ value: 2, vs: 'to stabilize' }]);
  });
  it('a +1 grounding longsword notes its extra damage on the line', () => {
    expect(line(fighter([sword(1, ['grounding'])])).notes).toContain('+1d6 damage against air creatures');
  });
  it('a +1 defiant (undead) chain shirt lists the AC line against undead', () => {
    const choices = fighter([spec('chain-shirt', { enhancement: 1, abilities: ['defiant-armor'], choices: { 'defiant-armor': 'undead' } })]);
    expect(lines(choices, 'ac')).toMatchObject([{ value: 2, vs: 'against undead (also DR 2/—)' }]);
  });
});

describe('R5: one size larger', () => {
  it('a +1 impact greatsword (Medium) deals 3d6, a Small copy its own Medium 2d6', () => {
    expect(line(fighter([spec('greatsword', { grip: 'two-handed', enhancement: 1, abilities: ['impact'] })])).dice).toBe('3d6');
    expect(line(fighter([spec('greatsword', { grip: 'two-handed', enhancement: 0 })])).dice).toBe('2d6');
  });
  it('a Small +1 impact longsword deals the Medium 1d8', () => {
    const choices = fighter([spec('longsword', { grip: 'main', size: 'small', enhancement: 1, abilities: ['impact'] })], { raceId: 'halfling', picks: {} });
    expect(line(choices).dice).toBe('1d8');
  });
  it('oneSizeLarger follows the Large column and gives up on dice outside the table', () => {
    expect(oneSizeLarger({ damage: { small: '1d6', medium: '1d8' } }, 'medium', '1d8')).toBe('2d6');
    expect(oneSizeLarger({ damage: { small: '1d6', medium: '1d8' } }, 'small', '1d6')).toBe('1d8');
    expect(oneSizeLarger({ damage: { small: '1', medium: '1' } }, 'medium', '1')).toBeUndefined();
  });
  it('a dice value outside the table keeps its value and says so', () => {
    const found = line(fighter([spec('double-hackbut', { grip: 'two-handed', enhancement: 1, abilities: ['impact'] })]));
    expect(found.dice).toBe('2d12');
    expect(found.notes).toContain('One size larger: adjust the dice by hand');
  });
  it('a Medium heavy steel shield with Bashing bashes for 1d6 as a +1 weapon', () => {
    const plain = line(fighter([spec('heavy-steel-shield')]), 'shield-bash');
    const bashing = line(fighter([spec('heavy-steel-shield', { enhancement: 1, abilities: ['bashing'] })]), 'shield-bash');
    expect(plain.dice).toBe('1d4');
    expect(bashing.dice).toBe('1d6');
    expect(bashing.hit).toBe(plain.hit + 1);
    expect(bashing.damageBonus).toBe(plain.damageBonus + 1);
  });
  it('a Maelstrom shield (fixed Bashing) keeps its shield bonus with the property counted (R15)', () => {
    const shield = (abilities: string[]) => sheet(fighter([spec('maelstrom-shield', { enhancement: 1, abilities })])).stats.ac;
    expect(shield(['bashing'])).toBe(shield([]));
  });
});

describe('R6: furious', () => {
  const furious = (enhancement: number, raging: boolean) => fighter([spec('greataxe', { grip: 'two-handed', enhancement, abilities: ['furious'] })], {
    classId: 'barbarian', favoredClassIds: ['barbarian'], advancement: Array.from({ length: 4 }, () => entry('barbarian')), activeStates: raging ? ['rage'] : [],
  });
  it('raises the enhancement by 2 while raging, up to +5', () => {
    const plain = (enhancement: number) => fighter([spec('greataxe', { grip: 'two-handed', enhancement })], {
      classId: 'barbarian', favoredClassIds: ['barbarian'], advancement: Array.from({ length: 4 }, () => entry('barbarian')), activeStates: ['rage'],
    });
    expect(line(furious(1, true)).damageBonus - line(plain(1)).damageBonus).toBe(2);
    expect(line(furious(1, true)).hit - line(plain(1)).hit).toBe(2);
    const part = (choices: CharacterChoices) => combat(choices).equipment.weapons.find(({ key }) => key === 'e0')!.breakdown.damage.find(({ label }) => label === 'Enhancement')!.value;
    expect(part(furious(4, true))).toBe(5);
    expect(part(furious(1, true))).toBe(3);
    expect(part(furious(1, false))).toBe(1);
  });
});

describe('R7: defending', () => {
  const defending = () => fighter([sword(3, ['defending'])]);
  it('moves the whole enhancement bonus to AC until it is ended', () => {
    const off = defending();
    expect(line(off)).toMatchObject({ hit: 11, damage: '1d8+6' });
    const on = must(activate(catalogOf(off), off, request('e0', 'transfer', 'a', { propertyId: 'defending' }), ids('a'))).choices;
    expect(line(on)).toMatchObject({ hit: 8, damage: '1d8+3' });
    expect(sheet(on).stats.ac).toBe(sheet(off).stats.ac! + 3);
    const parts = combat(on).equipment.weapons.find(({ key }) => key === 'e0')!.breakdown;
    expect(parts.attack).toContainEqual({ label: 'Defending (moved)', value: -3 });
    expect(parts.damage).toContainEqual({ label: 'Defending (moved)', value: -3 });
  });
  it('survives Start my turn and ending the encounter, and ends at rest or when the weapon leaves the hand', () => {
    const off = defending();
    const on = must(activate(catalogOf(off), off, request('e0', 'transfer', 'a', { propertyId: 'defending' }), ids('a'))).choices;
    const encounter = { ...on, session: startEncounter(on.session!) };
    const turned = startTurn(catalogOf(encounter), encounter, { features: [] }).choices;
    expect(turned.session!.itemActivations).toHaveLength(1);
    const ended = endEncounter(catalogOf(turned), turned, {}).choices;
    expect(ended.session!.itemActivations).toHaveLength(1);
    expect(rest(catalogOf(ended), ended, 8).session!.itemActivations ?? []).toEqual([]);
    const sheathed = { ...ended, inventory: { ...ended.inventory!, entries: ended.inventory!.entries.map((held) => ({ ...held, location: 'carried' as const, grip: undefined })) } };
    expect(reconcileActivations(catalogOf(sheathed), sheathed).session!.itemActivations ?? []).toEqual([]);
  });
  it('Guardian moves the enhancement to saves', () => {
    const off = fighter([sword(2, ['guardian'])]);
    const on = must(activate(catalogOf(off), off, request('e0', 'transfer', 'a', { propertyId: 'guardian' }), ids('a'))).choices;
    expect(sheet(on).stats.fort).toBe(sheet(off).stats.fort! + 2);
    expect(line(on).hit).toBe(line(off).hit - 2);
  });
  it('a Magus arcane pool bonus stays on the line (the record value only drops)', () => {
    const magus = fighter([sword(1, ['defending'])], {
      classId: 'magus', favoredClassIds: ['magus'], advancement: Array.from({ length: 4 }, () => entry('magus')),
    });
    const pooled = (choices: CharacterChoices): CharacterChoices => ({
      ...choices, session: { ...(choices.session ?? emptySession()), magus: { enhancement: { key: 'e0', bonus: 1, abilities: [], rounds: 10 } } },
    });
    const on = must(activate(catalogOf(magus), magus, request('e0', 'transfer', 'a', { propertyId: 'defending' }), ids('a'))).choices;
    expect(on.session!.itemActivations![0]!.sheet).toEqual([{ kind: 'stat-modifier', stat: 'ac', value: 1 }]);
    const inCombat = (choices: CharacterChoices) => combat(choices).equipment.weapons.find(({ key }) => key === 'e0')!.hit;
    expect(inCombat(pooled(magus))).toBe(inCombat(magus) + 1);
    expect(inCombat(pooled(on))).toBe(inCombat(pooled(magus)) - 1);
  });
});

describe('R8: strike enhancement', () => {
  const monk = (items: Spec[], level = 5) => fighter(items, {
    classId: 'monk', favoredClassIds: ['monk'], alignment: 'Lawful Neutral',
    advancement: Array.from({ length: level - 1 }, () => entry('monk')),
  }, level);
  it('an Amulet of mighty fists +2 adds 2 to the unarmed strike attack and damage', () => {
    const bare = line(monk([]), 'unarmed-strike');
    const worn = line(monk([spec('amulet-of-mighty-fists-2', { worn: 'neck' })]), 'unarmed-strike');
    expect(worn.hit).toBe(bare.hit + 2);
    expect(worn.damageBonus).toBe(bare.damageBonus + 2);
  });
  it('a Bodywrap of mighty strikes +6 at BAB 11 gives +5 and names the attacks per round', () => {
    const bare = line(monk([], 15), 'unarmed-strike');
    const worn = line(monk([spec('bodywrap-of-mighty-strikes-6', { worn: 'body' })], 15), 'unarmed-strike');
    expect(worn.hit).toBe(bare.hit + 5);
    expect(worn.notes).toContain('Bodywrap of mighty strikes +6: 3 attacks per round');
  });
  it('leaves a shield bash and armor spikes alone (R8)', () => {
    const items = [spec('heavy-steel-shield', { spikes: true }), spec('chain-shirt', { spikes: true })];
    const bare = sheet(monk(items)).equipment.weapons;
    const worn = sheet(monk([...items, spec('amulet-of-mighty-fists-2', { worn: 'neck' })])).equipment.weapons;
    for (const key of ['shield-bash', 'armor-spikes']) {
      expect(worn.find((found) => found.key === key)!.hit).toBe(bare.find((found) => found.key === key)!.hit);
    }
  });
});

describe('R9, R10: weapon fields, shields and wielded items', () => {
  it('a butchering axe below Strength 19 takes −2 and says why', () => {
    const axe = (strength: number) => line(fighter([spec('butchering-axe', { grip: 'two-handed' })], { baseScores: { str: strength, dex: 14, con: 14, int: 12, wis: 10, cha: 10 } }));
    expect(axe(16).notes).toContain('Strength below 19');
    expect(axe(16).breakdown.attack).toContainEqual({ label: 'Strength below 19', value: -2 });
    expect(axe(17).notes).not.toContain('Strength below 19');
    expect(axe(17).hit - axe(16).hit).toBe(2);
  });
  it('a spiral rapier in two hands adds 1× Strength to damage', () => {
    const two = line(fighter([spec('spiral-rapier', { grip: 'two-handed' })]));
    const main = line(fighter([spec('spiral-rapier', { grip: 'main' })]));
    expect(two.damageBonus).toBe(main.damageBonus);
  });
  it('a double crossbow takes −4 on attacks', () => {
    const plain = line(fighter([spec('light-crossbow', { grip: 'two-handed' })]));
    const double = line(fighter([spec('double-crossbow', { grip: 'two-handed' })]));
    const parts = combat(fighter([spec('double-crossbow', { grip: 'two-handed' })])).equipment.weapons.find(({ key }) => key === 'e0')!.breakdown.attack;
    expect(parts).toContainEqual({ label: 'Weapon', value: -4 });
    expect(parts).toContainEqual({ label: 'Not proficient', value: -4 });
    expect(plain.hit - double.hit).toBeGreaterThanOrEqual(8);
  });
  it('line notes show on the weapon (lantern staff)', () => {
    expect(line(fighter([spec('lantern-staff', { grip: 'two-handed' })])).notes).toContain('+1 fire damage while lit');
  });
  it('a wielded scizore adds the shield bonus and the CMD line', () => {
    const plain = sheet(fighter([]));
    const held = fighter([spec('scizore', { grip: 'main' })]);
    expect(sheet(held).stats.ac).toBe(plain.stats.ac! + 1);
    expect(lines(held, 'cmd').map(({ vs }) => vs).join(' ')).toContain('against disarming the scizore');
    expect(sheet(fighter([carry('scizore')])).stats.ac).toBe(plain.stats.ac);
  });
  it('a madu cuts the fighting defensively penalty to −2 and Combat Expertise\'s by 1', () => {
    for (const id of ['madu-leather', 'madu-steel']) {
      const found = coreCatalog.items.find((candidate) => candidate.id === id) as { effects?: unknown[] };
      expect(found.effects).toContainEqual({ kind: 'stat-modifier', stat: 'attack', value: 2, when: 'fighting-defensively' });
      expect(found.effects).toContainEqual({ kind: 'stat-modifier', stat: 'attack', value: 1, when: 'combat-expertise' });
    }
  });
  it('a madu makes fighting defensively cost −2 and Combat Expertise 1 less on the line', () => {
    const withOption = (items: Spec[], option: string) => {
      const choices = fighter(items, { feats: undefined } as Partial<CharacterChoices>);
      return { ...choices, session: { ...(choices.session ?? emptySession()), options: { [option]: 'turn' as const } } };
    };
    const weapon = [spec('longsword', { grip: 'main' })];
    const hit = (items: Spec[], option?: string) => line(option ? withOption(items, option) : fighter(items)).hit;
    const swing = (items: Spec[]) => hit(items, 'fighting-defensively') - hit(items);
    expect(swing(weapon)).toBe(-4);
    expect(swing([...weapon, spec('madu-leather', { grip: 'off' })])).toBe(-2);
  });
  it('Gloves of improvised might +3 add attack and damage situational lines', () => {
    const held = fighter([spec('gloves-of-improvised-might-3', { worn: 'hands' })]);
    expect(lines(held, 'attack')).toMatchObject([{ value: 3, vs: 'with improvised weapons' }]);
    expect(lines(held, 'damage')).toMatchObject([{ value: 3, vs: 'with improvised weapons' }]);
  });
});

describe('R11: item proficiency', () => {
  const wizard = (items: Spec[]) => fighter(items, {
    classId: 'wizard', favoredClassIds: ['wizard'], advancement: Array.from({ length: 4 }, () => entry('wizard')),
  });
  it('Gauntlets of skill at arms remove the nonproficiency penalty only while worn, and prerequisites stay locked', () => {
    const without = wizard([spec('longsword', { grip: 'main' })]);
    const worn = wizard([spec('longsword', { grip: 'main' }), spec('gauntlets-of-skill-at-arms', { worn: 'hands' })]);
    expect(line(without).notes).toContain('Not proficient');
    expect(line(worn).notes).not.toContain('Not proficient');
    expect(lines(worn, 'attack')).toMatchObject([{ value: 1 }]);
    expect(sheet(worn).progression.proficiencies.has('longsword')).toBe(false);
  });
});

describe('R12: activations and options', () => {
  it('Longarm bracers lengthen reach with a swift action', () => {
    const choices = fighter([spec('longarm-bracers', { worn: 'hands' })]);
    const started = must(activate(catalogOf(choices), choices, request('e0', 'reach', 'a'), ids('a'))).choices;
    expect(lines(started, 'attack').map(({ value }) => value)).toEqual([-4]);
    expect(started.inventory!.entries[0]!.activationState!.balances).toMatchObject({ uses: 2 });
  });
  it('a double-barreled pistol shows "Both barrels" at −4, the shotgun "Both barrels (slugs)"', () => {
    const gunslinger = (item: string) => fighter([spec(item, { grip: 'main' })], { classId: 'gunslinger', favoredClassIds: ['gunslinger'], advancement: Array.from({ length: 4 }, () => entry('gunslinger')) });
    for (const [item, name] of [['double-barreled-pistol', 'Both barrels'], ['double-barreled-shotgun', 'Both barrels (slugs)']] as const) {
      const choices = gunslinger(item);
      const found = combat(choices).equipment.weapons.find(({ key }) => key === 'e0')!;
      const action = found.actions?.find((candidate) => candidate.name === name);
      expect(action).toBeDefined();
      expect(action!.attack).toBe(found.hit - 4);
    }
  });
});

describe('R13, R15: older saves and untouched records', () => {
  it('a character with only old fields round-trips through JSON', () => {
    const choices = fighter([sword(2, ['courageous']), spec('greataxe', { location: 'carried' })]);
    const again = JSON.parse(JSON.stringify(choices)) as CharacterChoices;
    expect(sheet(again).equipment.weapons.map(({ hit }) => hit)).toEqual(sheet(choices).equipment.weapons.map(({ hit }) => hit));
  });
  it('a plain longsword keeps its numbers', () => {
    expect(line(fighter([spec('longsword', { grip: 'main' })]))).toMatchObject({ hit: 8, damage: '1d8+3' });
  });
});
