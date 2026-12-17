import { describe, expect, it } from 'vitest';
import { emptySession } from '../src/engine/character';
import {
  movement, nextOptionState, optionDamage, optionDisabled, optionEffects, ownedOptions, twoWeaponPenalties, type OptionContext,
} from '../src/engine/combat';
import { setOption } from '../src/engine/session';
import type { CombatFlag } from '../src/catalog/types';
import { coreCatalog } from './seeds';

const feats = ['power-attack', 'combat-expertise', 'deadly-aim', 'rapid-shot', 'point-blank-shot'];
const context = (bab = 3, acrobatics = 0, mountedArchery = false): OptionContext => ({
  catalog: coreCatalog, bab, casterLevel: 0, classLevels: new Map(), totalLevel: Math.max(1, bab),
  modifiers: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ranks: { acrobatics },
  feats: new Set(feats), features: new Set(), selected: new Set(), states: new Set(), owned: [], uses: new Map(), ...(mountedArchery ? { mountedArchery } : {}),
});
const on = (options: Record<string, 'turn' | 'kept'>) => ({ ...emptySession(), options });
/** The sum of each stat and bonus type, as the sheet adds them. */
const sums = (effects: object[]) => {
  const total: Record<string, number> = {};
  for (const { stat, value, bonusType } of effects as { stat?: string; value?: unknown; bonusType?: string }[]) total[`${stat}${bonusType ? `:${bonusType}` : ''}`] = (total[`${stat}${bonusType ? `:${bonusType}` : ''}`] ?? 0) + (value as number);
  return total;
};
const stats = (session = emptySession(), bab = 3, acrobatics = 0, mountedArchery = false) =>
  optionEffects(session, context(bab, acrobatics, mountedArchery)).map(({ effect, source }) => ({ ...effect, source }));
const option = (id: string) => coreCatalog.combatOptions.find((entry) => entry.id === id)!;
const disabled = (session: ReturnType<typeof on>, id: string) => optionDisabled(session, context(), option(id));
const damage = (session: ReturnType<typeof on>, bab: number, kind: 'melee' | 'ranged' | 'thrown', grip: 'main' | 'off' | 'two-handed', light: boolean) =>
  optionDamage(session, context(bab), kind, grip, light).value;

describe('available options', () => {
  it('lists feat options only with the feat, in the documented order', () => {
    const owned = (...ids: string[]) => ownedOptions({ ...context(), feats: new Set(ids) }).map(({ id }) => id);
    expect(owned()).toEqual(['flanking', 'fighting-defensively', 'total-defense', 'charge', 'higher-ground']);
    expect(owned('power-attack', 'deadly-aim', 'point-blank-shot')).toEqual(
      ['power-attack', 'deadly-aim', 'point-blank-shot', 'flanking', 'fighting-defensively', 'total-defense', 'charge', 'higher-ground']);
  });
});

describe('option effects', () => {
  it('Power Attack costs 1 per 4 BAB (minimum 1) on melee and CMB', () => {
    expect(stats(on({ 'power-attack': 'kept' }), 3)).toEqual([
      { kind: 'stat-modifier', stat: 'melee', value: -1, source: 'Power Attack', },
      { kind: 'stat-modifier', stat: 'cmb', value: -1, source: 'Power Attack' },
    ]);
    expect(stats(on({ 'power-attack': 'turn' }), 4)[0]).toMatchObject({ stat: 'melee', value: -2 });
    expect(stats(on({ 'power-attack': 'turn' }), 8)[0]).toMatchObject({ value: -3 });
  });
  it('Combat Expertise adds a dodge bonus equal to its penalty', () => {
    expect(stats(on({ 'combat-expertise': 'kept' }), 4)).toContainEqual(
      { kind: 'stat-modifier', stat: 'ac', value: 2, bonusType: 'dodge', source: 'Combat Expertise' });
  });
  it('Fighting defensively gives +2 dodge, or +3 with 3 Acrobatics ranks', () => {
    expect(sums(stats(on({ 'fighting-defensively': 'turn' }), 3, 2))).toEqual({ attack: -4, 'ac:dodge': 2 });
    expect(sums(stats(on({ 'fighting-defensively': 'turn' }), 3, 3))).toEqual({ attack: -4, 'ac:dodge': 3 });
  });
  it('Total defense gives +4 dodge, or +6 with 3 Acrobatics ranks', () => {
    expect(sums(stats(on({ 'total-defense': 'turn' }), 3, 0))).toEqual({ 'ac:dodge': 4 });
    expect(sums(stats(on({ 'total-defense': 'turn' }), 3, 3))).toEqual({ 'ac:dodge': 6 });
  });
  it('Charge, Flanking, Rapid Shot, Point-Blank Shot and Deadly Aim', () => {
    expect(stats(on({ charge: 'turn' }))).toEqual([
      expect.objectContaining({ stat: 'melee', value: 2 }), expect.objectContaining({ stat: 'ac', value: -2 })]);
    expect(stats(on({ flanking: 'kept' }))).toEqual([expect.objectContaining({ stat: 'melee', value: 2 })]);
    expect(stats(on({ 'rapid-shot': 'kept' }))).toEqual([expect.objectContaining({ stat: 'ranged', value: -2 })]);
    expect(stats(on({ 'point-blank-shot': 'kept' }))).toEqual([expect.objectContaining({ stat: 'ranged', value: 1 })]);
    expect(stats(on({ 'deadly-aim': 'kept' }), 4)).toEqual([expect.objectContaining({ stat: 'ranged', value: -2 })]);
  });
  it('is empty with no options on', () => {
    expect(stats()).toEqual([]);
  });
});

