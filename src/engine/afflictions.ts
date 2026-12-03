import type { AbilityId, AfflictionInterval, Catalog, PoisonDamage } from '../catalog/types';
import type { TableSession } from './character';
import { isPoison } from './poisons';

/** A poison affecting the character. Built so diseases can join as another kind later. */
export interface Affliction {
  id: string;
  name: string;
  /** The catalog poison; absent for one entered by hand. */
  itemId?: string;
  dc: number;
  doses: number;
  phase: 'initial' | 'ongoing';
  every?: AfflictionInterval;
  /** Ongoing saves left; absent = until cured. */
  left?: number;
  /** Ongoing saves of one dose, for stacking. */
  total?: number;
  /** Consecutive saves to cure; absent = none. */
  cure?: number;
  streak: number;
  failures: number;
  onset?: string;
  effect: string;
  damage?: PoisonDamage[];
}
export interface ManualAffliction {
  name: string;
  dc: number;
  every?: AfflictionInterval;
  /** Blank = until cured. */
  saves?: number;
  /** Blank = no cure. */
  cure?: number;
  effect: string;
}
export type AfflictionInput = { itemId: string; dc?: number; saves?: number; doses?: number } | { manual: ManualAffliction };
export interface SaveResult {
  session: TableSession;
  ended?: 'resisted' | 'cured' | 'expired';
  damage?: PoisonDamage[];
  message: string;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const list = (session: TableSession) => session.afflictions ?? [];

/** Adds an affliction, or stacks another dose on an active one of the same catalog poison. */
export function addAffliction(session: TableSession, catalog: Catalog, input: AfflictionInput, id: string): TableSession {
  if ('manual' in input) {
    const { name, dc, every, saves, cure, effect } = input.manual;
    const affliction: Affliction = {
      id, name, dc, doses: 1, phase: 'initial', streak: 0, failures: 0, effect,
      ...(every ? { every } : {}), ...(every && saves ? { left: saves, total: saves } : {}), ...(cure ? { cure } : {}),
    };
    return { ...session, afflictions: [...list(session), affliction] };
  }
  const item = catalog.items.find((entry) => entry.id === input.itemId);
  if (!isPoison(item)) return session;
  const { poison } = item;
  const doses = Math.max(1, input.doses ?? 1);
  const total = typeof poison.saves === 'number' ? poison.saves : poison.saves === undefined ? undefined : input.saves;
  if (poison.saves !== undefined && (!total || total < 1)) return session;
  const active = list(session).find((entry) => entry.itemId === item.id);
  if (active) {
    const stacked: Affliction = {
      ...active, doses: active.doses + doses, dc: Math.max(active.dc, (input.dc ?? 0) + 2 * (active.doses - 1)) + 2 * doses,
      ...(active.left !== undefined ? { left: active.left + Math.ceil((active.total ?? 0) / 2) * doses } : {}),
    };
    return { ...session, afflictions: list(session).map((entry) => entry === active ? stacked : entry) };
  }
  const base = input.dc ?? poison.dc;
  const affliction: Affliction = {
    id, name: item.name, itemId: item.id, dc: base + 2 * (doses - 1), doses, phase: 'initial', streak: 0, failures: 0, effect: poison.effect,
    ...(poison.every ? { every: poison.every } : {}),
    ...(poison.every && total ? { left: total + Math.ceil(total / 2) * (doses - 1), total } : {}),
    ...(poison.cure ? { cure: poison.cure } : {}), ...(poison.onset ? { onset: poison.onset } : {}),
    ...(poison.damage ? { damage: poison.damage } : {}),
  };
  return { ...session, afflictions: [...list(session), affliction] };
}

export function removeAffliction(session: TableSession, id: string): TableSession {
  return { ...session, afflictions: list(session).filter((entry) => entry.id !== id) };
}

const damageFor = (affliction: Affliction, when: 'initial' | 'secondary') =>
  (affliction.damage ?? []).filter((entry) => !entry.when || entry.when === when);

/** Records the result of the save the player rolled. */
export function reportSave(session: TableSession, id: string, passed: boolean): SaveResult {
  const affliction = list(session).find((entry) => entry.id === id);
  if (!affliction) return { session, message: 'That affliction has already ended.' };
  const { name } = affliction;
  const end = (ended: SaveResult['ended'], message: string, damage?: PoisonDamage[]): SaveResult =>
    ({ session: removeAffliction(session, id), ended, message, ...(damage ? { damage } : {}) });
  const update = (next: Affliction, message: string, damage?: PoisonDamage[]): SaveResult => ({
    session: { ...session, afflictions: list(session).map((entry) => entry.id === id ? next : entry) }, message, ...(damage ? { damage } : {}),
  });
  const effectText = `${name}: ${affliction.effect.replace(/\.$/, '')}.`;
  const expired = `${name} has run its course.`;
  if (affliction.phase === 'initial') {
    if (passed) return end('resisted', `You resist ${name}.`);
    const damage = damageFor(affliction, 'initial');
    if (!affliction.every) return end('expired', `${effectText} ${expired}`, damage);
    return update({ ...affliction, phase: 'ongoing', failures: 1, streak: 0 }, effectText, damage);
  }
  const left = affliction.left === undefined ? undefined : affliction.left - 1;
  if (passed) {
    const streak = affliction.streak + 1;
    if (affliction.cure && streak >= affliction.cure) return end('cured', `Cured of ${name}.`);
    if (left !== undefined && left <= 0) return end('expired', expired);
    const progress = affliction.cure ? ` (${streak} of ${plural(affliction.cure, 'save')} in a row)` : '';
    return update({ ...affliction, streak, ...(left === undefined ? {} : { left }) }, `Passed${progress}.`);
  }
  const damage = damageFor(affliction, 'secondary');
  if (left !== undefined && left <= 0) return end('expired', `${effectText} ${expired}`, damage);
  return update({ ...affliction, streak: 0, failures: affliction.failures + 1, ...(left === undefined ? {} : { left }) }, effectText, damage);
}

/** "Save every round · 4 left · cure: 1 save in a row", with the dose count and onset when they apply. */
export function afflictionLine(affliction: Affliction): string {
  const parts: string[] = [];
  if (affliction.doses > 1) parts.push(`Fort DC ${affliction.dc}`, `${affliction.doses} doses`);
  if (affliction.phase === 'initial') {
    if (affliction.onset) parts.push(`Onset ${affliction.onset}`);
    if (affliction.doses > 1) parts.push('Initial save');
    else parts.push(`Initial save: Fort DC ${affliction.dc}`);
    return parts.join(' · ');
  }
  if (affliction.every) {
    const { count, unit } = affliction.every;
    parts.push(`Save every ${count === 1 ? unit : plural(count, unit)}`);
  }
  parts.push(affliction.left === undefined ? 'until cured' : `${affliction.left} left`);
  parts.push(affliction.cure
    ? `cure: ${plural(affliction.cure, 'save')} in a row${affliction.streak ? ` (${affliction.streak} so far)` : ''}`
    : 'no cure');
  return parts.join(' · ');
}

const lossKey = (drain: boolean) => drain ? 'abilityDrain' as const : 'abilityDamage' as const;
const maxLoss = 99;

function setLoss(session: TableSession, ability: AbilityId, drain: boolean, amount: number): TableSession {
  const key = lossKey(drain);
  const values = { ...session[key] };
  if (amount > 0) values[ability] = Math.min(maxLoss, amount);
  else delete values[ability];
  return { ...session, [key]: values };
}

/** Adds ability damage or drain, capped at 99. */
export function addAbilityLoss(session: TableSession, ability: AbilityId, amount: number, drain: boolean): TableSession {
  if (!Number.isInteger(amount) || amount < 1) return session;
  return setLoss(session, ability, drain, (session[lossKey(drain)]?.[ability] ?? 0) + amount);
}
/** Lowers ability damage or drain; at zero the ability is removed. */
export function lowerAbilityLoss(session: TableSession, ability: AbilityId, drain: boolean, by: number): TableSession {
  return setLoss(session, ability, drain, (session[lossKey(drain)]?.[ability] ?? 0) - Math.max(0, by));
}
export const clearAbilityLoss = (session: TableSession, ability: AbilityId, drain: boolean) => setLoss(session, ability, drain, 0);

/** Abilities an active affliction damages: their damage does not heal with rest. */
export const afflictedAbilities = (session: TableSession) =>
  new Set(list(session).flatMap(({ damage }) => (damage ?? []).flatMap(({ target }) => target === 'hp' ? [] : [target])));

/** Heals `heal` points of damage per ability, except abilities an active affliction damages. Drain is unchanged. */
export function healAbilityDamage(session: TableSession, heal: number): TableSession {
  if (!session.abilityDamage) return session;
  const blocked = afflictedAbilities(session);
  const abilityDamage = Object.fromEntries(Object.entries(session.abilityDamage).flatMap(([ability, amount]) => {
    const left = blocked.has(ability as AbilityId) ? amount! : amount! - Math.max(0, heal);
    return left > 0 ? [[ability, left]] : [];
  }));
  return { ...session, abilityDamage };
}
