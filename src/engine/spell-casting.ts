import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import type { Catalog } from '../catalog/types';
import { emptySession, type CharacterChoices, type PreparedSpell } from './character';
import { setRounds, toggleEffect } from './session';
import { isExtractCaster } from './extracts';

/** Close, Medium and Long resolve to feet at the caster level; other text loses its trailing period. */
export function resolveRange(text: string | undefined, casterLevel: number): string {
  if (!text) return '';
  const lower = text.trim().toLowerCase();
  if (lower.startsWith('close')) return `${25 + 5 * Math.floor(casterLevel / 2)} ft`;
  if (lower.startsWith('medium')) return `${100 + 10 * casterLevel} ft`;
  if (lower.startsWith('long')) return `${400 + 40 * casterLevel} ft`;
  const plain = text.trim().replace(/\.$/, '');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

const actions: Record<string, string> = { '1 standard action': 'Standard', '1 full-round action': 'Full-round' };
export function actionLabel(castingTime: string | undefined): string {
  if (!castingTime) return '';
  return actions[castingTime.trim().toLowerCase()] ?? castingTime.trim();
}

/** "Will DC 15" when the save names a save that isn't harmless; "No save" when there is none. */
export function saveLabel(save: string | undefined, dc: number): string {
  const text = save?.trim();
  if (!text || /^none\b/i.test(text)) return 'No save';
  if (/harmless/i.test(text)) return text;
  const named = /\b(Fortitude|Reflex|Will)\b/.exec(text);
  return named ? `${named[1]} DC ${dc}` : text;
}

/** "1 min./level" at caster level 3 reads "3 min."; other text stays as written, with a capital. */
export function durationLabel(text: string | undefined, casterLevel: number): string {
  if (!text) return '';
  const match = /^(\d+) (min\.|minutes?|rounds?|hours?|hr\.|days?)\/level( \(D\))?$/i.exec(text.trim());
  if (!match) return text.trim().charAt(0).toUpperCase() + text.trim().slice(1);
  const unit = match[2]!.toLowerCase();
  const total = Number(match[1]) * casterLevel;
  const name = unit.startsWith('round') ? (total === 1 ? 'round' : 'rounds') : unit.startsWith('min') ? 'min.' : unit.startsWith('h') ? (total === 1 ? 'hour' : 'hours') : (total === 1 ? 'day' : 'days');
  return `${total} ${name}${match[3] ?? ''}`;
}

const cures = ['cure-light-wounds', 'cure-moderate-wounds', 'cure-serious-wounds', 'cure-critical-wounds',
  'cure-light-wounds-mass', 'cure-moderate-wounds-mass', 'cure-serious-wounds-mass', 'cure-critical-wounds-mass'];
/** The cure spell a cleric gets for a spell level: 1–4 cure, 5–8 mass cure. */
export const cureSpellId = (level: number): string | undefined => level >= 1 && level <= 8 ? cures[level - 1] : undefined;

/** "1d8+3" from a cure spell's text at the caster level, with the spell's maximum bonus. */
export function cureDice(description: string, casterLevel: number): string | undefined {
  const match = /cures (\d+d\d+) points of damage \+ 1 point per caster level \(max(?:imum)? \+(\d+)\)/.exec(description);
  return match ? `${match[1]}+${Math.min(casterLevel, Number(match[2]))}` : undefined;
}

export interface BuffStart { conditionId: string; rounds?: number }
/** The buff a cast spell starts, with its duration at the caster level. */
export function buffForSpell(catalog: Catalog, spellId: string, casterLevel: number): BuffStart | undefined {
  const condition = catalog.conditions.find(({ spell }) => spell === spellId);
  if (!condition) return undefined;
  const { duration } = condition;
  return { conditionId: condition.id, rounds: duration?.perLevel ? duration.perLevel * casterLevel : duration?.rounds };
}

const withPrepared = (choices: CharacterChoices, classId: string, change: (list: PreparedSpell[]) => PreparedSpell[]): CharacterChoices => {
  const spells = choices.spells;
  const entry = spells?.classes[classId];
  if (!spells || !entry) return choices;
  return { ...choices, spells: { ...spells, classes: { ...spells.classes, [classId]: { ...entry, prepared: change(entry.prepared) } } } };
};

/** Marks a prepared spell cast. `components` are the materials it used up, kept for Restore. */
export function castPrepared(choices: CharacterChoices, classId: string, index: number, components: { itemId: string; quantity: number }[] = []) {
  const row = choices.spells?.classes[classId]?.prepared[index];
  if (classId === 'magus' && (!row || row.cast || row.slotLevel === 0)) return choices;
  const next = withPrepared(choices, classId, (list) => list.map((spell, at) =>
    at === index ? { ...spell, cast: true, ...(components.length ? { components } : {}) } : spell));
  if (classId !== 'magus' || choices.session?.magus?.knowledge !== undefined) return next;
  const session = choices.session ?? emptySession();
  // An empty entry records that the first preparation was expended before Knowledge Pool was used.
  return { ...next, session: { ...session, magus: { ...session.magus, knowledge: [] } } };
}

/** Indexes of the uncast, non-domain prepared spells of `level` or higher that a cleric can give up for a cure. */
export function cureCandidates(choices: CharacterChoices, classId: string, level: number, catalog?: Catalog): number[] {
  if (isExtractCaster(classId)) return [];
  return (choices.spells?.classes[classId]?.prepared ?? []).flatMap((spell, index) =>
    spell.slotLevel >= level && spell.slot !== 'domain' && !spell.cast
      && !(catalog && turnedOffExpansionSpell(catalog, spell.spellId)) ? [index] : []);
}

export const castCure = (choices: CharacterChoices, classId: string, index: number, cureId: string) =>
  withPrepared(choices, classId, (list) => list.map((spell, at) => at === index ? { ...spell, cast: true, castAs: cureId } : spell));

/** The record a prepared row's cast started: the latest with the same spell and origin. */
export function lastingFromRow(choices: CharacterChoices, classId: string, index: number, spellId: string) {
  const list = choices.session?.activeSpells ?? [];
  return list.findLast(({ spellId: id, origin }) => id === spellId && origin?.classId === classId && origin.index === index);
}
function endedLasting(choices: CharacterChoices, classId: string, index: number, spellId: string): CharacterChoices | undefined {
  const record = lastingFromRow(choices, classId, index, spellId);
  if (!record) return undefined;
  const { activeSpells, ...rest } = choices.session!;
  const left = activeSpells!.filter(({ key }) => key !== record.key);
  return { ...choices, session: left.length ? { ...rest, activeSpells: left } : rest };
}

/** Gives a cast prepared spell back. With `endBuff`, the buff it started ends too. */
export function restorePrepared(catalog: Catalog, choices: CharacterChoices, classId: string, index: number, { endBuff }: { endBuff: boolean }): CharacterChoices {
  if (isExtractCaster(classId)) return choices;
  const spell = choices.spells?.classes[classId]?.prepared[index];
  const next = withPrepared(choices, classId, (list) => list.map((entry, at) => {
    if (at !== index) return entry;
    const { cast: _cast, castAs: _castAs, components: _components, ...rest } = entry;
    return rest;
  }));
  if (!endBuff || !spell || spell.castAs) return next;
  const ended = endedLasting(next, classId, index, spell.spellId) ?? next;
  const condition = catalog.conditions.find(({ spell: linked }) => linked === spell.spellId);
  const session = ended.session ?? emptySession();
  if (!condition || !session.effects.includes(condition.id)) return ended;
  const { [condition.id]: _rounds, ...rounds } = session.rounds ?? {};
  return { ...ended, session: { ...session, effects: session.effects.filter((id) => id !== condition.id), rounds } };
}

/** Starts the buff a cast spell links to. Returns the flash line. Turns off means no duration. */
export function startBuff(catalog: Catalog, choices: CharacterChoices, spellName: string, spellId: string, casterLevel: number):
  { choices: CharacterChoices; flash: string } {
  const buff = buffForSpell(catalog, spellId, casterLevel);
  if (!buff) return { choices, flash: `Cast ${spellName}` };
  const condition = catalog.conditions.find(({ id }) => id === buff.conditionId)!;
  const session = choices.session ?? emptySession();
  const on = session.effects.includes(buff.conditionId) ? session : toggleEffect(catalog, session, buff.conditionId);
  const rounds = choices.trackTurns === false ? undefined : buff.rounds;
  return {
    choices: { ...choices, session: setRounds(on, buff.conditionId, rounds ?? null) },
    flash: `Cast ${spellName} · ${condition.name} on${rounds ? ` for ${rounds} rounds` : ''}`,
  };
}
