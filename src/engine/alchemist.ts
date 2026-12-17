import type { AbilityId } from '../catalog/types';
import type { evaluateCharacter, MutagenDose, TableSession } from './character';
import type { SourcedEffect } from './features';
import { stack } from './modifiers';
import { attackViews } from './companion';
import { optionDamage } from './combat';

type Evaluated = ReturnType<typeof evaluateCharacter>;
const discovery = (id: string) => `alchemist-discovery-${id}`;
const tiers = ['base', 'greater', 'grand', 'true'] as const;
const tierFeature = { base: 'alchemist-mutagen', greater: discovery('greater-mutagen'), grand: discovery('grand-mutagen'), true: 'alchemist-grand-discovery-true-mutagen' };
export function mutagenTier(features: ReadonlySet<string>): MutagenDose['tier'] {
  return [...tiers].reverse().find((tier) => features.has(tierFeature[tier])) ?? 'base';
}
export function validMutagenDose(value: unknown): value is MutagenDose {
  if (!value || typeof value !== 'object') return false;
  const dose = value as MutagenDose;
  const index = tiers.indexOf(dose.tier);
  return index >= 0 && Array.isArray(dose.scores) && dose.scores.length === [1, 2, 3, 3][index]
    && new Set(dose.scores).size === dose.scores.length && dose.scores.every((score) => ['str', 'dex', 'con'].includes(score));
}
export function mutagenEffects(session: TableSession, features: ReadonlySet<string>): SourcedEffect[] {
  const active = session.alchemist?.active;
  if (!active || !validMutagenDose(active) || active.roundsLeft <= 0 || !features.has('alchemist-mutagen') || !features.has(tierFeature[active.tier])) return [];
  const index = tiers.indexOf(active.tier);
  const bonuses = [[4], [6, 4], [8, 6, 4], [8, 8, 8]][index];
  const mental: Record<string, AbilityId> = { str: 'int', dex: 'wis', con: 'cha' };
  const effects: SourcedEffect[] = [{ source: 'Mutagen', session: true, effect: { kind: 'stat-modifier', stat: 'ac', value: [2, 4, 6, 8][index], bonusType: 'natural' } }];
  active.scores.forEach((ability, at) => {
    effects.push({ source: 'Mutagen', session: true, effect: { kind: 'ability-bonus', ability, value: bonuses[at], bonusType: 'alchemical' } },
      { source: 'Mutagen', session: true, effect: { kind: 'ability-bonus', ability: mental[ability], value: -2, bonusType: 'untyped' } });
  });
  if (features.has(discovery('feral-mutagen'))) effects.push({ source: 'Feral Mutagen', session: true,
    effect: { kind: 'skill-modifier', skill: 'intimidate', value: 2, bonusType: 'competence' } });
  return effects;
}
export function advanceMutagen(session: TableSession, rounds: number): TableSession {
  const active = session.alchemist?.active;
  if (!active) return session;
  const { active: _active, ...stored } = session.alchemist!;
  return { ...session, alchemist: { ...stored, ...(active.roundsLeft > rounds ? { active: { ...active, roundsLeft: active.roundsLeft - rounds } } : {}) } };
}

export function feralMutagenAttacks(result: Evaluated, session: TableSession) {
  const features = result.progression.ownedFeatureIds;
  if (!features.has(discovery('feral-mutagen')) || !mutagenEffects(session, features).length) return [];
  const str = result.currentAbilities.str.modifier ?? 0;
  const dex = result.currentAbilities.dex.modifier ?? 0;
  const small = result.stats.size === 'small';
  const bab = result.progression.base.bab;
  const finesse = result.progression.ownedFeatIds.has('weapon-finesse');
  const attackBonus = (result.stats.melee ?? 0) - bab - str - Number(small);
  const damageBonus = stack([...result.progression.damageParts, ...result.progression.meleeDamageParts])
    + optionDamage(session, result.optionContext, 'melee', 'main', true).value;
  return attackViews([{ name: 'claw', count: 2, damage: small ? '1d4' : '1d6' },
    { name: 'bite', count: 1, damage: small ? '1d6' : '1d8' }], {
    bab, str, dex, attackBonus, damageBonus,
    size: result.stats.size, finesse, hd: result.totalLevel, con: result.currentAbilities.con.modifier ?? 0, level: result.totalLevel, animal: false,
  });
}

