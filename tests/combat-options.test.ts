import { describe, expect, it } from 'vitest';
import { emptySession, type CharacterChoices } from '../src/engine/character';
import { activeOptions, optionDamage, optionDisabled, optionEffects, optionText, ownedOptions } from '../src/engine/combat';
import { setOption } from '../src/engine/session';
import { combatSummary } from '../src/engine/progression';
import { barbarian, coreCatalog, evaluate, withSession } from './seeds';

const view = (choices: CharacterChoices) => combatSummary(coreCatalog, choices, evaluate(choices).progression);
const on = (choices: CharacterChoices, set: Record<string, 'turn' | 'kept'>) => withSession(choices, { options: set });
const context = (choices: CharacterChoices) => evaluate(choices).optionContext;
const names = (choices: CharacterChoices) => ownedOptions(context(choices)).map(({ id }) => id);

describe('catalog options', () => {
  it('lists the ten original options first, in the documented order', () => {
    expect(names(barbarian())).toEqual(['power-attack', 'flanking', 'fighting-defensively', 'total-defense', 'charge', 'higher-ground']);
  });
  it('writes option text with finished numbers', () => {
    const choices = on(barbarian(), { 'power-attack': 'kept' });
    const ctx = context(choices);
    const power = ownedOptions(ctx).find(({ id }) => id === 'power-attack')!;
    expect(optionText(power, ctx, 'two-handed', false)).toBe('-1 melee, -1 CMB, +3 damage two-handed');
  });
  it('Fighting defensively reads the Acrobatics ranks', () => {
    const ctx = context(barbarian());
    const defensive = ownedOptions(ctx).find(({ id }) => id === 'fighting-defensively')!;
    expect(optionText(defensive, ctx, 'main', false)).toBe('-4 attacks, +2 dodge AC');
  });
});

describe('option sums', () => {
  it('Power Attack at BAB 3 costs 1 on melee and CMB', () => {
    const choices = on(barbarian(), { 'power-attack': 'kept' });
    const effects = optionEffects(choices.session!, context(choices)).map(({ effect }) => effect);
    expect(effects).toEqual([
      { kind: 'stat-modifier', stat: 'melee', value: -1 },
      { kind: 'stat-modifier', stat: 'cmb', value: -1 },
    ]);
  });
  it('Power Attack damage: 3 two-handed, 2 main hand, 1 off hand', () => {
    const choices = on(barbarian(), { 'power-attack': 'kept' });
    const ctx = context(choices);
    const session = choices.session!;
    expect(optionDamage(session, ctx, 'melee', 'two-handed', false).value).toBe(3);
    expect(optionDamage(session, ctx, 'melee', 'main', false).value).toBe(2);
    expect(optionDamage(session, ctx, 'melee', 'off', false).value).toBe(1);
  });
});

