import type { Catalog, ChoiceOption, Prerequisite, Spell } from '../catalog/types';
import { emptySession, type CharacterChoices, type evaluateCharacter } from './character';

type Result = ReturnType<typeof evaluateCharacter>;
export interface ShamanDay { wanderingSpirit?: string; wanderingHexes: string[] }

const spiritPrefix = 'shaman-spirit-';
const hexPrefix = 'shaman-hex-';

/** Every option id the character picked, in any level or slot. */
function pickedIds(choices: CharacterChoices) {
  const picked = new Set<string>();
  for (const ids of Object.values(choices.picks)) for (const id of ids) picked.add(id);
  for (const entry of choices.advancement) for (const ids of Object.values(entry.picks)) for (const id of ids) picked.add(id);
  return picked;
}

const spiritOptions = (catalog: Catalog) => catalog.choiceOptions.filter(({ grantId }) => grantId === 'shaman-spirit');

/** The spirit options a hex's prerequisites name. A hex without one belongs to no spirit. */
function hexSpirits(prerequisites: readonly Prerequisite[]): string[] {
  return prerequisites.flatMap((rule): string[] => {
    if (rule.kind === 'class-feature') return rule.id.startsWith(spiritPrefix) ? [rule.id] : [];
    if (rule.kind === 'any-of') return hexSpirits(rule.rules);
    return [];
  });
}

export const shamanLevelOf = (choices: CharacterChoices) =>
  [choices.classId, ...choices.advancement.map(({ classId }) => classId)].filter((id) => id === 'shaman').length;

const maximumHexes = (level: number) => level >= 14 ? 2 : level >= 6 ? 1 : 0;

function context(catalog: Catalog, choices: CharacterChoices, shamanLevel = shamanLevelOf(choices),
  permanent: ReadonlySet<string> = pickedIds(choices)) {
  const spirits = spiritOptions(catalog);
  const main = spirits.find(({ id }) => permanent.has(id))?.id;
  return { spirits, main, level: shamanLevel, permanent };
}

/** The hex options a Shaman can borrow today from these spirits, without those already taken. */
function borrowableHexes(catalog: Catalog, spirits: readonly (string | undefined)[], permanent: ReadonlySet<string>) {
  const held = spirits.filter((id): id is string => id !== undefined);
  return catalog.choiceOptions.filter((option) => option.grantId === 'shaman-hex' && option.id.startsWith(hexPrefix)
    && !permanent.has(option.id) && hexSpirits(option.prerequisites).some((id) => held.includes(id)));
}

/** The saved wandering picks that still fit the character. Others are dropped without an error. */
export function shamanDay(catalog: Catalog, choices: CharacterChoices, shamanLevel = shamanLevelOf(choices),
  mainSpirit?: string, permanent?: ReadonlySet<string>): ShamanDay {
  const saved = choices.session?.shaman;
  const { spirits, main, level, permanent: taken } = context(catalog, choices, shamanLevel, permanent);
  const mine = mainSpirit ?? main;
  const wanderingSpirit = saved?.wanderingSpirit && level >= 4 && saved.wanderingSpirit !== mine
    && spirits.some(({ id }) => id === saved.wanderingSpirit) ? saved.wanderingSpirit : undefined;
  const allowed = new Set(borrowableHexes(catalog, [mine, wanderingSpirit], taken).map(({ id }) => id));
  const wanderingHexes: string[] = [];
  if (level >= 6) for (const id of saved?.wanderingHexes ?? []) {
    if (wanderingHexes.length < maximumHexes(level) && allowed.has(id) && !wanderingHexes.includes(id)) wanderingHexes.push(id);
  }
  return { ...(wanderingSpirit ? { wanderingSpirit } : {}), wanderingHexes };
}

export interface WanderingView {
  level: number;
  mainSpirit?: ChoiceOption;
  /** The spirits offered today: every spirit but the main one. */
  spirits: ChoiceOption[];
  /** The hexes of the main and the chosen wandering spirit that are not already taken. */
  hexes: { id: string; name: string; spirit: string }[];
  hexCount: number;
  day: ShamanDay;
  /** A pick still missing, as the Spells page words it. */
  missing?: string;
}

