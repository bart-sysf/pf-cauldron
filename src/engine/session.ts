import type { AbilityId, Catalog } from '../catalog/types';
import { emptySession, type CharacterChoices, type CombatOptionId, type CustomModifier, type TableSession } from './character';
import { optionDisabled } from './combat';
import type { SourcedEffect } from './features';

export type HpState = 'dead' | 'dying' | 'disabled' | 'unconscious' | 'staggered';
export const hpStateNames: Record<HpState, string> = {
  dead: 'Dead', dying: 'Dying', disabled: 'Disabled', unconscious: 'Unconscious', staggered: 'Staggered',
};

/** Active conditions, buffs and custom modifiers as effects for the sheet. */
export function sessionEffects(catalog: Catalog, session: TableSession): SourcedEffect[] {
  const fromCatalog = session.effects.flatMap((id) => {
    const condition = catalog.conditions.find((entry) => entry.id === id);
    return condition ? condition.effects.map((effect): SourcedEffect => ({ effect, source: condition.name, session: true })) : [];
  });
  const custom = session.custom.map(({ label, target, value, bonusType }): SourcedEffect => ({
    source: label, session: true,
    effect: target.kind === 'skill' ? { kind: 'skill-modifier', skill: target.skill, value, bonusType }
      : target.kind === 'save' ? { kind: 'stat-modifier', stat: target.save, value, bonusType }
        : { kind: 'ability-bonus', ability: target.ability, value, bonusType },
  }));
  return [...fromCatalog, ...custom];
}

export const hasSessionEffects = (session: TableSession | undefined) => Boolean(session && (session.effects.length || session.custom.length));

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
  return { ...session, damage: Math.max(0, session.damage - amount), nonlethal: Math.max(0, session.nonlethal - amount) };
}
export function applyTemp(session: TableSession, amount: number): TableSession {
  return { ...session, temp: Math.max(session.temp, amount) };
}

/** Switches a condition or buff on or off; a condition removes the ones it replaces. */
export function toggleEffect(catalog: Catalog, session: TableSession, id: string): TableSession {
  if (session.effects.includes(id)) return { ...session, effects: session.effects.filter((entry) => entry !== id) };
  const replaces = catalog.conditions.find((entry) => entry.id === id)?.replaces ?? [];
  return { ...session, effects: [...session.effects.filter((entry) => !replaces.includes(entry)), id] };
}

export function addCustom(session: TableSession, modifier: CustomModifier): TableSession {
  return { ...session, custom: [...session.custom, modifier] };
}
export function removeCustom(session: TableSession, id: string): TableSession {
  return { ...session, custom: session.custom.filter((entry) => entry.id !== id) };
}

/** Changes the amount spent of a feature's daily allowance, kept between 0 and `max`. */
export function spendUse(session: TableSession, featureId: string, delta: number, max: number): TableSession {
  const spent = clamp((session.spentUses[featureId] ?? 0) + delta, 0, Math.max(0, max));
  return { ...session, spentUses: { ...session.spentUses, [featureId]: spent } };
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

/** Settles a rest: heals, clears temporary effects, restores uses, and ends buffs and fatigue. */
export function rest(catalog: Catalog, choices: CharacterChoices, healed: number): CharacterChoices {
  const session = choices.session ?? emptySession();
  const buffs = new Set(catalog.conditions.filter(({ category }) => category === 'buff').map(({ id }) => id));
  const kept = session.effects.filter((id) => !buffs.has(id) && id !== 'fatigued' && id !== 'exhausted');
  const effects = session.effects.includes('exhausted') ? [...kept, 'fatigued'] : kept;
  const next: CharacterChoices = {
    ...choices,
    session: {
      ...session, damage: Math.max(0, session.damage - Math.max(0, healed)), nonlethal: 0, temp: 0,
      effects, spentUses: {}, slotsUsed: {},
    },
  };
  if (choices.spells) {
    next.spells = {
      ...choices.spells,
      classes: Object.fromEntries(Object.entries(choices.spells.classes).map(([id, entry]) => [id, {
        ...entry, prepared: entry.prepared.map(({ cast: _cast, ...spell }) => spell),
      }])),
    };
  }
  if (choices.inventory) {
    const perDay = new Set(catalog.items.filter((item) => item.uses?.per === 'day').map(({ id }) => id));
    next.inventory = {
      ...choices.inventory,
      entries: choices.inventory.entries.map((entry) =>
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
  const sign = modifier.value > 0 ? `+${modifier.value}` : `−${-modifier.value}`;
  const target = modifier.target.kind === 'skill' ? (modifier.target.skill === 'all' ? 'All skills' : skillName ?? modifier.target.skill)
    : modifier.target.kind === 'save' ? ({ fort: 'Fortitude', ref: 'Reflex', will: 'Will', saves: 'All saves' })[modifier.target.save]
      : modifier.target.ability.toUpperCase();
  return `${sign} ${target}`;
}
export type { AbilityId };

/** Sets a combat option's state, applying the Total defense exclusions. A disabled option stays as it is. */
export function setOption(session: TableSession, id: CombatOptionId, state: 'turn' | 'kept' | undefined): TableSession {
  const options = { ...session.options };
  if (state && optionDisabled(session, id)) return session;
  if (state) {
    options[id] = state;
    if (id === 'total-defense') for (const other of ['fighting-defensively', 'charge', 'combat-expertise'] as const) delete options[other];
  } else delete options[id];
  return { ...session, options };
}