describe('exclusions and needs', () => {
  it('Total defense disables Charge and clears it', () => {
    const choices = on(barbarian(), { 'total-defense': 'turn' });
    const ctx = context(choices);
    expect(optionDisabled(choices.session!, ctx, ownedOptions(ctx).find(({ id }) => id === 'charge')!)).toBe('Not with total defense');
    expect(setOption(on(barbarian(), { charge: 'kept' }).session!, ctx, 'total-defense', 'turn').options).toEqual({ 'total-defense': 'turn' });
  });
  it('an unknown saved option id is ignored', () => {
    const choices = on(barbarian(), { 'power-attack': 'kept', 'gone-option': 'turn' });
    expect(activeOptions(choices.session!, context(choices)).map(({ id }) => id)).toEqual(['power-attack']);
    expect(view(choices).equipment.weapons[0]).toBeDefined();
  });
  it('starts with an empty session', () => {
    expect(emptySession().options).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Engine rules with a hand-built context and weapon lines
// ---------------------------------------------------------------------------------------------------------------------

import { dieBonus, lineActions, optionEffects as effectsOf, type OptionContext } from '../src/engine/combat';

const modifier = (effect: object, source = 'Test'): OptionContext['owned'][number] => ({ effect, source, origin: { kind: 'feat', id: source } } as never);
const base = (bab: number, extra: Partial<OptionContext> = {}): OptionContext => ({
  catalog: coreCatalog, bab, casterLevel: 0, classLevels: new Map(), totalLevel: Math.max(1, bab),
  modifiers: { str: 4, dex: 2, con: 2, int: 0, wis: 0, cha: 0 }, ranks: { acrobatics: 0 },
  feats: new Set(), features: new Set(), selected: new Set(), states: new Set(), owned: [], uses: new Map(), ...extra,
});
const sessionOn = (options: Record<string, 'turn' | 'kept'>) => ({ ...emptySession(), options });
const sums = (effects: ReturnType<typeof effectsOf>) => {
  const total: Record<string, number> = {};
  for (const { effect } of effects) {
    if (effect.kind !== 'stat-modifier') continue;
    const key = `${effect.stat}:${effect.bonusType ?? 'untyped'}`;
    total[key] = (total[key] ?? 0) + (effect.value as number);
  }
  return total;
};
const everyFeat = ['power-attack', 'combat-expertise', 'deadly-aim', 'rapid-shot', 'point-blank-shot'];

/** Today's numbers for the ten options, kept as a reference for R1. */
function reference(options: string[], bab: number, ranks: number) {
  const penalty = 1 + Math.floor(bab / 4);
  const trained = ranks >= 3;
  const total: Record<string, number> = {};
  const add = (stat: string, value: number, type = 'untyped') => { total[`${stat}:${type}`] = (total[`${stat}:${type}`] ?? 0) + value; };
  for (const id of options) {
    if (id === 'power-attack') { add('melee', -penalty); add('cmb', -penalty); }
    if (id === 'combat-expertise') { add('melee', -penalty); add('cmb', -penalty); add('ac', penalty, 'dodge'); }
    if (id === 'deadly-aim') add('ranged', -penalty);
    if (id === 'rapid-shot') add('ranged', -2);
    if (id === 'point-blank-shot') add('ranged', 1);
    if (id === 'flanking') add('melee', 2);
    if (id === 'fighting-defensively') { add('attack', -4); add('ac', trained ? 3 : 2, 'dodge'); }
    if (id === 'total-defense') add('ac', trained ? 6 : 4, 'dodge');
    if (id === 'charge') { add('melee', 2); add('ac', -2); }
    if (id === 'higher-ground') add('melee', 1);
  }
  return total;
}

describe('R1: the ten options keep their numbers', () => {
  const ids = ['power-attack', 'combat-expertise', 'deadly-aim', 'rapid-shot', 'point-blank-shot', 'flanking', 'fighting-defensively', 'total-defense', 'charge', 'higher-ground'];
  it.each([0, 4, 8, 20])('at BAB %i, with 0 and 3 Acrobatics ranks', (bab) => {
    for (const ranks of [0, 3]) {
      const ctx = base(bab, { feats: new Set(everyFeat), ranks: { acrobatics: ranks } });
      for (const id of ids) {
        expect(sums(effectsOf(sessionOn({ [id]: 'kept' }), ctx)), `${id} BAB ${bab} ranks ${ranks}`).toEqual(reference([id], bab, ranks));
      }
    }
  });
});

describe('grip rules (R6)', () => {
  const power = sessionOn({ 'power-attack': 'kept' });
  const ctx = (extra: Partial<OptionContext> = {}) => base(8, { feats: new Set(['power-attack']), ...extra });
  it('Power Attack at BAB 8: main hand 6, two-handed 9, off hand 3', () => {
    expect(optionDamage(power, ctx(), 'melee', 'main', false).value).toBe(6);
    expect(optionDamage(power, ctx(), 'melee', 'two-handed', false).value).toBe(9);
    expect(optionDamage(power, ctx(), 'melee', 'off', false).value).toBe(3);
  });
  it('Greater Power Attack doubles it two-handed', () => {
    const greater = ctx({ owned: [modifier({ kind: 'option-modifier', option: 'power-attack', twoHanded: 2 })] });
    expect(optionDamage(power, greater, 'melee', 'two-handed', false).value).toBe(12);
    expect(optionDamage(power, greater, 'melee', 'two-handed', false).parts[0]!.label).toBe('Power Attack ×2');
  });
});

describe('arcane strike, rage and spending (R4, R5)', () => {
  it('Arcane Strike at caster level 5 adds +2 to melee and ranged damage', () => {
    const ctx = base(3, { feats: new Set(['arcane-strike']), casterLevel: 5 });
    const session = sessionOn({ 'arcane-strike': 'kept' });
    expect(optionDamage(session, ctx, 'melee', 'main', false).value).toBe(2);
    expect(optionDamage(session, ctx, 'ranged', 'main', false).value).toBe(2);
  });
  const brutality = (extra: Partial<OptionContext> = {}) => base(8, {
    feats: new Set(['raging-brutality', 'power-attack']), states: new Set(['rage']), uses: new Map([['barbarian-rage', 8]]), ...extra,
  });
  const option = (id: string) => coreCatalog.combatOptions.find((entry) => entry.id === id)!;
  it('Raging Brutality needs rage and Power Attack', () => {
    const ctx = brutality({ states: new Set() });
    expect(optionDisabled({ ...emptySession(), effects: [] } as never, ctx, option('raging-brutality'))).toBe('Needs Raging, Power Attack');
  });
  it('is disabled with 2 rounds left and spends 3 when switched on', async () => {
    const { switchOption } = await import('../src/engine/session');
    const ctx = brutality();
    const power = { ...emptySession(), options: { 'power-attack': 'kept' as const } };
    expect(optionDisabled({ ...power, spentUses: { 'barbarian-rage': 6 } }, ctx, option('raging-brutality'))).toBe('Not enough rounds left');
    const { session } = switchOption(power, ctx, 'raging-brutality', 'kept');
    expect(session.options).toEqual({ 'power-attack': 'kept', 'raging-brutality': 'kept' });
    expect(session.spentUses['barbarian-rage']).toBe(3);
  });
  it('a kept option pays at each Start my turn and turns off when it cannot', async () => {
    const { startTurn } = await import('../src/engine/session');
    const ctx = brutality({ uses: new Map([['barbarian-rage', 6]]) });
    const choices = { ...barbarian(), activeStates: ['rage'], session: { ...emptySession(), encounter: { round: 1, acted: true }, spentUses: { 'barbarian-rage': 2 },
      options: { 'power-attack': 'kept' as const, 'raging-brutality': 'kept' as const } } };
    const first = startTurn(coreCatalog, choices, { features: [{ id: 'barbarian-rage', usesMax: 6 }], options: ctx });
    // 3 for the option and 1 for the rage round: the rage is still on.
    expect(first.choices.session!.spentUses['barbarian-rage']).toBe(6);
    expect(first.choices.activeStates).toContain('rage');
    expect(first.choices.session!.options!['raging-brutality']).toBe('kept');
    const second = startTurn(coreCatalog, first.choices, { features: [{ id: 'barbarian-rage', usesMax: 6 }], options: ctx });
    expect(second.choices.session!.options).toEqual({ 'power-attack': 'kept' });
    expect(second.notes).toContain('Raging Brutality ended');
  });
  it('a kept option does not spend the round that keeps its rage on', async () => {
    const { startTurn } = await import('../src/engine/session');
    const choices = { ...barbarian(), activeStates: ['rage'], session: { ...emptySession(), encounter: { round: 1, acted: true }, spentUses: { 'barbarian-rage': 3 },
      options: { 'power-attack': 'kept' as const, 'raging-brutality': 'kept' as const } } };
    const result = startTurn(coreCatalog, choices, { features: [{ id: 'barbarian-rage', usesMax: 6 }], options: brutality({ uses: new Map([['barbarian-rage', 6]]) }) });
    expect(result.choices.session!.options).toEqual({ 'power-attack': 'kept' });
    expect(result.notes).toContain('Raging Brutality ended');
    expect(result.choices.activeStates).toContain('rage');
  });
  it('Raging Throw adds Constitution to bull rush CMB only while raging', () => {
    const ctx = brutality({ feats: new Set(['raging-throw']) });
    const session = sessionOn({ 'raging-throw': 'kept' });
    expect(effectsOf(session, ctx).map(({ effect }) => effect)).toEqual([
      { kind: 'stat-modifier', stat: 'cmb', value: { ability: 'con', abilityPositive: true }, maneuvers: ['bull-rush'] }]);
    expect(effectsOf(session, { ...ctx, states: new Set() })).toEqual([]);
  });
});

describe('option text', () => {
  const text = (id: string, ctx: OptionContext, grip: 'main' | 'off' | 'two-handed' = 'main', light = false) =>
    optionText(coreCatalog.combatOptions.find((entry) => entry.id === id)!, ctx, grip, light);
  it('Power Attack at BAB 8 with a greatsword', () => {
    expect(text('power-attack', base(8, { feats: new Set(['power-attack']) }), 'two-handed')).toBe('-3 melee, -3 CMB, +9 damage two-handed');
  });
  it('Bloody Assault', () => {
    expect(text('bloody-assault', base(8, { feats: new Set(['bloody-assault']) }))).toBe('-5 melee, -5 CMB · 1d4 bleed on a hit');
  });
  it('fighting defensively lists Crane Style and Crane Riposte', () => {
    const ctx = base(3, {
      feats: new Set(['crane-style', 'crane-riposte']),
      owned: [modifier({ kind: 'stat-modifier', stat: 'attack', value: 2, when: 'fighting-defensively' }, 'Crane Style'),
        modifier({ kind: 'stat-modifier', stat: 'attack', value: 1, when: 'fighting-defensively' }, 'Crane Riposte')],
    });
    expect(text('fighting-defensively', ctx)).toBe('-4 attacks, +2 dodge AC · Crane Style: +2 attacks, Crane Riposte: +1 attacks');
    expect(text('fighting-defensively', { ...ctx, ranks: { acrobatics: 3 }, owned: ctx.owned.slice(0, 1) })).toBe('-4 attacks, +3 dodge AC · Crane Style: +2 attacks');
  });
});

describe('action lines', () => {
  it('Great Cleave replaces Cleave, and Greater Vital Strike the other Vital Strikes', () => {
    const ctx = base(10, { feats: new Set(['cleave', 'great-cleave', 'vital-strike', 'improved-vital-strike', 'greater-vital-strike']) });
    // Options tied to one weapon, such as the double-barreled firearms' Both barrels, are open to everyone.
    expect(lineActions(ctx).map(({ id }) => id).filter((id) => !id.startsWith('both-barrels'))).toEqual(['great-cleave', 'greater-vital-strike']);
  });
  it('Devastating Strike gives +2 per extra set of dice up to 6', () => {
    const owned = [modifier({ kind: 'option-modifier', option: 'greater-vital-strike', dieBonus: { value: 2, max: 6 } }),
      modifier({ kind: 'option-modifier', option: 'greater-vital-strike', confirm: true })];
    expect(dieBonus(base(12, { owned }), 'greater-vital-strike', 4)).toEqual({ value: 6, confirm: true });
    expect(dieBonus(base(12, { owned }), 'vital-strike', 2)).toEqual({ value: 0, confirm: false });
  });
});