export const bombModes = ['fire', 'acid-bomb', 'concussive-bomb', 'dispelling-bomb', 'explosive-bomb', 'force-bomb', 'frost-bomb', 'inferno-bomb', 'poison-bomb', 'shock-bomb', 'smoke-bomb', 'stink-bomb'] as const;
export const bombModifiers = ['delayed-bomb', 'madness-bomb', 'sticky-bomb'] as const;
export interface BombSelection { mode: string; modifiers: string[]; pointBlank?: boolean }
export function bombRow(result: Evaluated, session: TableSession, selection: BombSelection = { mode: 'fire', modifiers: [] }) {
  const features = result.progression.ownedFeatureIds;
  const level = result.progression.classHistory.find(({ id }) => id === 'alchemist')?.level ?? 0;
  const intelligence = result.currentAbilities.int.modifier ?? 0;
  const maximum = Math.max(0, level + intelligence + 2 * result.choiceGroups.flatMap(({ slots }) => slots)
    .flatMap(({ selected }) => selected).filter(({ id, effective }) => effective && id === 'extra-bombs').length);
  const remaining = Math.max(0, maximum - (session.spentUses['alchemist-bomb'] ?? 0));
  const modes = bombModes.filter((mode) => mode === 'fire' || features.has(discovery(mode)));
  const modifiers = bombModifiers.filter((id) => features.has(discovery(id)));
  const invalid = !features.has('alchemist-bomb') ? 'Bomb is unavailable.' : !modes.includes(selection.mode as typeof bombModes[number])
    || new Set(selection.modifiers).size !== selection.modifiers.length || selection.modifiers.some((id) => !modifiers.includes(id as typeof bombModifiers[number]))
      ? 'A selected bomb discovery is unavailable.' : selection.mode === 'dispelling-bomb' && selection.modifiers.some((id) => id !== 'delayed-bomb') ? 'Dispelling Bomb cannot use damage modifiers.' : undefined;
  const dice = Math.max(0, Math.ceil(level / 2) - (selection.modifiers.includes('madness-bomb') ? 2 : 0));
  const sides = ['concussive-bomb', 'force-bomb'].includes(selection.mode) ? 4 : 6;
  const element = ({ 'acid-bomb': 'acid', 'concussive-bomb': 'sonic', 'force-bomb': 'force', 'frost-bomb': 'cold', 'shock-bomb': 'electricity' } as Record<string, string>)[selection.mode] ?? 'fire';
  const radius = selection.mode === 'explosive-bomb' ? 10 : 5;
  const pointBlank = Boolean(selection.pointBlank && result.progression.ownedFeatIds.has('point-blank-shot') && session.options?.['point-blank-shot']);
  const eye = session.effects.includes('bomber-s-eye');
  const parts = result.progression.rangedParts;
  const typedAttack = stack([...parts, { value: 1, bonusType: 'circumstance' }, ...(eye ? [{ value: 1, bonusType: 'insight' as const }] : [])]) - stack(parts);
  const attack = (result.stats.ranged ?? 0) + typedAttack - Number(Boolean(session.options?.['point-blank-shot']) && !pointBlank)
    + Number(result.progression.ownedFeatIds.has('weapon-focus-bomb')) + Number(result.progression.ownedFeatIds.has('greater-weapon-focus-bomb'));
  const dc = 10 + Math.floor(level / 2) + intelligence;
  const reminders: string[] = [];
  if (selection.mode === 'acid-bomb') reminders.push('Direct hit: another 1d6 acid damage one round later.');
  if (selection.mode === 'concussive-bomb') reminders.push('Direct hit: deafened for one minute; Fortitude negates deafness.');
  if (selection.mode === 'force-bomb') reminders.push('Direct hit: knocked prone; Reflex negates knockdown.');
  if (selection.mode === 'frost-bomb') reminders.push('Direct hit: staggered on the next turn; Fortitude negates stagger.');
  if (selection.mode === 'shock-bomb') reminders.push('Direct hit: dazzled for 1d4 rounds.');
  if (selection.mode === 'explosive-bomb') reminders.push(`Direct hit: burns for 1d6 fire each round until extinguished; Reflex DC ${dc}, or rolling on the ground grants +2.`);
  if (selection.mode === 'dispelling-bomb') reminders.push(`Direct hit: targeted Dispel Magic at CL ${level}; no damage, cannot choose an individual effect.`);
  const cloud = ({ 'smoke-bomb': 'Fog Cloud', 'stink-bomb': 'Stinking Cloud', 'poison-bomb': 'Cloudkill', 'inferno-bomb': 'Incendiary Cloud' } as Record<string, string>)[selection.mode];
  if (cloud) reminders.push(`${cloud}: radius ${radius * 2} ft., lasts ${selection.mode === 'stink-bomb' ? 1 : level} rounds, in addition to fire damage.`);
  if (selection.modifiers.includes('madness-bomb')) reminders.push('Direct hit: 1d4 Wisdom damage, reduced by one per Madness Bomb hit in the last 24 hours, minimum one.');
  if (selection.modifiers.includes('sticky-bomb')) reminders.push('Direct-hit target takes splash damage next round. Other one-round delayed effects occur after two rounds.');
  if (selection.modifiers.includes('delayed-bomb')) reminders.push(`One placed bomb; delay up to ${level} rounds. Disarm DC ${10 + level + intelligence}. Contact triggers detonation; resolve placement and detonation at the table.`);
  if (features.has(discovery('precise-bombs'))) reminders.push(`Exclude up to ${Math.max(0, intelligence)} splash squares on a hit.`);
  if (features.has(discovery('fast-bombs'))) reminders.push('Fast Bombs: use a full attack with normal multiple-attack penalties. Record each throw separately.');
  return { level, intelligence, maximum, remaining, modes, modifiers, invalid, dice, sides, element, radius, attack, dc,
    range: eye ? 30 : 20, directBonus: intelligence + Number(pointBlank) + stack(result.progression.damageParts), splash: Math.max(0, dice + intelligence), reminders,
    dispelling: selection.mode === 'dispelling-bomb' };
}
export type AlchemistAction = { kind: 'throw'; selection: BombSelection } | { kind: 'brew'; scores: MutagenDose['scores']; confirmed: boolean }
  | { kind: 'drink' } | { kind: 'dismiss' } | { kind: 'advance'; minutes: number };