export function wanderingOptions(catalog: Catalog, choices: CharacterChoices, _result?: Result): WanderingView | undefined {
  const { spirits, main, level, permanent } = context(catalog, choices);
  if (!level || !main) return undefined;
  const day = shamanDay(catalog, choices, level, main, permanent);
  const names = new Map(spirits.map(({ id, name }) => [id, name]));
  const hexes = level >= 6
    ? borrowableHexes(catalog, [main, day.wanderingSpirit], permanent).map(({ id, name, prerequisites }) => ({
      id, name, spirit: names.get(hexSpirits(prerequisites).find((spirit) => spirit === main || spirit === day.wanderingSpirit) ?? '') ?? '',
    })).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const hexCount = maximumHexes(level);
  const missing = level >= 4 && !day.wanderingSpirit ? "Choose today's wandering spirit."
    : hexCount > day.wanderingHexes.length && hexes.length ? "Choose today's wandering hex." : undefined;
  return {
    level, mainSpirit: spirits.find(({ id }) => id === main), spirits: level >= 4 ? spirits.filter(({ id }) => id !== main) : [],
    hexes, hexCount, day, ...(missing ? { missing } : {}),
  };
}

export type ShamanDayResult = { ok: true; choices: CharacterChoices } | { ok: false; message: string };

/** Saves today's wandering spirit and hexes. A hex that no longer fits the new spirit is dropped. */
export function setShamanDay(catalog: Catalog, choices: CharacterChoices, day: { wanderingSpirit?: string; wanderingHexes?: string[] }): ShamanDayResult {
  const { spirits, main, level, permanent } = context(catalog, choices);
  if (!level || !main) return { ok: false, message: 'Only a Shaman has a wandering spirit.' };
  if (day.wanderingSpirit !== undefined) {
    if (day.wanderingSpirit === main) return { ok: false, message: 'Pick a spirit other than your own.' };
    if (level < 4 || !spirits.some(({ id }) => id === day.wanderingSpirit)) return { ok: false, message: 'Pick one of the shaman spirits.' };
  }
  const hexes = [...new Set(day.wanderingHexes ?? [])];
  if (hexes.length > maximumHexes(level)) {
    return { ok: false, message: `Pick at most ${maximumHexes(level)} wandering hex${maximumHexes(level) === 1 ? '' : 'es'}.` };
  }
  const allowed = new Set(borrowableHexes(catalog, [main, day.wanderingSpirit], permanent).map(({ id }) => id));
  // A hex that belonged to the old wandering spirit goes; one that is unknown to the character is refused.
  const known = new Set(catalog.choiceOptions.filter(({ grantId }) => grantId === 'shaman-hex').map(({ id }) => id));
  if (hexes.some((id) => !known.has(id))) return { ok: false, message: 'Pick one of the hexes of your spirits.' };
  const kept = hexes.filter((id) => allowed.has(id));
  const shaman = { ...(day.wanderingSpirit ? { wanderingSpirit: day.wanderingSpirit } : {}), ...(kept.length ? { wanderingHexes: kept } : {}) };
  const { shaman: _old, ...session } = choices.session ?? emptySession();
  return { ok: true, choices: { ...choices, session: { ...session, ...(Object.keys(shaman).length ? { shaman } : {}) } } };
}

export interface SpiritMagicSpell { spell: Spell; spirit: string; note?: string }

/** The spirit magic spells of the main and the wandering spirit, by spell level 1 to 9. Spells the catalog lacks are skipped. */
export function spiritMagicSpells(catalog: Catalog, mainSpirit: string, wanderingSpirit?: string): Map<number, SpiritMagicSpell[]> {
  const spells = new Map(catalog.spells.map((spell) => [spell.id, spell]));
  const result = new Map<number, SpiritMagicSpell[]>();
  for (const level of Array.from({ length: 9 }, (_, index) => index + 1)) result.set(level, []);
  for (const spirit of [mainSpirit, wanderingSpirit]) {
    if (!spirit) continue;
    for (const row of catalog.spellGrants.shaman[spirit] ?? []) {
      const spell = spells.get(row.spell);
      const list = result.get(row.level);
      if (!spell || !list || list.some((entry) => entry.spell.id === spell.id)) continue;
      list.push({ spell, spirit, ...(row.note ? { note: row.note } : {}) });
    }
  }
  return result;
}