describe('option damage', () => {
  it('Power Attack at BAB 4: +6 two-handed, +4 one-handed, +2 off-hand', () => {
    const session = on({ 'power-attack': 'kept' });
    expect(damage(session, 4, 'melee', 'two-handed', false)).toBe(6);
    expect(damage(session, 4, 'melee', 'main', false)).toBe(4);
    expect(damage(session, 4, 'melee', 'off', false)).toBe(2);
  });
  it('Power Attack at BAB 3 is +2, and +3 two-handed', () => {
    expect(damage(on({ 'power-attack': 'kept' }), 3, 'melee', 'two-handed', false)).toBe(3);
  });
  it('a light weapon gets no two-handed bonus, and Power Attack skips ranged weapons', () => {
    const session = on({ 'power-attack': 'kept' });
    expect(damage(session, 4, 'melee', 'two-handed', true)).toBe(4);
    expect(damage(session, 4, 'ranged', 'main', false)).toBe(0);
  });
  it('Deadly Aim and Point-Blank Shot add to ranged damage only', () => {
    expect(damage(on({ 'deadly-aim': 'kept', 'point-blank-shot': 'turn' }), 4, 'ranged', 'main', false)).toBe(5);
    expect(damage(on({ 'deadly-aim': 'kept' }), 4, 'melee', 'main', false)).toBe(0);
  });
});

describe('tapping options', () => {
  it('cycles off → this turn → kept on → off', () => {
    expect(nextOptionState(undefined, 'cycle')).toBe('turn');
    expect(nextOptionState('turn', 'cycle')).toBe('kept');
    expect(nextOptionState('kept', 'cycle')).toBeUndefined();
  });
  it('toggles off ↔ this turn, or off ↔ kept on', () => {
    expect(nextOptionState(undefined, 'turn')).toBe('turn');
    expect(nextOptionState('turn', 'turn')).toBeUndefined();
    expect(nextOptionState(undefined, 'kept')).toBe('kept');
    expect(nextOptionState('kept', 'kept')).toBeUndefined();
  });
});

describe('exclusions', () => {
  it('Total defense switches off Fighting defensively, Charge and Combat Expertise', () => {
    const next = setOption(on({ 'fighting-defensively': 'turn', charge: 'kept', 'combat-expertise': 'kept', 'power-attack': 'kept' }), context(), 'total-defense', 'turn');
    expect(next.options).toEqual({ 'power-attack': 'kept', 'total-defense': 'turn' });
  });
  it('setting an option off removes it', () => {
    expect(setOption(on({ charge: 'turn' }), context(), 'charge', undefined).options).toEqual({});
  });
  it('disables options while Total defense is on', () => {
    const session = on({ 'total-defense': 'turn' });
    expect(disabled(session, 'charge')).toBe('Not with total defense');
    expect(disabled(session, 'fighting-defensively')).toBe('Not with total defense');
    expect(disabled(session, 'combat-expertise')).toBe('Not with total defense');
    expect(disabled(session, 'power-attack')).toBeUndefined();
  });
  it("disables Charge while fatigued, exhausted, entangled or on difficult terrain", () => {
    for (const id of ['fatigued', 'exhausted', 'entangled']) {
      expect(disabled({ ...emptySession(), effects: [id] } as never, 'charge')).toBe("Can't charge now");
    }
    expect(disabled({ ...emptySession(), difficultTerrain: true } as never, 'charge')).toBe("Can't charge now");
    expect(disabled(emptySession() as never, 'charge')).toBeUndefined();
  });
  it('refuses to turn on a disabled option', () => {
    const session = { ...on({ 'total-defense': 'turn' }) };
    expect(setOption(session, context(), 'charge', 'turn').options).toEqual({ 'total-defense': 'turn' });
  });
});

