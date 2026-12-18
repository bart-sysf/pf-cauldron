import type { AbilityId, Catalog, LastingAmount, LastingLine, LastingSpell } from '../catalog/types';
import { emptySession, type ActiveSpell, type CharacterChoices, type TableSession } from './character';
import { spellNumbers, type SpellModifier } from './spell-modifiers';
import { findSpell } from './spell-preparation';
import { castingModifier } from './spell-progression';

/** Spell names read as sentence case: Cure light wounds, Mage's sword. */
export const sentence = (name: string) => name.charAt(0) + name.slice(1).toLowerCase();

export const lastingFor = (catalog: Catalog, spellId: string): LastingSpell | undefined => catalog.lastingSpells.find(({ id }) => id === spellId);

const amountAt = (value: LastingAmount, casterLevel: number) =>
  typeof value === 'number' ? value : Math.min(value.max, Math.floor(casterLevel / (value.every ?? 1)));
const unitRounds = { round: 1, minute: 10, hour: 600 } as const;

/** The duration in rounds at a caster level. */
export function lastingRounds(entry: LastingSpell, casterLevel: number): number {
  const { duration } = entry;
  return 'rounds' in duration ? duration.rounds : duration.perLevel * casterLevel * unitRounds[duration.unit];
}

/** `7 rounds left` below 600 rounds, `18 h left` or `17 h 59 min. left` from 600. */
export function leftText(rounds: number): string {
  if (rounds < 600) return `${rounds} ${rounds === 1 ? 'round' : 'rounds'} left`;
  const hours = Math.floor(rounds / 600);
  const minutes = Math.floor((rounds % 600) / 10);
  return `${hours} h${minutes ? ` ${minutes} min.` : ''} left`;
}
const withoutLeft = (rounds: number) => leftText(rounds).replace(/ left$/, '');

const nameOf = (catalog: Catalog, spellId: string) => sentence(findSpell(catalog, spellId)?.name ?? spellId);
const records = (choices: CharacterChoices) => choices.session?.activeSpells ?? [];
const withRecords = (choices: CharacterChoices, list: ActiveSpell[]): CharacterChoices => {
  const { activeSpells: _list, ...rest } = choices.session ?? emptySession();
  return { ...choices, session: list.length ? { ...rest, activeSpells: list } : rest };
};
const hasSave = (entry: LastingSpell) => entry.lines.some(({ save }) => save);

export interface LastingStart {
  spellId: string; casterLevel: number; dc?: number; by: 'self' | 'ally'; classId?: string; origin?: { classId: string; index: number };
}
/** Adds the record. Returns the flash tail: `active for 7 rounds`, `active for 18 h` or `concentrating`. */
export function startLasting(catalog: Catalog, choices: CharacterChoices, start: LastingStart, key: string): { choices: CharacterChoices; tail: string } {
  const entry = lastingFor(catalog, start.spellId);
  if (!entry) return { choices, tail: '' };
  const rounds = entry.concentration ? undefined : lastingRounds(entry, start.casterLevel);
  const record: ActiveSpell = {
    key, spellId: start.spellId, casterLevel: start.casterLevel, by: start.by,
    ...(start.dc !== undefined && hasSave(entry) ? { dc: start.dc } : {}),
    ...(start.by === 'self' && start.classId ? { classId: start.classId } : {}),
    ...(rounds !== undefined ? { rounds } : { concentrating: true as const }),
    ...(entry.charges ? { charges: amountAt(entry.charges.count, start.casterLevel) } : {}),
    ...(start.origin ? { origin: start.origin } : {}),
  };
  return { choices: withRecords(choices, [...records(choices), record]), tail: rounds === undefined ? 'concentrating' : `active for ${withoutLeft(rounds)}` };
}

const find = (choices: CharacterChoices, key: string) => records(choices).find((record) => record.key === key);
const replace = (choices: CharacterChoices, record: ActiveSpell) => withRecords(choices, records(choices).map((entry) => entry.key === record.key ? record : entry));
const remove = (choices: CharacterChoices, key: string) => withRecords(choices, records(choices).filter((entry) => entry.key !== key));

/** R9: the row goes. */
export function endLasting(catalog: Catalog, choices: CharacterChoices, key: string): { choices: CharacterChoices; flash: string } {
  const record = find(choices, key);
  if (!record) return { choices, flash: '' };
  const entry = lastingFor(catalog, record.spellId);
  return { choices: remove(choices, key), flash: `${nameOf(catalog, record.spellId)} ${entry?.dismissible ? 'dismissed' : 'ended'}` };
}

