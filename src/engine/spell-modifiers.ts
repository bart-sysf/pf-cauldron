/** Numbers that rules add to single spells: save DC, caster level, concentration and checks against spell resistance. */
import type { BonusType, Spell, SpellStat } from '../catalog/types';
import { spellModifierText } from './choices';
import { stack, vsText } from './modifiers';
import { arcaneClasses } from './spell-items';

export interface SpellModifier {
  stat: SpellStat;
  value: number;
  bonusType?: BonusType;
  source: string;
  schools?: string[];
  subschools?: string[];
  descriptors?: string[];
  classId?: string;
  arcane?: true;
  defensive?: true;
  vs?: string;
  session?: true;
  /** Single spells the bonus counts for, by id. */
  spells?: string[];
  /** Their names in lower case, for the text. */
  spellNames?: string[];
  /** The bonus comes from a feat, so Spell Perfection counts it again. */
  feat?: true;
}

const fitsClass = (modifier: SpellModifier, classId: string) =>
  (!modifier.classId || modifier.classId === classId) && (!modifier.arcane || arcaneClasses.includes(classId));

export function fitsSpell({ schools, subschools, descriptors, spells }: SpellModifier, spell?: Spell) {
  if (!schools && !subschools && !descriptors && !spells) return true;
  if (!spell) return false;
  return Boolean(spells?.includes(spell.id) || schools?.includes(spell.school) || (spell.subschool && subschools?.includes(spell.subschool))
    || spell.descriptors?.some((descriptor) => descriptors?.includes(descriptor)));
}

const permanent = (mods: readonly SpellModifier[], stat: SpellStat, classId: string) =>
  mods.filter((modifier) => modifier.stat === stat && modifier.vs === undefined && fitsClass(modifier, classId));

export const spellBonus = (mods: readonly SpellModifier[], stat: SpellStat, classId: string, spell?: Spell) =>
  stack(permanent(mods, stat, classId).filter((modifier) => !modifier.defensive && fitsSpell(modifier, spell)));

/** What a class's rules add to one spell's save DC and caster level. */
export const spellNumbers = (mods: readonly SpellModifier[], classId: string, spell?: Spell) =>
  ({ dc: spellBonus(mods, 'dc', classId, spell), casterLevel: spellBonus(mods, 'caster-level', classId, spell) });

/** The caster level of a class: its level plus what applies to every spell of the class, not to single spells or schools. */
export const casterLevelFor = (mods: readonly SpellModifier[], classId: string, level: number) =>
  level + spellBonus(mods, 'caster-level', classId);

export function concentrationFor(mods: readonly SpellModifier[], classId: string, casterLevel: number, modifier: number):
  { value: number; defensive?: number } {
  const all = permanent(mods, 'concentration', classId);
  const base = casterLevel + modifier;
  const value = base + stack(all.filter((entry) => !entry.defensive));
  return all.some((entry) => entry.defensive) ? { value, defensive: base + stack(all) } : { value };
}

export function spellResistanceFor(mods: readonly SpellModifier[], classId: string, casterLevel: number): number | undefined {
  const all = permanent(mods, 'spell-resistance', classId);
  return all.length ? casterLevel + stack(all) : undefined;
}

export const dcNotes = (mods: readonly SpellModifier[], classId: string) =>
  permanent(mods, 'dc', classId).map((modifier) => `${spellModifierText(modifier)} (${modifier.source})`);

const lineStarts: Record<SpellStat, string> = {
  dc: 'Save DC', 'caster-level': 'Caster level', concentration: 'Concentration', 'spell-resistance': 'Spell resistance',
};

/** Bonuses with a condition, such as `Concentration +4 to cast teleportation spells (Dimensional Agility)`. */
export function situationalSpellLines(mods: readonly SpellModifier[], classId: string): string[] {
  const groups = new Map<string, SpellModifier[]>();
  for (const modifier of mods) {
    if (modifier.vs === undefined || !fitsClass(modifier, classId)) continue;
    const key = `${modifier.stat}\u0000${modifier.vs}\u0000${modifier.bonusType ?? ''}`;
    groups.set(key, [...groups.get(key) ?? [], modifier]);
  }
  return [...groups.values()].map((items) => {
    const { stat, vs, bonusType } = items[0]!;
    const value = stack(items);
    const type = bonusType && bonusType !== 'untyped' ? ` ${bonusType.replaceAll('-', ' ')}` : '';
    return `${lineStarts[stat]} ${value >= 0 ? '+' : ''}${value}${type} ${vsText(vs!)} (${[...new Set(items.map(({ source }) => source))].join(', ')})`;
  });
}
