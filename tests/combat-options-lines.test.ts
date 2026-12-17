import { describe, expect, it } from 'vitest';
import type { Shield } from '../src/catalog/types';
import { emptySession, evaluateCharacter, type InventoryEntry } from '../src/engine/character';
import type { OptionContext } from '../src/engine/combat';
import { buildWeaponView } from '../src/engine/equipment';
import { barbarian, coreCatalog, evaluate } from './seeds';

const grip = (itemId: string, g: InventoryEntry['grip'], extra: Partial<InventoryEntry> = {}): InventoryEntry =>
  ({ key: `${itemId}-${g}`, itemId, location: 'equipped', grip: g, quantity: 1, size: 'medium', ...extra });
const modifier = (effect: object, source = 'Test') => ({ effect, source, origin: { kind: 'feat', id: source } }) as never;
const context = (bab: number, extra: Partial<OptionContext> = {}): OptionContext => ({
  catalog: coreCatalog, bab, casterLevel: 0, classLevels: new Map(), totalLevel: Math.max(1, bab),
  modifiers: { str: 4, dex: 2, con: 2, int: 0, wis: 0, cha: 0 }, ranks: {},
  feats: new Set(), features: new Set(), selected: new Set(), states: new Set(), owned: [], uses: new Map(), ...extra,
});
interface Setup {
  bab?: number; strength?: number; options?: Record<string, 'turn' | 'kept'>; ctx?: Partial<OptionContext>; melee?: number;
  attackParts?: { source: string; value: number; bonusType: 'untyped' }[]; extra?: Partial<Parameters<typeof buildWeaponView>[0]>; shield?: Shield;
}
const view = (entries: InventoryEntry[], { bab = 8, strength = 4, options, ctx, melee, attackParts = [], extra, shield }: Setup = {}) => buildWeaponView({
  catalog: coreCatalog, inventory: { coins: 0, log: [], entries }, size: 'medium', strength, dexterity: 2,
  melee: melee ?? bab + strength, ranged: bab + 2, iterativeAttacks: bab >= 6 ? [bab, bab - 5] : [bab], effects: [], criticalWeapons: new Set(),
  alwaysDamage: 0, alwaysMeleeDamage: 0, finesse: false, proficiency: { proficiencies: new Set(['simple-weapons', 'martial-weapons', 'shields']) },
  ...(shield ? { shield } : {}), ...extra,
  combat: {
    bab, feats: new Set(), options, optionContext: context(bab, { feats: new Set(), ...ctx }), flags: new Set(), includeCarried: true, freeAmmo: false,
    mounted: false, mightyCharge: false, supremeCharge: false, attackParts: { melee: attackParts as never, ranged: [] },
    damageParts: [], meleeDamageParts: [], attackPenalty: 0, abilityLabels: { str: 'Str', dex: 'Dex' },
  },
});
const sum = (parts: { value: number; ignored?: true }[]) => parts.reduce((total, part) => total + (part.ignored ? 0 : part.value), 0);
const greatsword = () => [grip('greatsword', 'two-handed')];

describe('Furious Focus (R6)', () => {
  const focus = modifier({ kind: 'option-modifier', option: 'power-attack', firstAttack: 'two-handed' }, 'Furious Focus');
  const setup = (owned: object[]) => ({
    bab: 8, melee: 8 + 4 - 3, options: { 'power-attack': 'kept' as const },
    attackParts: [{ source: 'Power Attack', value: -3, bonusType: 'untyped' as const }], ctx: { feats: new Set(['power-attack']), owned: owned as never },
  });
  it('the first attack of a two-handed weapon skips the penalty, the second takes it', () => {
    const plain = view(greatsword(), setup([])).lines[0]!;
    const free = view(greatsword(), setup([focus])).lines[0]!;
    expect(plain.attacks).toEqual([9, 4]);
    expect(free.attacks).toEqual([12, 4]);
    expect(free.hit).toBe(12);
    expect(sum(free.breakdown.attack)).toBe(free.hit);
  });
  it('a longsword held in one hand takes it on both attacks', () => {
    const line = view([grip('longsword', 'main')], setup([focus])).lines[0]!;
    expect(line.attacks).toEqual([9, 4]);
  });
});