/** R6: a bolt or stone is spent; the last one ends the spell. */
export function spendCharge(catalog: Catalog, choices: CharacterChoices, key: string): { choices: CharacterChoices; flash: string } {
  const record = find(choices, key);
  const entry = record && lastingFor(catalog, record.spellId);
  if (!record || !entry?.charges || record.charges === undefined) return { choices, flash: '' };
  const name = nameOf(catalog, record.spellId);
  const verb = entry.charges.label === 'bolts' ? 'bolt called' : 'stone thrown';
  const left = record.charges - 1;
  if (left < 1) return { choices: remove(choices, key), flash: `${name}: ${verb} · ${name} ended` };
  const noun = entry.charges.label === 'bolts' ? (left === 1 ? 'bolt' : 'bolts') : (left === 1 ? 'stone' : 'stones');
  return { choices: replace(choices, { ...record, charges: left }), flash: `${name}: ${verb} · ${left} ${noun} left` };
}

/** R7: an attack takes time off the duration; at 0 or less the spell ends after it. */
export function attackWithFlame(catalog: Catalog, choices: CharacterChoices, key: string): { choices: CharacterChoices; flash: string } {
  const record = find(choices, key);
  const entry = record && lastingFor(catalog, record.spellId);
  if (!record || !entry?.attackCost || record.rounds === undefined) return { choices, flash: '' };
  const name = nameOf(catalog, record.spellId);
  const left = record.rounds - entry.attackCost.rounds;
  if (left < 1) return { choices: remove(choices, key), flash: `${name}: attack · ${name} ended` };
  return { choices: replace(choices, { ...record, rounds: left }), flash: `${name}: attack · ${leftText(left)}` };
}

/** R8: from now on the spell counts down from its caster level. */
export function stopConcentrating(catalog: Catalog, choices: CharacterChoices, key: string): { choices: CharacterChoices; flash: string } {
  const record = find(choices, key);
  const entry = record && lastingFor(catalog, record.spellId);
  if (!record?.concentrating || !entry) return { choices, flash: '' };
  const { concentrating: _concentrating, ...rest } = record;
  const rounds = Math.max(1, record.casterLevel);
  return { choices: replace(choices, { ...rest, rounds }), flash: `${nameOf(catalog, record.spellId)}: ${leftText(rounds)}` };
}

/** Start my turn: one round off each spell with rounds that isn't concentrating. */
export function tickLasting(catalog: Catalog, session: TableSession): { session: TableSession; ended: string[] } {
  const list = session.activeSpells;
  if (!list?.length) return { session, ended: [] };
  const ended: string[] = [];
  const kept = list.flatMap((record) => {
    if (record.rounds === undefined || record.concentrating) return [record];
    if (record.rounds > 1) return [{ ...record, rounds: record.rounds - 1 }];
    ended.push(nameOf(catalog, record.spellId));
    return [];
  });
  const { activeSpells: _list, ...rest } = session;
  return { session: kept.length ? { ...rest, activeSpells: kept } : rest, ended };
}

/** A rest takes 600 rounds per hour. What reaches 0, has no rounds, concentrates or has no entry goes; origins are forgotten. */
export function restLasting(catalog: Catalog, session: TableSession, restHours: number): TableSession {
  const list = session.activeSpells;
  if (!list) return session;
  const kept = list.flatMap(({ origin: _origin, ...record }) => {
    if (!lastingFor(catalog, record.spellId) || record.concentrating || record.rounds === undefined) return [];
    const rounds = record.rounds - restHours * 600;
    return rounds > 0 ? [{ ...record, rounds }] : [];
  });
  const { activeSpells: _list, ...rest } = session;
  return kept.length ? { ...rest, activeSpells: kept } : rest;
}

/** What `combatSummary` and the progression give a row. `abilities` is `combat.currentAbilities`. */
export interface CombatNumbers {
  bab: number;
  iterativeAttacks: number[];
  melee: number | null;
  ranged: number | null;
  abilities: Record<AbilityId, { score: number | null; modifier: number | null }>;
  classHistory: { id: string; casting?: { casterLevel: number; ability: AbilityId; scoreBonus?: number } | null }[];
}

/** `10 + spell level + casting modifier + the spell's DC bonuses`, as the Spells panel computes it. */
export function lastingDc(catalog: Catalog, classHistory: CombatNumbers['classHistory'], spellModifiers: readonly SpellModifier[],
  abilities: CombatNumbers['abilities'], classId: string, spellId: string, spellLevel: number): number {
  const casting = classHistory.find(({ id }) => id === classId)?.casting;
  const modifier = casting ? castingModifier(abilities, casting) : 0;
  return 10 + spellLevel + modifier + spellNumbers(spellModifiers, classId, findSpell(catalog, spellId)).dc;
}

export interface LastingRow {
  key: string; title: string; left: string; charges?: string;
  lines: { label: string; parts: string[]; text?: string }[];
  end: 'Dismiss' | 'End'; spend?: string; attack?: string; stop?: true;
}