export function changeAlchemist(result: Evaluated, session: TableSession, action: AlchemistAction): { ok: true; session: TableSession } | { ok: false; message: string } {
  const features = result.progression.ownedFeatureIds;
  if (action.kind === 'advance') {
    if (!Number.isSafeInteger(action.minutes) || action.minutes < 1 || action.minutes > 1200) return { ok: false, message: 'Advance 1–1,200 whole minutes.' };
    return { ok: true, session: advanceMutagen(session, action.minutes * 10) };
  }
  if (action.kind === 'dismiss') {
    const { active: _active, ...stored } = session.alchemist ?? {};
    return { ok: true, session: { ...session, alchemist: stored } };
  }
  if (!features.has('alchemist-mutagen')) return { ok: false, message: 'Alchemist powers are unavailable. Enable the class source.' };
  if (action.kind === 'throw') {
    const row = bombRow(result, session, action.selection);
    if (row.invalid || row.remaining <= 0) return { ok: false, message: row.invalid ?? 'No bombs remaining.' };
    return { ok: true, session: { ...session, spentUses: { ...session.spentUses, 'alchemist-bomb': (session.spentUses['alchemist-bomb'] ?? 0) + 1 } } };
  }
  const stored = session.alchemist ?? {};
  if (action.kind === 'brew') {
    const dose = { tier: mutagenTier(features), scores: [...action.scores] };
    if (!action.confirmed || !validMutagenDose(dose)) return { ok: false, message: 'Confirm an hour of brewing and choose distinct physical scores in bonus order.' };
    return { ok: true, session: { ...session, alchemist: { ...stored, dose } } };
  }
  const dose = stored.dose;
  if (!dose || !validMutagenDose(dose) || !features.has(tierFeature[dose.tier])) return { ok: false, message: 'The stored mutagen tier is unavailable.' };
  const level = result.progression.classHistory.find(({ id }) => id === 'alchemist')?.level ?? 0;
  return { ok: true, session: { ...session, alchemist: { active: { ...dose, roundsLeft: level * (features.has('alchemist-persistent-mutagen') ? 600 : 100) } } } };
}
