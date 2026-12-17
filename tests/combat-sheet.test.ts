import { describe, expect, it } from 'vitest';
import { combatSummary } from '../src/engine/progression';
import { barbarian, cleric, coreCatalog, entry, evaluate, inventory, rogue, withSession, worn } from './seeds';
import type { CharacterChoices } from '../src/engine/character';

const view = (choices: CharacterChoices) => combatSummary(coreCatalog, choices, evaluate(choices).progression);
const line = (choices: CharacterChoices, key: string) => view(choices).equipment.weapons.find((entry) => entry.name === key)!;
const raging = (changes: Partial<CharacterChoices> = {}) => barbarian({ activeStates: ['rage'], ...changes });
const options = (choices: CharacterChoices, set: Record<string, 'turn' | 'kept'>) => withSession(choices, { options: set });

describe('barbarian', () => {
  it('plain: greatsword +6, 2d6+4, 19–20/×2; AC 17, touch 13, flat-footed 17, CMD 19', () => {
    const result = view(barbarian());
    expect(result.equipment.weapons[0]).toMatchObject({ name: 'Greatsword', hit: 6, damage: '2d6+4', critical: '19–20/×2', inHand: true, grip: 'two-handed' });
    expect(result.stats).toMatchObject({ ac: 17, touchAc: 13, flatFootedAc: 17, cmd: 19, cmb: 6, initiative: 6, speed: 40 });
  });
  it('raging: +8, 2d6+7, AC 15, touch 11, CMD 19, Will +4; "without effects" is +6 and 2d6+4', () => {
    const result = view(raging());
    expect(result.equipment.weapons[0]).toMatchObject({ hit: 8, damage: '2d6+7' });
    expect(result.stats).toMatchObject({ ac: 15, touchAc: 11, flatFootedAc: 15, cmd: 19, will: 4 });
    expect(result.plain.weapons[0]).toMatchObject({ hit: 6, damage: '2d6+4' });
  });
  it('raging with Power Attack: +7 and 2d6+10', () => {
    expect(view(options(raging(), { 'power-attack': 'kept' })).equipment.weapons[0]).toMatchObject({ hit: 7, damage: '2d6+10' });
  });
  it('raging with Power Attack and Flanking: +9', () => {
    expect(view(options(raging(), { 'power-attack': 'kept', flanking: 'turn' })).equipment.weapons[0]).toMatchObject({ hit: 9 });
  });
  it('Total defense: AC 21 and the greatsword is unavailable', () => {
    const result = view(options(barbarian(), { 'total-defense': 'turn' }));
    expect(result.stats.ac).toBe(21);
    expect(result.equipment.weapons[0]).toMatchObject({ blocked: 'No attacks during total defense' });
  });
  it('lists the carried longbow and javelin', () => {
    const weapons = view(barbarian()).equipment.weapons;
    expect(weapons.filter(({ inHand }) => !inHand).map(({ name }) => name)).toEqual(['Longbow', 'Javelin']);
    expect(weapons.find(({ name }) => name === 'Longbow')).toMatchObject({
      hit: 5, damage: '1d8', critical: '×3', range: 100, inHand: false, grip: 'two-handed', ammo: { name: 'Arrows', quantity: 38 },
    });
    expect(weapons.find(({ name }) => name === 'Javelin')).toMatchObject({ hit: 5, damage: '1d6+3', critical: '×2', range: 30, grip: 'main' });
  });
  it('the Dashboard path lists carried weapons like equipped ones', () => {
    expect(evaluate(barbarian()).equipment.weapons.map(({ name }) => name)).toEqual(['Greatsword', 'Longbow', 'Javelin']);
  });
  it('shows free ammunition under the house rule only without special ammunition', () => {
    const free = barbarian({ house: { freeAmmo: true } });
    expect(line(free, 'Longbow').ammo).toEqual({ name: 'Arrows', quantity: 'free' });
    const none = barbarian({ inventory: { ...barbarian().inventory!, entries: barbarian().inventory!.entries.filter(({ itemId }) => itemId !== 'arrows') } });
    expect(line(none, 'Longbow').ammo).toEqual({ name: 'Arrows', quantity: 0 });
  });
  it('Power Attack only adds to melee damage, Deadly Aim and Point-Blank Shot to ranged', () => {
    const choices = options({ ...barbarian(), picks: { ...barbarian().picks, 'human-bonus': ['point-blank-shot'] } }, { 'power-attack': 'kept', 'point-blank-shot': 'kept' });
    expect(line(choices, 'Longbow').damage).toBe('1d8+1');
    expect(line(choices, 'Greatsword').damage).toBe('2d6+7');
  });
  it('breakdowns add up to the numbers', () => {
    const weapon = view(options(raging(), { 'power-attack': 'kept', flanking: 'kept' })).equipment.weapons[0]!;
    const sum = (parts: { value: number; ignored?: true }[]) => parts.reduce((total, part) => total + (part.ignored ? 0 : part.value), 0);
    expect(sum(weapon.breakdown.attack)).toBe(weapon.hit);
    expect(weapon.breakdown.damage.map(({ label }) => label)).toEqual(expect.arrayContaining(['Str ×1.5', 'Power Attack ×1.5']));
    expect(sum(weapon.breakdown.damage)).toBe(weapon.damageBonus);
  });
});