describe('action lines (R7, R8)', () => {
  const vital = (id: string, owned: object[] = []) => ({
    ctx: { feats: new Set([id]), owned: owned as never }, bab: id === 'greater-vital-strike' ? 16 : 8,
  });
  it('Vital Strike with a greatsword: 4d6 and the line bonus', () => {
    const line = view(greatsword(), vital('vital-strike')).lines[0]!;
    expect(line.damageBonus).toBe(6);
    expect(line.actions?.[0]).toMatchObject({ id: 'vital-strike', attack: line.hit, damage: '4d6+6' });
    expect(sum(line.actions![0]!.breakdown.damage)).toBe(6);
  });
  it('Devastating Strike adds 2; Greater Vital Strike is 8d6 and +6 with Improved Devastating Strike confirming', () => {
    const ds = modifier({ kind: 'option-modifier', option: 'vital-strike', dieBonus: { value: 2, max: 6 } }, 'Devastating Strike');
    const line = view(greatsword(), vital('vital-strike', [ds])).lines[0]!;
    expect(line.actions?.[0]?.damage).toBe('4d6+8');
    expect(sum(line.actions![0]!.breakdown.damage)).toBe(8);
    const greater = [modifier({ kind: 'option-modifier', option: 'greater-vital-strike', dieBonus: { value: 2, max: 6 } }),
      modifier({ kind: 'option-modifier', option: 'greater-vital-strike', confirm: true })];
    const big = view(greatsword(), vital('greater-vital-strike', greater)).lines[0]!;
    expect(big.actions?.[0]?.damage).toBe('8d6+12');
    expect(big.actions?.[0]?.note).toContain('+6 to confirm critical hits');
  });
  it('Cleave shows under a melee weapon only', () => {
    const line = view([...greatsword()], { ctx: { feats: new Set(['cleave']) } }).lines[0]!;
    expect(line.actions?.map(({ id }) => id)).toEqual(['cleave']);
    const bow = view([grip('longbow', 'two-handed')], { ctx: { feats: new Set(['cleave']) } }).lines[0]!;
    expect(bow.actions).toBeUndefined();
  });
  it('Overhand Chop replaces the grip multiplier with ×2 Strength', () => {
    const line = view(greatsword(), { strength: 4, ctx: { features: new Set(['fighter-two-handed-overhand-chop']) } }).lines[0]!;
    expect(line.damageBonus).toBe(6);
    expect(line.actions?.[0]).toMatchObject({ id: 'overhand-chop', damage: '2d6+8' });
    expect(sum(line.actions![0]!.breakdown.damage)).toBe(8);
  });
  it('Devastating Blow is 5 below the first attack', () => {
    const line = view(greatsword(), { ctx: { features: new Set(['fighter-two-handed-devastating-blow']) } }).lines[0]!;
    expect(line.actions?.[0]?.attack).toBe(line.hit - 5);
  });
  it('Death or Glory at BAB 11 adds +5 to attack and damage', () => {
    const line = view(greatsword(), { bab: 11, ctx: { feats: new Set(['death-or-glory']) } }).lines[0]!;
    expect(line.actions?.[0]?.attack).toBe(line.hit + 5);
    expect(line.actions?.[0]?.damage).toBe('2d6+11');
    expect(sum(line.actions![0]!.breakdown.attack)).toBe(line.actions![0]!.attack);
  });
  it("Medusa's Wrath names the unarmed strike's first attack", () => {
    const line = view([], { ctx: { feats: new Set(['medusa-s-wrath']) }, extra: { unarmed: {} } }).lines.find(({ key }) => key === 'unarmed-strike')!;
    expect(line.actions?.[0]?.note).toContain(`at +${line.hit} against a dazed`);
  });
});

