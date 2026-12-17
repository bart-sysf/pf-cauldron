import type { Catalog, Spell } from '../catalog/types';
import { isExtractCaster } from './extracts';

export type SpellItemForm = 'potion' | 'scroll' | 'wand';
export type SpellKind = 'arcane' | 'divine';
export const arcaneClasses = ['bard', 'magus', 'sorcerer', 'witch', 'wizard'];
export const divineClasses = ['cleric', 'druid', 'inquisitor', 'oracle', 'paladin', 'ranger', 'shaman'];
const rates: Record<SpellItemForm, number> = { potion: 5000, scroll: 2500, wand: 75000 };
export const wandCharges = 50;

/** Lowest class level at which a class prepares or knows a spell of this level, as a caster level. At least 1. */
export function minCasterLevel(catalog: Catalog, classId: string, spellLevel: number): number | undefined {
  const progression = catalog.classes.find(({ id }) => id === classId)?.progression;
  const offset = progression?.casting?.casterLevelOffset;
  if (!progression || offset === undefined) return undefined;
  const row = progression.levels.find((entry) => (entry.slots?.[spellLevel] ?? entry.known?.[spellLevel]) != null);
  return row ? Math.max(1, row.level - offset) : undefined;
}

export interface SpellItemBasis { level: number; minCl: number }

/** Lists a spell is on, limited to arcane or divine classes when `kind` is given. */
function listsOf(spell: Spell, kind?: SpellKind) {
  const allowed = kind === 'arcane' ? arcaneClasses : kind === 'divine' ? divineClasses : undefined;
  return Object.entries(spell.levels).filter(([classId]) => !isExtractCaster(classId) && (!allowed || allowed.includes(classId)));
}

/** The kinds a scroll of this spell can be written as. */
export function scrollKinds(spell: Spell): SpellKind[] {
  return (['arcane', 'divine'] as const).filter((kind) => listsOf(spell, kind).length > 0);
}

/** Effective spell level and minimum caster level, or undefined when the spell cannot become this item. */
export function spellItemBasis(catalog: Catalog, spell: Spell, form: SpellItemForm, kind?: SpellKind): SpellItemBasis | undefined {
  const lists = listsOf(spell, kind);
  if (!lists.length) return undefined;
  const level = Math.min(...lists.map(([, spellLevel]) => spellLevel));
  if (form === 'potion' && (!spell.potion || level > 3)) return undefined;
  if (form === 'wand' && level > 4) return undefined;
  const costs = lists.filter(([, spellLevel]) => spellLevel === level)
    .flatMap(([classId]) => minCasterLevel(catalog, classId, level) ?? []);
  if (!costs.length) return undefined;
  return { level, minCl: Math.min(...costs) };
}

/** Copper pieces. A wand with fewer charges costs in proportion. */
export function spellItemPrice(form: SpellItemForm, level: number, casterLevel: number, charges?: number): number {
  const price = Math.floor((level === 0 ? 0.5 : level) * casterLevel * rates[form]);
  return form === 'wand' && charges !== undefined && charges < wandCharges ? Math.floor(price * charges / wandCharges) : price;
}

export interface SpellItemFields { spellId?: string; spellLevel?: number; casterLevel?: number; spellKind?: SpellKind; cursed?: true }

/** Price of one unit of a potion, scroll or wand entry at full charges. */
export function spellItemEntryPrice(catalog: Catalog, form: SpellItemForm, entry: SpellItemFields): number {
  const spell = catalog.spells.find(({ id }) => id === entry.spellId);
  if (!spell || !entry.casterLevel) return 0;
  const level = entry.spellLevel ?? spellItemBasis(catalog, spell, form, form === 'scroll' ? entry.spellKind : undefined)?.level;
  return level === undefined ? 0 : spellItemPrice(form, level, entry.casterLevel);
}

export function spellItemName(catalog: Catalog, form: SpellItemForm, entry: SpellItemFields & { usesLeft?: number }): string {
  const spell = catalog.spells.find(({ id }) => id === entry.spellId);
  const label = form[0]!.toUpperCase() + form.slice(1);
  if (!spell) return label;
  const detail = [...(form === 'scroll' && entry.spellKind ? [entry.spellKind] : []), ...(entry.casterLevel ? [`CL ${entry.casterLevel}`] : []), ...(entry.cursed ? ['cursed'] : [])].join(', ');
  return `${label} of ${spell.name}${detail ? ` (${detail})` : ''}${form === 'wand' && entry.usesLeft === 0 ? ' (empty)' : ''}`;
}
