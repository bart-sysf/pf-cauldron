import type { AbilityId, Catalog } from '../catalog/types';
import { customStatNames, emptySession, evaluateCharacter, type CharacterChoices, type CombatOptionId, type CustomModifier, type TableSession } from './character';
import { activeOptions, optionDisabled, optionEffects, type OptionContext } from './combat';
import type { FeatureView, SourcedEffect, StateView } from './features';
import { advanceMutagen } from './alchemist';
import { healAbilityDamage } from './afflictions';
import { activationSheet, activationSuspended, endEncounterActivations, rebaseActivations, restActivations, startTurnActivations } from './activation';
import { subdomainRageId } from './domains';
import { restLasting, tickLasting } from './lasting-spells';

export type HpState = 'dead' | 'dying' | 'disabled' | 'unconscious' | 'staggered';
export const hpStateNames: Record<HpState, string> = {
  dead: 'Dead', dying: 'Dying', disabled: 'Disabled', unconscious: 'Unconscious', staggered: 'Staggered',
};

/** Active conditions, buffs and custom modifiers as effects for the sheet. */
export function sessionEffects(catalog: Catalog, session: TableSession, options?: OptionContext): SourcedEffect[] {
  // A condition from an item applies once, whether a spell, the picker or another item gives it too.
  const fromItems = activationSheet(catalog, session);
  const itemConditions = [...new Map(fromItems.conditions.filter(({ id }) => !session.effects.includes(id)).map((entry) => [entry.id, entry])).values()];
  const { masked } = activationSuspended(session);
  const fromCatalog = [...session.effects.map((id) => ({ id, source: undefined as string | undefined })), ...itemConditions].filter(({ id }) => !masked.has(id)).flatMap(({ id, source }) => {
    const condition = catalog.conditions.find((entry) => entry.id === id);
    return condition ? condition.effects.map((effect): SourcedEffect => ({ effect, source: source ?? condition.name, session: true })) : [];
  });
  fromCatalog.push(...fromItems.sheet.map(({ effect, source }): SourcedEffect => ({ effect, source, session: true })));
  const custom = session.custom.map(({ label, target, value, bonusType }): SourcedEffect => ({
    source: label, session: true,
    effect: target.kind === 'skill' ? { kind: 'skill-modifier', skill: target.skill, value, bonusType }
      : target.kind === 'save' ? { kind: 'stat-modifier', stat: target.save, value, bonusType }
        : target.kind === 'stat' ? { kind: 'stat-modifier', stat: target.stat, value, bonusType }
          : { kind: 'ability-bonus', ability: target.ability, value, bonusType },
  }));
  return [...fromCatalog, ...custom, ...(options ? optionEffects(session, options) : [])];
}

export const hasSessionEffects = (session: TableSession | undefined) =>
  Boolean(session && (session.alchemist?.active || session.itemActivations?.some(({ kind, condition, sheet }) => kind === 'active' && (condition || sheet?.length)) || session.grit?.noNameRounds || session.effects.length || session.custom.length || Object.keys(session.options ?? {}).length || session.mounted?.move));