const signed = (value: number) => value < 0 ? `−${-value}` : `+${value}`;
const critical = (threat: number, multiplier: number) => threat === 20 ? `×${multiplier}` : `${threat}–20/×${multiplier}`;
const alignmentWeapons = [['Good', 'warhammer'], ['Evil', 'flail'], ['Lawful', 'longsword'], ['Chaotic', 'battleaxe']] as const;

/** The critical of the deity's favored weapon, else of the alignment weapon, with its name. */
function deityCritical(catalog: Catalog, choices: CharacterChoices): string | undefined {
  const deity = choices.deityId ? catalog.deities.find(({ id }) => id === choices.deityId) : undefined;
  const alignment = choices.alignment ?? '';
  const weaponId = deity?.favoredWeapon ?? alignmentWeapons.find(([word]) => alignment.split(' ').includes(word))?.[1];
  const item = weaponId ? catalog.items.find(({ id }) => id === weaponId) : undefined;
  const found = item && 'critical' in item ? item.critical : undefined;
  return item && found ? `${critical(found.threat, found.multiplier)} (${item.name.toLowerCase()})` : undefined;
}

function lineParts(catalog: Catalog, choices: CharacterChoices, record: ActiveSpell, line: LastingLine, combat: CombatNumbers): string[] {
  const parts: string[] = [];
  const level = record.casterLevel;
  if (line.action) parts.push(line.action);
  const { attack } = line;
  if (attack && record.by === 'self' && (!attack.iterative || combat.iterativeAttacks.length)) {
    const first = { bab: combat.bab, 'caster-level': level, melee: combat.melee ?? 0, ranged: combat.ranged ?? 0 }[attack.base];
    let modifier = 0;
    if (attack.ability === 'casting') {
      const casting = combat.classHistory.find(({ id }) => id === record.classId)?.casting;
      modifier = casting ? castingModifier(combat.abilities, casting) : 0;
    } else if (attack.ability) modifier = combat.abilities[attack.ability].modifier ?? 0;
    if (attack.bonusOnly) modifier = Math.max(0, modifier);
    const total = first + modifier + (attack.enhancement ?? 0);
    const values = attack.iterative ? combat.iterativeAttacks.map((step) => total - combat.bab + step) : [total];
    parts.push(`${attack.label ?? 'Attack'} ${values.map(signed).join('/')}`);
  }
  const { damage } = line;
  if (damage) {
    const bonus = damage.bonus === undefined ? 0 : amountAt(damage.bonus, level);
    parts.push(`${amountAt(damage.count, level)}d${damage.sides}${bonus > 0 ? `+${bonus}` : ''}${damage.type ? ` ${damage.type}` : ''}${damage.per ? ` ${damage.per}` : ''}`);
  }
  if (line.critical === 'deity') {
    const text = record.by === 'self' ? deityCritical(catalog, choices) : undefined;
    if (text) parts.push(text);
  } else if (line.critical) parts.push(critical(line.critical.threat, line.critical.multiplier));
  if (line.save) {
    const save = line.save.save.charAt(0).toUpperCase() + line.save.save.slice(1);
    parts.push(`${save} DC ${record.dc ?? '—'} ${line.save.effect}`);
  }
  return parts;
}

/** The Active spells panel's rows. A record without an entry shows its title, time left and End. */
export function lastingRows(catalog: Catalog, choices: CharacterChoices, combat: CombatNumbers): LastingRow[] {
  return records(choices).map((record) => {
    const entry = lastingFor(catalog, record.spellId);
    const name = nameOf(catalog, record.spellId);
    const title = record.by === 'ally' ? `${name} · ally's · CL ${record.casterLevel}` : name;
    const left = record.concentrating || record.rounds === undefined ? 'Concentrating' : leftText(record.rounds);
    if (!entry) return { key: record.key, title, left, lines: [], end: 'End' as const };
    const charges = entry.charges && record.charges !== undefined
      ? `${record.charges} ${entry.charges.label === 'bolts' ? (record.charges === 1 ? 'bolt' : 'bolts') : (record.charges === 1 ? 'stone' : 'stones')} left` : undefined;
    return {
      key: record.key, title, left, ...(charges ? { charges } : {}),
      lines: entry.lines.map((line) => ({ label: line.label, parts: lineParts(catalog, choices, record, line, combat), ...(line.text ? { text: line.text } : {}) })),
      end: entry.dismissible ? 'Dismiss' as const : 'End' as const,
      ...(entry.charges ? { spend: entry.charges.button } : {}),
      ...(entry.attackCost ? { attack: entry.attackCost.button } : {}),
      ...(record.concentrating ? { stop: true as const } : {}),
    };
  });
}