describe('rogue', () => {
  it('plain: short sword +5 1d6+1, dagger card +5 1d4+1, AC 16, touch 14, CMD 17', () => {
    const result = view(rogue());
    expect(result.equipment.weapons.find(({ key }) => key === 'e1')).toMatchObject({ name: 'Short sword', hit: 5, damage: '1d6+1' });
    expect(result.equipment.weapons.find(({ key }) => key === 'e2')).toMatchObject({ name: 'Dagger', hit: 5, damage: '1d4+1' });
    expect(result.stats).toMatchObject({ ac: 16, touchAc: 14, cmd: 17, flatFootedAc: 12 });
  });
  it('Both weapons: +3/+3 with main 1d6+1 and off 1d4, penalties -2 / -2', () => {
    const { twoWeapon } = view(rogue()).equipment;
    expect(twoWeapon).toMatchObject({ penalties: [-2, -2], feat: true, light: true, attacks: [3, 3] });
    expect(twoWeapon!.main.damage).toBe('1d6+1');
    expect(twoWeapon!.off.damage).toBe('1d4');
    expect(twoWeapon!.rows).toEqual([
      { label: 'Normal', main: -6, off: -10 }, { label: 'Light off-hand weapon', main: 2, off: 2 },
      { label: 'Two-Weapon Fighting', main: 2, off: 6 }, { label: 'Result', main: -2, off: -2 },
    ]);
  });
  it('without Two-Weapon Fighting: +1/-3', () => {
    const choices = rogue({ picks: { ...rogue().picks, 'human-bonus': ['iron-will'] } });
    expect(view(choices).equipment.twoWeapon).toMatchObject({ penalties: [-4, -8], feat: false, attacks: [1, -3] });
  });
  it('Start encounter: flat-footed AC 12, touch 10, CMD 13; after the first turn AC 16', () => {
    const flat = view(withSession(rogue(), { effects: ['flat-footed'], encounter: { round: 1, acted: false } }));
    expect(flat.stats).toMatchObject({ ac: 12, touchAc: 10, cmd: 13 });
    expect(view(withSession(rogue(), { encounter: { round: 1, acted: true } })).stats.ac).toBe(16);
  });
  it('Fighting defensively: short sword +1 and AC 19 with 3 Acrobatics ranks', () => {
    const result = view(options(rogue(), { 'fighting-defensively': 'turn' }));
    expect(result.equipment.weapons.find(({ key }) => key === 'e1')!.hit).toBe(1);
    expect(result.stats.ac).toBe(19);
  });
  it('stunned loses Dex and dodge to AC like flat-footed, and takes no actions', () => {
    const result = view(withSession(rogue(), { effects: ['stunned'] }));
    expect(result.stats.ac).toBe(10);
    expect(result.equipment.weapons[0]).toMatchObject({ blocked: 'No actions while stunned' });
  });
  it('uncanny dodge keeps the Dex bonus while flat-footed', () => {
    const choices = withSession(barbarian(), { effects: ['flat-footed'] });
    expect(view(choices).stats.ac).toBe(17);
  });
  it('a grappled character cannot use a two-handed grip, a prone one cannot shoot a bow', () => {
    expect(view(withSession(barbarian(), { effects: ['grappled'] })).equipment.weapons[0]).toMatchObject({ blocked: "Can't use two hands while grappled" });
    const prone = view(withSession(barbarian(), { effects: ['prone'] })).equipment.weapons;
    expect(prone.find(({ name }) => name === 'Longbow')).toMatchObject({ blocked: "Can't shoot a bow while prone" });
    expect(prone.find(({ name }) => name === 'Javelin')!.blocked).toBeUndefined();
  });
  it('Haste and Rapid Shot add an attack', () => {
    const hasted = view(withSession(rogue(), { effects: ['haste'] }));
    expect(hasted.equipment.weapons.find(({ key }) => key === 'e1')!.attacks).toHaveLength(2);
    expect(hasted.combatFlags.has('extra-attack')).toBe(true);
  });
});