describe('two-weapon penalties', () => {
  it.each([
    [false, false, [-6, -10]], [true, false, [-4, -4]], [false, true, [-4, -8]], [true, true, [-2, -2]],
  ])('feat %s, light off hand %s → %j', (feat, light, expected) => {
    expect(twoWeaponPenalties(feat, light)).toEqual(expected);
  });
});

describe('movement', () => {
  const flags = (...ids: CombatFlag[]) => new Set<CombatFlag>(ids);
  it('speed 40: 40 / 80 / 160 / 80, climb 10', () => {
    expect(movement(40, flags(), false, false)).toMatchObject({ move: 40, double: 80, run: 160, charge: 80, climb: 10, step: true });
  });
  it('difficult terrain halves moves and blocks running, charging and the 5-foot step', () => {
    expect(movement(40, flags(), true, false)).toMatchObject({ move: 20, double: 40, run: 0, charge: 0, step: false });
  });
  it('heavy armor runs at ×3', () => {
    expect(movement(20, flags(), false, true).run).toBe(60);
  });
  it('exhausted at speed 30 moves 15 and cannot run', () => {
    expect(movement(30, flags('half-speed', 'no-run'), false, false)).toMatchObject({ move: 15, run: 0, charge: 0 });
  });
  it('rounds a halved speed down to 5 ft', () => {
    expect(movement(35, flags('half-speed'), false, false).move).toBe(15);
  });
  it('a grappled character cannot move, a prone one crawls', () => {
    expect(movement(30, flags('no-move'), false, false)).toMatchObject({ move: 0, double: 0, run: 0, charge: 0, step: false, noMove: true });
    expect(movement(30, flags('prone'), false, false)).toMatchObject({ prone: true, noMove: false, step: false });
  });
  it('climb and swim are at least 5 ft', () => {
    expect(movement(10, flags(), false, false).climb).toBe(5);
  });
  it('has nothing without a speed', () => {
    expect(movement(null, flags(), false, false)).toMatchObject({ move: 0, run: 0 });
  });
});

describe('Higher ground', () => {
  it('adds +1 to melee attacks for everyone', () => {
    expect(stats(on({ 'higher-ground': 'turn' }))).toEqual([{ kind: 'stat-modifier', stat: 'melee', value: 1, source: 'Higher ground' }]);
  });
});

describe('mounted ranged penalties', () => {
  const mounted = (move?: 'double' | 'run') => ({ ...emptySession(), mounted: { mount: 'companion' as const, ...(move ? { move } : {}) } });
  it('costs 4 when the mount double moves and 8 when it runs', () => {
    expect(stats(mounted('double'))).toEqual([{ kind: 'stat-modifier', stat: 'ranged', value: -4, source: 'Mounted' }]);
    expect(stats(mounted('run'))).toEqual([{ kind: 'stat-modifier', stat: 'ranged', value: -8, source: 'Mounted' }]);
  });
  it('is halved with Mounted Archery', () => {
    expect(stats(mounted('double'), 3, 0, true)[0]).toMatchObject({ stat: 'ranged', value: -2 });
    expect(stats(mounted('run'), 3, 0, true)[0]).toMatchObject({ stat: 'ranged', value: -4 });
  });
  it('has no penalty at up to speed or when not riding', () => {
    expect(stats(mounted())).toEqual([]);
    expect(stats({ ...emptySession() })).toEqual([]);
  });
});

describe('mount movement', () => {
  it('a mount with speed 50 moves 50, double moves 100, runs 200 and charges 100', () => {
    expect(movement(50, new Set(), false, false)).toMatchObject({ move: 50, double: 100, run: 200, charge: 100 });
  });
});