describe('off hand and thrown (R9, R10)', () => {
  const pair = [grip('short-sword', 'main'), grip('longsword', 'off')];
  it('Double Slice adds full Strength in the off-hand line', () => {
    const plain = view(pair, { strength: 3 }).twoWeapon!;
    expect(plain.off.damage).toBe('1d8+1');
    const slice = view(pair, { strength: 3, extra: { doubleSlice: true } }).twoWeapon!;
    expect(slice.off.damage).toBe('1d8+3');
    expect(slice.off.breakdown.damage[0]).toEqual({ label: 'Str (Double Slice)', value: 3 });
  });
  it('Shield Master removes the penalty and adds the shield enhancement to the bash', () => {
    const shield = coreCatalog.items.find(({ id }) => id === 'heavy-steel-shield') as Shield;
    const entries = [grip('longsword', 'main'), { key: 'shield', itemId: 'heavy-steel-shield', location: 'equipped' as const, quantity: 1, size: 'medium' as const, enhancement: 1 }];
    const plain = view(entries, { strength: 3, shield }).twoWeapon!;
    const master = view(entries, { strength: 3, shield, extra: { shieldMaster: true } }).twoWeapon!;
    expect(master.penalties[1]).toBe(0);
    expect(master.rows).toContainEqual({ label: 'Shield Master', main: 0, off: -plain.penalties[1] });
    expect(master.rows.at(-1)).toEqual({ label: 'Result', main: plain.penalties[0], off: 0 });
    expect(master.off.hit).toBe(plain.off.hit - plain.penalties[1] + 1);
    expect(master.off.damageBonus).toBe(plain.off.damageBonus + 1);
    expect(sum(master.off.breakdown.damage)).toBe(master.off.damageBonus);
  });
  it('Two-Handed Thrower adds 1½ × Strength to a spear held in two hands', () => {
    const plain = view([grip('spear', 'two-handed')], { strength: 3 }).lines.find(({ key }) => key.endsWith(':thrown'))!;
    const thrower = view([grip('spear', 'two-handed')], { strength: 3, extra: { twoHandedThrower: true } }).lines.find(({ key }) => key.endsWith(':thrown'))!;
    expect(plain.damageBonus).toBe(3);
    expect(thrower.damageBonus).toBe(4);
    expect(thrower.breakdown.damage[0]!.label).toBe('Str ×1.5 (Two-Handed Thrower)');
  });
});

describe('style feats (R11)', () => {
  // The style feats need long prerequisite chains, so the test drops them.
  const open = { ...coreCatalog, feats: coreCatalog.feats.map((feat) => ({ ...feat, prerequisites: [] })) };
  const sheet = (feats: string[], states: string[], options: Record<string, 'turn' | 'kept'> = {}) => evaluateCharacter(open, {
    ...barbarian(), picks: { ...barbarian().picks, 'level-one': [feats[0]!], 'human-bonus': [feats[1]!] }, activeStates: states,
    session: { ...emptySession(), options },
  });
  it('Snapping Turtle Clutch gives +1 CMD only while the style is on', () => {
    const feats = ['snapping-turtle-style', 'snapping-turtle-clutch'];
    expect(sheet(feats, ['snapping-turtle-style']).stats.cmd! - sheet(feats, []).stats.cmd!).toBe(1);
  });
  it('Fox Trickery shows a +4 dirty trick line while Fox Style is on', () => {
    const feats = ['fox-style', 'fox-trickery'];
    const lines = (states: string[]) => JSON.stringify(sheet(feats, states).progression.maneuvers.find(({ id }) => id === 'dirty-trick')!.lines);
    expect(lines([])).not.toContain('Intelligence 19');
    expect(lines(['fox-style'])).toMatch(/"vs":"with Intelligence 19 or higher".*"value":4|"value":4.*"vs":"with Intelligence 19 or higher"/);
  });
  it('fighting defensively costs 2 with Crane Style and 1 more back with Crane Riposte', () => {
    const attack = (feats: string[]) => sheet(feats, [], { 'fighting-defensively': 'kept' }).stats.melee;
    const none = sheet(['dodge', 'dodge'], [], {}).stats.melee!;
    expect(attack(['dodge', 'dodge']) ).toBe(none - 4);
    expect(attack(['crane-style', 'dodge'])).toBe(none - 2);
    expect(attack(['crane-style', 'crane-riposte'])).toBe(none - 1);
  });
  it('a saved session with an unknown option id still counts the known ones', () => {
    const choices = { ...barbarian(), session: { ...emptySession(), options: { 'power-attack': 'kept' as const, 'gone-option': 'turn' as const } } };
    expect(evaluate(choices).stats.melee).toBe(evaluate(barbarian()).stats.melee! - 1);
  });
});