/** Current HP is `max - damage`. Con is the current Constitution score. */
export function hpState(max: number, session: TableSession, con: number): HpState | undefined {
  const current = max - session.damage;
  if (current <= -con) return 'dead';
  if (current < 0) return 'dying';
  if (current === 0) return 'disabled';
  if (session.nonlethal > current) return 'unconscious';
  if (session.nonlethal === current) return 'staggered';
  return undefined;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function applyDamage(session: TableSession, amount: number): TableSession {
  const absorbed = Math.min(session.temp, amount);
  return { ...session, temp: session.temp - absorbed, damage: session.damage + amount - absorbed };
}
export function applyNonlethal(session: TableSession, amount: number, max: number): TableSession {
  return { ...session, nonlethal: Math.min(Math.max(0, max), session.nonlethal + amount) };
}
export function applyHeal(session: TableSession, amount: number): TableSession {
  const healed = { ...session, damage: Math.max(0, session.damage - amount), nonlethal: Math.max(0, session.nonlethal - amount) };
  return amount > 0 && session.effects.includes('bleed') ? dropEffect(healed, 'bleed') : healed;
}
export function applyTemp(session: TableSession, amount: number): TableSession {
  return { ...session, temp: Math.max(session.temp, amount) };
}

type CompanionHp = NonNullable<TableSession['companion']>;
export const companionStateNames = { disabled: 'Disabled', dying: 'Dying', dead: 'Dead' } as const;

/** Damage to the companion. Its hit points are `max - damage`, like the character's. */
export function applyCompanionDamage(companion: CompanionHp | undefined, amount: number): CompanionHp {
  return { nonlethal: companion?.nonlethal ?? 0, damage: (companion?.damage ?? 0) + amount };
}
export function applyCompanionNonlethal(companion: CompanionHp | undefined, amount: number, max: number): CompanionHp {
  return { damage: companion?.damage ?? 0, nonlethal: Math.min(Math.max(0, max), (companion?.nonlethal ?? 0) + amount) };
}
/** Healing lowers nonlethal damage by the same amount, as for the character. */
export function applyCompanionHeal(companion: CompanionHp | undefined, amount: number): CompanionHp {
  return { damage: Math.max(0, (companion?.damage ?? 0) - amount), nonlethal: Math.max(0, (companion?.nonlethal ?? 0) - amount) };
}
/** Disabled at 0 hit points, dying below, dead at or below minus the Constitution score. */
export function companionHpState(max: number, companion: CompanionHp | undefined, con: number): keyof typeof companionStateNames | undefined {
  const current = max - (companion?.damage ?? 0);
  if (current > 0) return undefined;
  return current <= -con ? 'dead' : current < 0 ? 'dying' : 'disabled';
}

/** Removes an effect with its duration and per-turn amount. */
function dropEffect(session: TableSession, id: string): TableSession {
  const { [id]: _rounds, ...rounds } = session.rounds ?? {};
  const { [id]: _amount, ...amounts } = session.amounts ?? {};
  return { ...session, effects: session.effects.filter((entry) => entry !== id), rounds, amounts };
}

/** Switches a condition or buff on or off; a condition removes the ones it replaces. */
export function toggleEffect(catalog: Catalog, session: TableSession, id: string): TableSession {
  if (session.effects.includes(id)) return dropEffect(session, id);
  const condition = catalog.conditions.find((entry) => entry.id === id);
  let next = session;
  for (const replaced of condition?.replaces ?? []) if (next.effects.includes(replaced)) next = dropEffect(next, replaced);
  next = { ...next, effects: [...next.effects, id] };
  return condition?.perTurn ? { ...next, amounts: { ...next.amounts, [id]: next.amounts?.[id] ?? 1 } } : next;
}

export function addCustom(session: TableSession, modifier: CustomModifier): TableSession {
  return { ...session, custom: [...session.custom, modifier] };
}
export function removeCustom(session: TableSession, id: string): TableSession {
  const { [`custom:${id}`]: _rounds, ...rounds } = session.rounds ?? {};
  return { ...session, custom: session.custom.filter((entry) => entry.id !== id), rounds };
}

/** Sets how many rounds an effect lasts; no number, or less than 1, means until removed. */
export function setRounds(session: TableSession, key: string, rounds: number | null): TableSession {
  const { [key]: _old, ...others } = session.rounds ?? {};
  return { ...session, rounds: rounds !== null && Number.isSafeInteger(rounds) && rounds >= 1 ? { ...others, [key]: rounds } : others };
}
/** Sets the damage a condition such as bleed deals each turn (a whole number, at least 1). */
export function setAmount(session: TableSession, id: string, amount: number): TableSession {
  return Number.isSafeInteger(amount) && amount >= 1 ? { ...session, amounts: { ...session.amounts, [id]: amount } } : session;
}

export const damageAmountPattern = /^(\d{1,3}|\d{1,2}d\d{1,3}([+-]\d{1,3})?)$/;
export const isDiceAmount = (amount: string) => amount.includes('d');
const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Adds damage taken at the start of each turn. A bad label or amount leaves the session as it is. */
export function addOngoing(session: TableSession, label: string, amount: string, rounds?: number, id = newId()): TableSession {
  const text = label.trim();
  if (text.length < 1 || text.length > 40 || !damageAmountPattern.test(amount)) return session;
  const next = { ...session, ongoing: [...session.ongoing ?? [], { id, label: text, amount }] };
  return rounds ? setRounds(next, `ongoing:${id}`, rounds) : next;
}
export function removeOngoing(session: TableSession, id: string): TableSession {
  return { ...setRounds(session, `ongoing:${id}`, null), ongoing: (session.ongoing ?? []).filter((entry) => entry.id !== id) };
}
export function removeReminder(session: TableSession, id: string): TableSession {
  return { ...session, reminders: (session.reminders ?? []).filter((entry) => entry.id !== id) };
}

const legacyStunningFist = 'monk-stunning-fist';
/** Barbarian Rage draws on the same rounds as any previously spent domain Rage. */
export function spentUseCount(session: TableSession, featureId: string) {
  const inherited = featureId === 'barbarian-rage' ? session.spentUses[subdomainRageId] ?? 0
    : featureId === 'stunning-fist' ? session.spentUses[legacyStunningFist] ?? 0 : 0;
  return (session.spentUses[featureId] ?? 0) + inherited;
}

export function spendUse(session: TableSession, featureId: string, delta: number, max: number): TableSession {
  const previous = spentUseCount(session, featureId);
  // Losing the domain allowance can leave more spent than the current Rage budget.
  const ceiling = featureId === 'barbarian-rage' ? Math.max(previous, max) : Math.max(0, max);
  const spent = clamp(previous + delta, 0, ceiling);
  const spentUses = { ...session.spentUses };
  if (featureId === 'barbarian-rage' && spentUses[subdomainRageId]) {
    spentUses[subdomainRageId] = Math.min(spent, spentUses[subdomainRageId]);
    spentUses[featureId] = spent - spentUses[subdomainRageId];
  } else spentUses[featureId] = spent;
  // A Stunning Fist attempt a monk spent before the feat owned the counter joins the new key.
  if (featureId === 'stunning-fist') delete spentUses[legacyStunningFist];
  return { ...session, spentUses };
}
/** Spends one razor-sharp edge (`razor-sharp:<entry key>`), up to `max`; rest restores them. */
export function spendRazorEdge(session: TableSession, key: string, max: number): TableSession {
  const spent = Math.min(Math.max(0, max), (session.spentUses[key] ?? 0) + 1);
  return { ...session, spentUses: { ...session.spentUses, [key]: spent } };
}
/** Changes the used count of one spell level for a class, kept between 0 and `max`. */
export function useSlot(session: TableSession, classId: string, level: number, delta: number, max: number): TableSession {
  const used = [...session.slotsUsed[classId] ?? []];
  while (used.length <= level) used.push(0);
  used[level] = clamp(used[level]! + delta, 0, Math.max(0, max));
  return { ...session, slotsUsed: { ...session.slotsUsed, [classId]: used } };
}

export const restPresets = (level: number) => [
  { id: 'night', mult: 1, label: "Night's rest", detail: '8 hours' },
  { id: 'day', mult: 2, label: 'Full day of bed rest', detail: '24 hours' },
  { id: 'care-night', mult: 2, label: 'Night with long-term care', detail: '8 hours with a Heal check' },
  { id: 'care-day', mult: 4, label: 'Full day with long-term care', detail: '24 hours with a Heal check' },
].map((preset) => ({ ...preset, hp: level * preset.mult }));

/** HP the full-HP house rule heals: all lethal damage. */
export const fullRestHealing = (session: TableSession) => session.damage;

/** Drops an effect's own rounds, amount and, for per-turn state, everything combat keeps in the session. */
const clearCombat = (session: TableSession): TableSession => {
  const { encounter: _encounter, ...rest } = session;
  const options = Object.fromEntries(Object.entries(session.options ?? {}).filter(([, state]) => state === 'kept'));
  return { ...rest, ongoing: [], reminders: [], stateRounds: {}, options };
};

const encounterStates = (catalog: Catalog) => catalog.features.flatMap(({ state }) => state?.encounter ? [state] : []);
const stateKey = (id: string) => `state:${id}`;
const stateIds = (state: { id: string; choices?: { id: string }[] }) => [state.id, ...state.choices?.map(({ id }) => id) ?? []];
/** Active states that last a number of rounds, such as Fury of the Abyss. */
const roundStates = (catalog: Catalog) => catalog.features.flatMap(({ state }) => state?.duration && 'rounds' in state.duration ? [state] : []);

/** A rest ends every state that has a duration. */
function clearTimedStates(catalog: Catalog, active: CharacterChoices['activeStates']) {
  if (!active?.length) return active;
  const ending = new Set(catalog.features.flatMap(({ state }) => state?.duration ? stateIds(state) : []));
  return active.filter((id) => !ending.has(id));
}

function clearEncounterStates(catalog: Catalog, active: CharacterChoices['activeStates']) {
  if (!active?.length) return active;
  const ending = new Set(encounterStates(catalog).flatMap(({ id, choices }) => [id, ...choices?.map(({ id }) => id) ?? []]));
  return active.filter((id) => !ending.has(id));
}

/** Settles a rest: heals, clears temporary effects, restores uses, and ends buffs and fatigue. */
export function rest(catalog: Catalog, choices: CharacterChoices, healed: number, companionHealed = 0, restHours = 8, gritAccess?: boolean,
  abilityHeal = 1): CharacterChoices {
  const session = choices.session ?? emptySession();
  const { companion, mounted: _mounted, magus: _magus, shaman: _shaman, ...combatless } = clearCombat(session);
  const companionDamage = Math.max(0, (companion?.damage ?? 0) - Math.max(0, companionHealed));
  const buffs = new Set(catalog.conditions.filter(({ category }) => category === 'buff').map(({ id }) => id));
  const kept = session.effects.filter((id) => !buffs.has(id) && id !== 'bomber-s-eye' && id !== 'fatigued' && id !== 'exhausted' && id !== 'flat-footed');
  const effects = session.effects.includes('exhausted') ? [...kept, 'fatigued'] : kept;
  const rounds = Object.fromEntries(Object.entries(session.rounds ?? {}).filter(([key]) =>
    key.startsWith('custom:') ? true : effects.includes(key)));
  const next: CharacterChoices = {
    ...choices,
    activeStates: clearTimedStates(catalog, clearEncounterStates(catalog, choices.activeStates)),
    session: {
      ...advanceMutagen(combatless, restHours * 600), damage: Math.max(0, session.damage - Math.max(0, healed)), nonlethal: 0, temp: 0,
      ...(companionDamage > 0 ? { companion: { damage: companionDamage, nonlethal: 0 } } : {}),
      effects, rounds, amounts: Object.fromEntries(Object.entries(session.amounts ?? {}).filter(([id]) => effects.includes(id))),
      spentUses: {}, slotsUsed: {},
      ...(session.witchHexes ? { witchHexes: { minute: session.witchHexes.minute, cooldowns: session.witchHexes.cooldowns } } : {}),
    },
  };
  if (session.grit && (gritAccess ?? Boolean(evaluateCharacter(catalog, choices).progression.grit))) delete next.session!.grit;
  if (choices.spells) {
    next.spells = {
      ...choices.spells,
      classes: Object.fromEntries(Object.entries(choices.spells.classes).map(([id, entry]) => [id, {
        ...entry, prepared: entry.prepared.filter(({ knowledgePool }) => !knowledgePool)
          .map(({ cast: _cast, components: _components, infusion: _infusion, ...spell }) => spell),
      }])),
    };
  }
  const renewed = restActivations(catalog, { ...next, inventory: choices.inventory }, restHours);
  const { itemActivations: _records, rechargedToday: _recharged, activationEvents: _events, ...remaining } = next.session!;
  next.session = restLasting(catalog, healAbilityDamage({ ...remaining, ...(renewed.session!.itemActivations ? { itemActivations: renewed.session!.itemActivations } : {}) }, abilityHeal), restHours);
  if (renewed.inventory) next.inventory = renewed.inventory;
  if (choices.inventory) {
    const perDay = new Set(catalog.items.filter((item) => item.uses?.per === 'day').map(({ id }) => id));
    next.inventory = {
      ...next.inventory!,
      entries: next.inventory!.entries.map((entry) =>
        perDay.has(entry.itemId) && entry.usesTotal !== undefined ? { ...entry, usesLeft: entry.usesTotal } : entry),
    };
  }
  return next;
}

/** Names of the active conditions, buffs and custom modifiers, for example `Fatigued, Heroism, +2 Diplomacy`. */
export function activeEffectNames(catalog: Catalog, session: TableSession): string[] {
  const names = session.effects.flatMap((id) => catalog.conditions.find((entry) => entry.id === id)?.name ?? []);
  const custom = session.custom.map((modifier) => modifierLabel(modifier, catalog.skills.find((skill) => skill.id === (modifier.target.kind === 'skill' ? modifier.target.skill : ''))?.name));
  return [...names, ...custom];
}

export function modifierLabel(modifier: CustomModifier, skillName?: string): string {
  const sign = modifier.value > 0 ? `+${modifier.value}` : `-${-modifier.value}`;
  const target = modifier.target.kind === 'skill' ? (modifier.target.skill === 'all' ? 'All skills' : skillName ?? modifier.target.skill)
    : modifier.target.kind === 'save' ? ({ fort: 'Fortitude (CON)', ref: 'Reflex (DEX)', will: 'Will (WIS)', saves: 'All saves' })[modifier.target.save]
      : modifier.target.kind === 'stat' ? customStatNames[modifier.target.stat]
        : modifier.target.ability.toUpperCase();
  return `${sign} ${target}`;
}
export type { AbilityId };

/** Sets a combat option's state and switches off the options it excludes. A disabled option stays as it is. */
export function setOption(session: TableSession, ctx: OptionContext, id: CombatOptionId, state: 'turn' | 'kept' | undefined): TableSession {
  const option = ctx.catalog.combatOptions.find((entry) => entry.id === id);
  const options = { ...session.options };
  if (state && (!option || optionDisabled(session, ctx, option))) return session;
  if (state) {
    options[id] = state;
    for (const other of option?.excludes ?? []) delete options[other];
  } else delete options[id];
  return { ...session, options };
}

/** Switches an option and, when it goes from off to on, spends what it costs. */
export function switchOption(session: TableSession, ctx: OptionContext, id: CombatOptionId, next: 'turn' | 'kept' | undefined): { session: TableSession; note: string } {
  const changed = setOption(session, ctx, id, next);
  const spends = ctx.catalog.combatOptions.find((entry) => entry.id === id)?.spends;
  if (!next || session.options?.[id] || !changed.options?.[id] || !spends) return { session: changed, note: '' };
  return {
    session: spendUse(changed, spends.feature, spends.amount, ctx.uses.get(spends.feature) ?? 0),
    note: `${spends.amount} ${spends.amount === 1 ? 'round' : 'rounds'} spent`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Encounters, turns and round-spending states
// ---------------------------------------------------------------------------------------------------------------------

/** Round 1, flat-footed until the first turn. */
export function startEncounter(session: TableSession, gritActive = true): TableSession {
  const grit = session.grit && { ...session.grit };
  if (grit && gritActive) delete grit.signatureUsed;
  return {
    ...rebaseActivations(session), encounter: { round: 1, acted: false },
    ...(grit ? { grit } : {}),
    effects: session.effects.includes('flat-footed') ? session.effects : [...session.effects, 'flat-footed'],
  };
}

const tracked = (choices: CharacterChoices) => choices.trackTurns !== false;
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const nameOf = (catalog: Catalog, id: string) => catalog.conditions.find((entry) => entry.id === id)?.name ?? id;

export interface StateContext {
  features: readonly Pick<FeatureView, 'id' | 'usesMax'>[];
  /** Without it, kept options with a cost stay on and nothing is spent. */
  options?: OptionContext;
  grit?: { active: boolean; noName: boolean };
}
const roundSpenders = (catalog: Catalog) => catalog.features.filter((feature) => feature.state && feature.uses?.per === 'rounds');
const maxUses = (ctx: StateContext, featureId: string) => ctx.features.find(({ id }) => id === featureId)?.usesMax ?? 0;

function stateCondition(catalog: Catalog, session: TableSession, featureId: string) {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const blocker = feature?.state?.blockedBy?.find((id) => session.effects.includes(id));
  if (feature && blocker) return `Can't ${lower(feature.name)} while ${lower(nameOf(catalog, blocker))}`;
}

/** Why a round-spending state can't start now. */
export function stateBlocked(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext): string | undefined {
  const session = choices.session ?? emptySession();
  return stateCondition(catalog, session, featureId)
    ?? (tracked(choices) && spentUseCount(session, featureId) >= maxUses(ctx, featureId) ? 'No rounds left' : undefined);
}

/** Starts a round-spending state: one round spent, and one round raged. */
export function startState(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext): { choices: CharacterChoices; note: string } {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const state = feature?.state;
  if (!feature || !state || stateBlocked(catalog, choices, featureId, ctx)) return { choices, note: '' };
  const session = choices.session ?? emptySession();
  const active = [...(choices.activeStates ?? []).filter((id) => id !== state.id), state.id];
  if (!tracked(choices)) return { choices: { ...choices, activeStates: active }, note: `${state.name} · spend rounds with - as you go` };
  const max = maxUses(ctx, featureId);
  const spent = spentUseCount(session, featureId) + 1;
  return {
    choices: {
      ...choices, activeStates: active,
      session: { ...spendUse(session, featureId, 1, max), stateRounds: { ...session.stateRounds, [state.id]: 1 } },
    },
    note: `${state.name} · ${max - spent} of ${max} rounds left`,
  };
}

export const stanceViews = (states: readonly StateView[]) => states.filter(({ stanceLimit }) => stanceLimit !== undefined);

/** Toggles a state or choice. The active ids preserve the order in which choices were turned on. */
export function toggleStateIds(states: readonly StateView[], active: readonly string[], id: string): { active: string[]; note: string } {
  const view = states.find((state) => state.id === id);
  if (!view) return { active: [...active], note: '' };
  if (view.stanceLimit !== undefined) {
    const stances = new Map(stanceViews(states).map(({ id, name }) => [id, name]));
    const effective = [...new Set(active.filter((key) => stances.has(key)))].slice(-view.stanceLimit);
    const current = active.filter((key) => !stances.has(key) || effective.includes(key));
    if (effective.includes(id)) return { active: current.filter((key) => key !== id), note: `${view.name} ended` };
    const oldest = effective.length === view.stanceLimit ? effective[0] : undefined;
    return {
      active: [...current.filter((key) => key !== oldest), id],
      note: oldest ? `${view.name} replaces ${stances.get(oldest)}` : view.name,
    };
  }
  if (!view.parent) {
    if (!active.includes(id)) {
      return { active: [...active.filter((key) => !states.some((state) => state.parent === id && state.id === key)), id], note: view.name };
    }
    const removed = new Set([id, ...states.filter(({ parent }) => parent === id).map(({ id }) => id)]);
    return { active: active.filter((key) => !removed.has(key)), note: `${view.name} ended` };
  }

  const parent = states.find(({ id }) => id === view.parent);
  if (!parent || parent.choose === 0) return { active: [...active], note: '' };
  const siblings = new Map(states.filter((state) => state.parent === parent.id).map(({ id, name }) => [id, name]));
  const choose = parent.choose ?? 1;
  const on = active.includes(parent.id);
  const effective = on ? [...new Set(active.filter((key) => siblings.has(key)))].slice(0, choose) : [];
  const current = active.filter((key) => !siblings.has(key) || effective.includes(key));
  if (effective.includes(id)) return { active: current.filter((key) => key !== id), note: `${view.name} off` };
  if (!on) current.push(parent.id);
  const oldest = effective.length === choose ? effective[0] : undefined;
  return {
    active: [...current.filter((key) => key !== oldest), id],
    note: oldest ? `${view.name} replaces ${siblings.get(oldest)}` : `${view.name} on`,
  };
}

export function dayStateBlocked(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext): string | undefined {
  const session = choices.session ?? emptySession();
  return stateCondition(catalog, session, featureId)
    ?? (spentUseCount(session, featureId) >= maxUses(ctx, featureId) ? 'No uses left today' : undefined);
}

export function startDayState(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext,
  states: readonly StateView[], choiceId?: string): { choices: CharacterChoices; note: string } {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const state = feature?.state;
  const active = choices.activeStates ?? [];
  const parent = states.find(({ id }) => id === state?.id);
  const choice = choiceId && states.find(({ id, parent }) => id === choiceId && parent === state?.id);
  if (!state || feature.uses?.per !== 'day' || !parent || active.includes(state.id)
    || (choiceId && (!choice || parent.choose === 0)) || dayStateBlocked(catalog, choices, featureId, ctx)) {
    return { choices, note: '' };
  }
  const session = choices.session ?? emptySession();
  const spent = spentUseCount(session, featureId) + 1;
  const max = maxUses(ctx, featureId);
  const started = spendUse(session, featureId, 1, max);
  return {
    choices: {
      ...choices, activeStates: toggleStateIds(states, active, choiceId ?? state.id).active,
      session: tracked(choices) && parent.rounds ? setRounds(started, stateKey(state.id), parent.rounds) : started,
    },
    note: [state.name, ...(choice ? [choice.name] : []), `${max - spent} of ${max} uses left today`].join(' · '),
  };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const reserveLeft = (session: TableSession, ctx: StateContext, featureId: string) => maxUses(ctx, featureId) - spentUseCount(session, featureId);

/** Why a state without uses can't start: it spends a use of another feature that has none left. */
export function freeStateBlocked(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext): string | undefined {
  const session = choices.session ?? emptySession();
  const spends = catalog.features.find(({ id }) => id === featureId)?.state?.spends;
  const spender = spends?.features.find((id) => ctx.features.some((entry) => entry.id === id && maxUses(ctx, id) > spentUseCount(session, id)));
  return stateCondition(catalog, session, featureId) ?? (spends && !spender ? 'No channel energy left' : undefined);
}

/** Switches on a state of a feature without uses, such as a triggered buff, and starts its duration. */
export function startFreeState(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext,
  states: readonly StateView[]): { choices: CharacterChoices; note: string } {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const state = feature?.state;
  const view = states.find(({ id }) => id === state?.id);
  if (!state || !view || feature.uses || view.active || freeStateBlocked(catalog, choices, featureId, ctx)) return { choices, note: '' };
  let session = choices.session ?? emptySession();
  if (state.spends) {
    const spender = state.spends.features.find((id) => ctx.features.some((entry) => entry.id === id && maxUses(ctx, id) > spentUseCount(session, id)))!;
    session = spendUse(session, spender, 1, maxUses(ctx, spender));
  }
  const rounds = tracked(choices) ? view.rounds : undefined;
  if (rounds) session = setRounds(session, stateKey(state.id), rounds);
  return {
    choices: { ...choices, activeStates: toggleStateIds(states, choices.activeStates ?? [], state.id).active, session },
    note: [state.name, ...(rounds ? [plural(rounds, 'round')] : [])].join(' · '),
  };
}

/** Why a minute or hour reserve state, or its extension, can't start: too little is left today. */
export function reserveStateBlocked(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext, view: StateView): string | undefined {
  const session = choices.session ?? emptySession();
  return stateCondition(catalog, session, featureId)
    ?? (reserveLeft(session, ctx, featureId) < (view.spend ?? 1) ? 'Not enough left today' : undefined);
}

/** Switches on a state of a feature whose uses are minutes: it spends the duration from the reserve. */
export function startReserveState(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext,
  states: readonly StateView[]): { choices: CharacterChoices; note: string } {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const state = feature?.state;
  const view = states.find(({ id }) => id === state?.id);
  if (!state || !view || feature.uses?.per !== 'minutes' || view.active || reserveStateBlocked(catalog, choices, featureId, ctx, view)) return { choices, note: '' };
  const session = choices.session ?? emptySession();
  const max = maxUses(ctx, featureId);
  const spent = spendUse(session, featureId, view.spend ?? 1, max);
  const rounds = tracked(choices) ? view.rounds : undefined;
  return {
    choices: {
      ...choices, activeStates: toggleStateIds(states, choices.activeStates ?? [], state.id).active,
      session: rounds ? setRounds(spent, stateKey(state.id), rounds) : spent,
    },
    note: `${state.name} · ${reserveLeft(spent, ctx, featureId)} of ${max} minutes left today`,
  };
}

/** Spends the same again from the reserve and, for minutes, adds the rounds. */
export function extendReserveState(catalog: Catalog, choices: CharacterChoices, featureId: string, ctx: StateContext,
  states: readonly StateView[]): { choices: CharacterChoices; note: string } {
  const feature = catalog.features.find(({ id }) => id === featureId);
  const state = feature?.state;
  const view = states.find(({ id }) => id === state?.id);
  if (!state || !view?.active || feature.uses?.per !== 'minutes' || reserveStateBlocked(catalog, choices, featureId, ctx, view)) return { choices, note: '' };
  const session = choices.session ?? emptySession();
  const spent = spendUse(session, featureId, view.spend ?? 1, maxUses(ctx, featureId));
  const key = stateKey(state.id);
  const extended = tracked(choices) && view.rounds
    ? setRounds(spent, key, (session.rounds?.[key] ?? 0) + view.rounds) : spent;
  return { choices: { ...choices, session: extended }, note: `${state.name} · another ${view.hours ? 'hour' : 'minute'}` };
}

/** Ends a state and adds any condition that follows it. */
export function endState(catalog: Catalog, choices: CharacterChoices, stateId: string): { choices: CharacterChoices; note: string } {
  const feature = roundSpenders(catalog).find(({ state }) => state?.id === stateId)
    ?? catalog.features.find(({ state }) => state?.id === stateId);
  const state = feature?.state;
  const session = choices.session ?? emptySession();
  const { [stateId]: raged = 0, ...stateRounds } = session.stateRounds ?? {};
  const { [stateKey(stateId)]: _left, ...otherRounds } = session.rounds ?? {};
  const removed = new Set([stateId, ...state?.choices?.map(({ id }) => id) ?? []]);
  const base: CharacterChoices = { ...choices, activeStates: (choices.activeStates ?? []).filter((id) => !removed.has(id)), session: { ...session, stateRounds, rounds: otherRounds } };
  if (!state?.after || session.effects.includes('exhausted') && state.after.effect === 'fatigued') {
    return { choices: base, note: `${feature?.name ?? stateId} ended` };
  }
  const after = state.after.effect;
  const rounds = tracked(choices) && raged > 0 ? state.after.roundsPerRound * raged : null;
  const added = setRounds(toggleOn(catalog, base.session!, after), after, rounds);
  const label = nameOf(catalog, after);
  return {
    choices: { ...base, session: added },
    note: `${feature!.name} ended · ${label} ${rounds ? `for ${rounds} rounds` : 'until you remove it'}`,
  };
}
const toggleOn = (catalog: Catalog, session: TableSession, id: string) =>
  session.effects.includes(id) ? session : toggleEffect(catalog, session, id);

export interface TurnResult { choices: CharacterChoices; notes: string[]; flash: string }

/** Everything Start my turn does, in order. Does nothing outside an encounter or with turns off. */
export function startTurn(catalog: Catalog, choices: CharacterChoices, ctx: StateContext): TurnResult {
  const before = choices.session ?? emptySession();
  if (!tracked(choices) || !before.encounter) return { choices, notes: [], flash: '' };
  const notes: string[] = [];
  const ended: string[] = [];
  let next: CharacterChoices = choices;
  let session: TableSession = advanceMutagen(before, 1);

  // 1. The first turn ends the surprise; later turns count rounds.
  if (!before.encounter.acted) {
    session = { ...session, encounter: { ...before.encounter, acted: true } };
    if (session.effects.includes('flat-footed')) {
      session = dropEffect(session, 'flat-footed');
      notes.push('No longer flat-footed');
    }
  } else session = { ...session, encounter: { ...before.encounter, round: before.encounter.round + 1 } };

  // 2. Damage over time, then reminders for dice.
  for (const id of session.effects) {
    const condition = catalog.conditions.find((entry) => entry.id === id);
    const amount = session.amounts?.[id];
    if (condition?.perTurn === 'damage' && amount) {
      session = applyDamage(session, amount);
      notes.push(`${condition.name}: took ${amount}`);
    }
  }
  const reminders = [...session.reminders ?? []];
  for (const entry of session.ongoing ?? []) {
    if (isDiceAmount(entry.amount)) {
      const at = reminders.findIndex(({ id }) => id === entry.id);
      const reminder = { id: entry.id, label: entry.label, amount: entry.amount };
      if (at >= 0) reminders[at] = reminder; else reminders.push(reminder);
    } else {
      session = applyDamage(session, Number(entry.amount));
      notes.push(`${entry.label}: took ${entry.amount}`);
    }
  }
  session = { ...session, reminders };

  // The mount's move belongs to one turn.
  if (session.mounted?.move) {
    const { move: _move, ...mounted } = session.mounted;
    session = { ...session, mounted };
  }

  // 3. This-turn options end.
  const optionName = (id: string) => catalog.combatOptions.find((option) => option.id === id)?.name ?? id;
  for (const [id, state] of Object.entries(session.options ?? {})) {
    if (state === 'turn' && catalog.combatOptions.some((option) => option.id === id)) ended.push(optionName(id));
  }
  session = { ...session, options: Object.fromEntries(Object.entries(session.options ?? {}).filter(([, state]) => state === 'kept')) };
  // A kept option with a cost pays again, or ends when it can't.
  if (ctx.options) {
    for (const { id, spends } of activeOptions(session, ctx.options)) {
      if (!spends) continue;
      const max = ctx.options.uses.get(spends.feature) ?? 0;
      // The round the rage itself costs this turn is kept back, so the option can't use up the pool that keeps its state on.
      const reserve = roundSpenders(catalog).some(({ id: feature, state }) => feature === spends.feature && choices.activeStates?.includes(state!.id)) ? 1 : 0;
      if (max - spentUseCount(session, spends.feature) >= spends.amount + reserve) {
        session = spendUse(session, spends.feature, spends.amount, max);
        notes.push(`${optionName(id)}: ${spends.amount} ${spends.amount === 1 ? 'round' : 'rounds'} spent`);
      } else {
        const { [id]: _ended, ...rest } = session.options ?? {};
        session = { ...session, options: rest };
        notes.push(`${optionName(id)} ended`);
      }
    }
  }

  // 4. Durations count down.
  if (before.grit) {
    const gritState = ctx.grit ?? (() => {
      const progression = evaluateCharacter(catalog, choices).progression;
      return { active: Boolean(progression.grit), noName: progression.ownedFeatIds.has('no-name') };
    })();
    if (gritState.active) {
      const grit = { ...before.grit };
      if (before.encounter.acted) delete grit.signatureUsed;
      if (gritState.noName && grit.noNameRounds !== undefined) {
        grit.noNameRounds--;
        if (grit.noNameRounds === 0) { delete grit.noNameRounds; ended.push('No Name'); }
      }
      session = { ...session, grit };
    }
  }
  if (session.magus?.enhancement) {
    const { enhancement, ...magus } = session.magus;
    if (enhancement.rounds === 1) ended.push('Arcane Pool weapon enhancement');
    session = { ...session, magus: enhancement.rounds > 1
      ? { ...magus, enhancement: { ...enhancement, rounds: enhancement.rounds - 1 } } : magus };
  }
  const { paused } = activationSuspended(session);
  const lapsed: string[] = [];
  for (const [key, left] of Object.entries(session.rounds ?? {})) {
    if (paused.has(key)) continue;
    if (key.startsWith('state:') && !choices.activeStates?.includes(key.slice(6))) { session = setRounds(session, key, null); continue; }
    if (left > 1) { session = setRounds(session, key, left - 1); continue; }
    if (key.startsWith('state:')) {
      // The state ends after the countdown, once the turn's other changes are in place.
      session = setRounds(session, key, null);
      lapsed.push(key.slice(6));
    } else if (key.startsWith('custom:')) {
      const custom = session.custom.find(({ id }) => id === key.slice(7));
      if (custom) { session = removeCustom(session, custom.id); ended.push(custom.label); }
    } else if (key.startsWith('ongoing:')) {
      const entry = session.ongoing?.find(({ id }) => id === key.slice(8));
      if (entry) { session = removeOngoing(session, entry.id); ended.push(entry.label); }
    } else {
      session = dropEffect(session, key);
      ended.push(nameOf(catalog, key));
    }
  }

  const lasting = tickLasting(catalog, session);
  session = lasting.session;
  ended.push(...lasting.ended);

  // 5. Round-spending states pay one round each, or end.
  next = { ...choices, session };
  for (const id of lapsed) {
    const owner = catalog.features.find(({ state }) => state?.id === id);
    if (!owner || !next.activeStates?.includes(id)) continue;
    next = endState(catalog, next, id).choices;
    ended.push(owner.state!.name);
  }
  for (const feature of roundSpenders(catalog)) {
    const state = feature.state!;
    if (!next.activeStates?.includes(state.id)) continue;
    const spent = spentUseCount(next.session!, feature.id);
    const max = maxUses(ctx, feature.id);
    if (spent < max) {
      const current = next.session!;
      next = {
        ...next, session: {
          ...spendUse(current, feature.id, 1, max),
          stateRounds: { ...current.stateRounds, [state.id]: (current.stateRounds?.[state.id] ?? 0) + 1 },
        },
      };
      notes.push(`${feature.name} ${max - spent - 1} left`);
    } else {
      const result = endState(catalog, next, state.id);
      notes.push(result.note);
      next = result.choices;
    }
  }
  const activations = startTurnActivations(catalog, next, before.encounter.acted);
  next = activations.choices;
  notes.push(...activations.notes);
  const line = [...notes, ...(ended.length ? [`${ended.join(', ')} ended`] : [])];
  return { choices: next, notes: line, flash: [`Round ${next.session!.encounter!.round}`, ...line].join(' · ') };
}

/** Ends the encounter: this-turn options, Flat-footed and reminders go. Rounds on effects stay, paused. */
export function endEncounter(catalog: Catalog, choices: CharacterChoices, { endState: stateId }: { endState?: string }): { choices: CharacterChoices; note: string } {
  const session = choices.session ?? emptySession();
  const rounds = session.encounter?.round ?? 0;
  let next: CharacterChoices = endEncounterActivations({ ...choices, session: { ...clearCombat(dropEffect(session, 'flat-footed')), ongoing: session.ongoing, stateRounds: session.stateRounds } });
  const notes = [`Encounter ended after ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`];
  const ending = [...encounterStates(catalog), ...roundStates(catalog)].map(({ id }) => id).filter((id) => next.activeStates?.includes(id));
  if (stateId && !ending.includes(stateId)) ending.push(stateId);
  for (const id of ending) {
    const result = endState(catalog, next, id);
    next = result.choices;
    notes.push(result.note);
  }
  return { choices: next, note: notes.join(' · ') };
}

/** Turns turn-tracking off or on. Off ends any encounter and clears durations; on starts clean. */
export function setTrackTurns(catalog: Catalog, choices: CharacterChoices, on: boolean): CharacterChoices {
  const session = choices.session ?? emptySession();
  const cleared = dropEffect(session, 'flat-footed');
  const { encounter: _encounter, ...rest } = cleared;
  const options = Object.fromEntries(Object.entries(session.options ?? {}).map(([id]) => [id, 'kept' as const]));
  const ending = new Set(roundStates(catalog).flatMap(stateIds));
  const activeStates = session.encounter ? clearEncounterStates(catalog, choices.activeStates) : choices.activeStates;
  return endEncounterActivations({
    ...choices, trackTurns: on,
    activeStates: on ? activeStates : activeStates?.filter((id) => !ending.has(id)),
    session: { ...rest, rounds: {}, ongoing: [], reminders: [], stateRounds: {}, options },
  });
}