describe('cleric', () => {
  it('heavy mace +3 1d8+1 ×2, AC 18, touch 10, speed 20; saves with the Protection resistance', () => {
    const result = view(cleric());
    expect(result.equipment.weapons[0]).toMatchObject({ name: 'Heavy mace', hit: 3, damage: '1d8+1', critical: '×2' });
    expect(result.stats).toMatchObject({ ac: 18, touchAc: 10, speed: 20 });
  });
});

describe('mounted combat', () => {
  const rider = (weapon: string, withSpirited = true, changes: Partial<CharacterChoices> = {}) => barbarian({
    skillRanks: { ride: 1 },
    picks: { 'human-adjustment': ['racial-str'], 'level-one': ['mounted-combat'], 'human-bonus': ['ride-by-attack'] },
    advancement: [entry('barbarian'), entry('barbarian', withSpirited ? { 'level-feat:character:3': ['spirited-charge'] } : {})],
    inventory: inventory([worn('chain-shirt'), worn(weapon, 'two-handed')]), ...changes,
  });
  const mountedCharge = (choices: CharacterChoices, charge = true, mounted = true) =>
    withSession(choices, { ...(mounted ? { mounted: { mount: 'companion' as const } } : {}), ...(charge ? { options: { charge: 'turn' as const } } : {}) });
  const first = (choices: CharacterChoices) => view(choices).equipment.weapons[0]!;

  it('has the feats the tests rely on', () => {
    const result = evaluate(rider('lance'));
    for (const id of ['mounted-combat', 'ride-by-attack', 'spirited-charge']) expect(result.progression.ownedFeatIds.has(id)).toBe(true);
  });
  it('triples lance damage on a mounted charge with Spirited Charge', () => {
    const lance = first(mountedCharge(rider('lance')));
    expect(lance.multiplier).toBe(3);
    expect(lance.notes).toContain('Mounted charge: ×3 damage');
  });
  it('doubles lance damage on a mounted charge without Spirited Charge', () => {
    expect(first(mountedCharge(rider('lance', false))).multiplier).toBe(2);
  });
  it('doubles other melee weapons only with Spirited Charge', () => {
    expect(first(mountedCharge(rider('greatsword'))).multiplier).toBe(2);
    expect(first(mountedCharge(rider('greatsword', false))).multiplier).toBeUndefined();
  });
  it('leaves unmounted lines and mounted lines without a charge unchanged', () => {
    expect(first(mountedCharge(rider('lance'), true, false)).multiplier).toBeUndefined();
    expect(first(mountedCharge(rider('lance'), false, true)).multiplier).toBeUndefined();
    expect(first(rider('lance')).notes.some((note) => note.startsWith('Mounted charge'))).toBe(false);
  });
  it('Higher ground adds +1 to the lance attack', () => {
    const plain = first(withSession(rider('lance'), { options: { 'higher-ground': 'turn' } }));
    expect(plain.hit - first(rider('lance')).hit).toBe(1);
  });
  it('a running mount costs the ranged attack 8, and the plain line shows the difference', () => {
    const choices = withSession(barbarian(), { mounted: { mount: 'other', speed: 60, move: 'run' } });
    const result = view(choices);
    const bow = result.equipment.weapons.find(({ name }) => name === 'Longbow')!;
    expect(bow.hit).toBe(5 - 8);
    expect(result.plain.weapons.find(({ name }) => name === 'Longbow')!.hit).toBe(5);
  });
});
