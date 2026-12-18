import type { AbilityId, Catalog, CharacterClass, Effect, Spell } from '../catalog/types';
import { opposedSpellReason } from './spell-preparation';
import { cureSpellId } from './spell-casting';
import { domainSpellGrants } from './domains';
import { isExtractCaster } from './extracts';
import { spiritMagicSpells } from './shaman';

export interface SpellSlot {
  level: number; base: number | null; bonus: number; extra: number; atWill: boolean; accessible: boolean;
  /** Slots an item adds, such as a Ring of wizardry's doubled base slots, and the item's name. Present only when it adds some. */
  item?: number; itemSource?: string;
}
/** Every slot of a level: base, ability bonus, domain or school, and item slots. */
export const slotTotal = (slot: Pick<SpellSlot, 'base' | 'bonus' | 'extra' | 'item'>) => (slot.base ?? 0) + slot.bonus + slot.extra + (slot.item ?? 0);
/** The slots that are not domain or school slots. */
export const regularSlots = (slot: Pick<SpellSlot, 'base' | 'bonus' | 'item'>) => (slot.base ?? 0) + slot.bonus + (slot.item ?? 0);
export interface OracleSpellContext { curseLevel: number; favoredSpell?: boolean }
type OracleGrantOrigin = 'mystery' | 'curse' | 'cure' | 'inflict';
export type MagusSpellOrigin = 'spell-blending' | 'greater-spell-access';
type SpellLevels = { spellLevels?: Record<string, number> };
/** A spell a feat adds to one class's list, with its level there and the feat's name. */
export interface ListAddition { level: number; origin: string }
const picked = (ids: ReadonlySet<string>, prefix: string) => [...ids].filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length));
/** The level a casting class casts at: its own level plus the levels a prestige class advances. */
export const castingLevel = (classLevel: number, advances: number) => classLevel + advances;
export const spellLevelFor = (spell: Spell, classId: string, casting?: SpellLevels | null) =>
  casting?.spellLevels?.[spell.id] ?? spell.levels[classId];

const friendToAnimals = 'oracle-revelation-nature-friend-to-the-animals';
const symbology = 'oracle-revelation-lore-spontaneous-symbology';
export function oracleLearnableLevel(spell: Spell, features: ReadonlySet<string>) {
  if (features.has(friendToAnimals) && /^summon-nature-s-ally-(i|ii|iii|iv|v|vi|vii|viii|ix)$/.test(spell.id)) {
    return spell.levels.druid;
  }
  return spell.levels.oracle ?? spell.levels.cleric;
}

export function learnableSpellLevel(spell: Spell, classId: string, features: ReadonlySet<string>) {
  return classId === 'oracle' ? oracleLearnableLevel(spell, features) : spellLevelFor(spell, classId);
}

function oracleAutomaticSpells(catalog: Catalog, level: number, max: number, features: ReadonlySet<string>, oracle?: OracleSpellContext) {
  const spells = new Map<string, { level: number; origin: OracleGrantOrigin }>();
  const grant = (id: string, level: number, origin: OracleGrantOrigin) => {
    const prior = spells.get(id);
    if (!prior || level < prior.level) spells.set(id, { level, origin });
  };
  for (const origin of ['mystery', 'curse'] as const) {
    for (const suffix of picked(features, `oracle-${origin}-`)) {
      const id = `oracle-${origin}-${suffix}`;
      for (const row of catalog.spellGrants.oracle[id] ?? []) {
        const effective = row.basis === 'curse' ? oracle?.curseLevel ?? level : level;
        if (row.at <= effective) grant(row.spell, row.level, origin);
      }
    }
  }
  const energy = features.has('oracle-energy-cure') ? 'cure' : features.has('oracle-energy-inflict') ? 'inflict' : undefined;
  if (energy) {
    for (let spellLevel = 1; spellLevel <= max; spellLevel++) {
      const cure = cureSpellId(spellLevel);
      if (cure) grant(energy === 'cure' ? cure : cure.replace('cure-', 'inflict-'), spellLevel, energy);
    }
  }
  return spells;
}

const eligible = (spell: Spell, cls: CharacterClass, max: number, features: ReadonlySet<string>,
  additions?: ReadonlyMap<string, ListAddition>) => {
  const level = learnableSpellLevel(spell, cls.id, features) ?? additions?.get(spell.id)?.level;
  return level !== undefined && level <= max;
};
function rowAt(cls: CharacterClass, level: number) {
  return cls.progression?.levels.filter(row => row.level <= level && row.slots).at(-1);
}
function highestTableLevel(cls: CharacterClass, level: number) {
  return rowAt(cls, level)?.slots?.findLastIndex((slot) => slot !== null) ?? -1;
}

function spellAbilityBonus(score: number, spellLevel: number) {
  const mod = Math.floor((score - 10) / 2);
  return mod >= spellLevel ? Math.floor((mod - spellLevel) / 4) + 1 : 0;
}

export function highestCastableLevel(cls: CharacterClass, level: number, score: number | null) {
  if (score === null || score < 10) return -1;
  const slots = rowAt(cls, level)?.slots ?? [];
  for (let spellLevel = Math.min(slots.length - 1, score - 10); spellLevel > 0; spellLevel--) {
    const base = slots[spellLevel];
    if (base !== null && (base > 0 || spellAbilityBonus(score, spellLevel) > 0)) return spellLevel;
  }
  return cls.progression?.casting?.atWill ? 0 : -1;
}

function bloodlineSpells(catalog: Catalog, level: number, features: ReadonlySet<string>) {
  const removed = new Set(catalog.choiceOptions.flatMap((option) =>
    features.has(option.id) ? option.archetype?.removesBloodlineSpellAt ?? [] : []));
  return picked(features, 'sorcerer-bloodline-').flatMap((bloodline) =>
    Object.entries(catalog.spellGrants.bloodlines[bloodline] ?? {})
      .filter(([at]) => Number(at) <= level && !removed.has(Number(at)))
      .map(([, id]) => id));
}

export function witchPatronSpells(catalog: Catalog, level: number, features: ReadonlySet<string>) {
  const held = [...features];
  const source = held.find((id) => id.startsWith('witch-archetype-') && catalog.spellGrants.witch[id])
    ?? held.find((id) => id.startsWith('witch-patron-'));
  const grants = source ? catalog.spellGrants.witch[source] ?? [] : [];
  return grants.filter((row) => row.at <= level && (!row.choice || features.has(row.choice)));
}

function startingCantrips(catalog: Catalog, classId: string, features: ReadonlySet<string>) {
  const opposition = new Set(classId === 'wizard' ? picked(features, 'wizard-opposition-') : []);
  return catalog.spells.filter((spell) =>
    spellLevelFor(spell, classId) === 0 && (spell.id === 'read-magic' || !opposition.has(spell.school)));
}

/** Spells that owned `spell-list` effects and Fey Spell Versatility picks add to one class's list. */
export function listAdditions(owned: readonly { effect: Effect; source: string }[], classId: string,
  picked?: ReadonlyMap<string, ListAddition>) {
  const result = new Map<string, ListAddition>();
  for (const { effect, source } of owned) {
    if (effect.kind !== 'spell-list' || effect.classId !== classId) continue;
    for (const [spellId, level] of Object.entries(effect.spells)) {
      if (!result.has(spellId)) result.set(spellId, { level, origin: source });
    }
  }
  for (const [spellId, addition] of picked ?? []) if (!result.has(spellId)) result.set(spellId, addition);
  return result;
}

/** Casting-score effects (ARG elemental and fiendish affinities) that apply to one class: any `requires` ID is held. */
export function castingScoreBonus(owned: readonly { effect: Effect }[], classId: string, holds: (id: string) => boolean) {
  return owned.reduce((sum, { effect }) => effect.kind === 'casting-score' && effect.classId === classId
    && effect.requires.some(holds) ? sum + effect.value : sum, 0);
}

/** The casting-score bonus a race's own traits give one class, for paths that run before owned effects are known. */
export function raceCastingBonus(catalog: Catalog, raceId: string | undefined, classId: string, held: ReadonlySet<string>) {
  if (!raceId) return 0;
  const effects = catalog.features.flatMap(({ source, effects: list }) =>
    source.kind === 'race' && source.raceId === raceId ? list.map((effect) => ({ effect })) : []);
  return castingScoreBonus(effects, classId, (id) => held.has(id));
}

/** Extra caster level for a domain-slot spell from an ARG domain affinity (cleric `fire` → `cleric-domain-fire`). */
export function domainSpellBonus(owned: readonly { effect: Effect }[], classId: string, domain: string | undefined) {
  if (!domain) return 0;
  const option = classId === 'druid' ? `druid-bond-${domain}` : `cleric-domain-${domain}`;
  return owned.reduce((sum, { effect }) => effect.kind === 'domain-caster-level' && effect.options.includes(option) ? sum + effect.value : sum, 0);
}

/** The modifier a class casts with: its ability's current score plus any casting-score bonus. */
export function castingModifier(abilities: Record<AbilityId, { score: number | null; modifier: number | null }>,
  casting: { ability: AbilityId; scoreBonus?: number }) {
  const current = abilities[casting.ability];
  if (!casting.scoreBonus || current.score === null) return current.modifier ?? 0;
  return Math.floor((current.score + casting.scoreBonus - 10) / 2);
}

export interface SpiritMagicLevel { level: number; spells: { id: string; spirit: string; note?: string }[] }

function shamanSpiritMagic(catalog: Catalog, featureIds: ReadonlySet<string>, slots: readonly SpellSlot[], wanderingSpirit?: string): SpiritMagicLevel[] {
  const main = catalog.choiceOptions.find(({ id, grantId }) => grantId === 'shaman-spirit' && featureIds.has(id))?.id;
  if (!main) return [];
  const spells = spiritMagicSpells(catalog, main, wanderingSpirit);
  return slots.filter(({ level, accessible }) => level >= 1 && accessible).map(({ level }) => ({
    level, spells: (spells.get(level) ?? []).map(({ spell, spirit, note }) => ({ id: spell.id, spirit, ...(note ? { note } : {}) })),
  }));
}

export function classCasting(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null,
  featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>, oracle?: OracleSpellContext,
  magusOrigins?: ReadonlyMap<string, MagusSpellOrigin>, scoreBonus = 0, additions?: ReadonlyMap<string, ListAddition>,
  featureLevel = level, shaman?: { wanderingSpirit?: string },
  doubled?: ReadonlyMap<number, string>) {
  const progression = characterClass.progression;
  const casting = progression?.casting;
  if (!casting) return undefined;
  const casterLevel = Math.max(0, level < casting.firstLevel ? 0 : level - casting.casterLevelOffset);
  if (casterLevel === 0) return undefined;
  const row = rowAt(characterClass, level);
  const maxLevel = highestTableLevel(characterClass, level);
  const domain = characterClass.id === 'cleric' ? picked(featureIds, 'cleric-domain-').slice(0, 2) : characterClass.id === 'druid' ? picked(featureIds, 'druid-bond-').filter(x => x !== 'companion').slice(0, 1) : [];
  const school = characterClass.id === 'wizard' ? picked(featureIds, 'wizard-school-')[0] : undefined;
  const bonusAbility = score !== null && score >= 10 ? score : null;
  const slots: SpellSlot[] = [];
  for (let spellLevel = 0; spellLevel <= maxLevel; spellLevel++) {
    const base = row?.slots?.[spellLevel] ?? null;
    const atWill = spellLevel === 0 && casting.atWill;
    const canUseLevel = (base !== null || atWill) && bonusAbility !== null && bonusAbility >= 10 + spellLevel;
    const bonus = canUseLevel && spellLevel > 0 ? spellAbilityBonus(bonusAbility, spellLevel) : 0;
    let extra = 0;
    if (canUseLevel && spellLevel > 0) {
      if (domain.length && spellLevel <= 9) extra++;
      if (school && school !== 'universalist' && spellLevel <= 9) extra++;
    }
    const itemName = doubled?.get(spellLevel);
    const item = itemName && base !== null && base > 0 ? base : 0;
    const accessible = canUseLevel && (atWill || (base ?? 0) + bonus + extra + item > 0);
    slots.push({
      level: spellLevel, base, bonus, extra, atWill: atWill && accessible, accessible, ...(item ? { item, itemSource: itemName } : {}),
    });
  }
  const grantedIds = new Set<string>();
  for (const domainId of domain) {
    const grants = domainSpellGrants(catalog, domainId);
    for (let spellLevel = 1; spellLevel <= Math.min(9, maxLevel); spellLevel++) {
      if (!slots[spellLevel]?.accessible) continue;
      for (const { spellId } of grants[spellLevel] ?? []) grantedIds.add(spellId);
    }
  }
  if (characterClass.id === 'sorcerer') {
    for (const spellId of bloodlineSpells(catalog, featureLevel, featureIds)) grantedIds.add(spellId);
  }
  if (casting.mode === 'spellbook') {
    for (const spell of startingCantrips(catalog, characterClass.id, featureIds)) grantedIds.add(spell.id);
  }
  const oracleCasting = characterClass.id === 'oracle' ? {
    spellLevels: {} as Record<string, number>,
    grantOrigins: {} as Record<string, OracleGrantOrigin>,
    learnableLevels: {} as Record<string, number>,
    castOnly: [] as Spell[],
  } : undefined;
  if (oracleCasting) {
    const automatic = oracleAutomaticSpells(catalog, featureLevel, maxLevel, featureIds, oracle);
    for (const spell of catalog.spells) {
      const learnable = oracleLearnableLevel(spell, featureIds);
      if (learnable !== undefined) {
        oracleCasting.learnableLevels[spell.id] = learnable;
        oracleCasting.spellLevels[spell.id] = learnable;
      }
      const grant = automatic.get(spell.id);
      if (grant) {
        oracleCasting.spellLevels[spell.id] = grant.level;
        oracleCasting.grantOrigins[spell.id] = grant.origin;
        grantedIds.add(spell.id);
      } else if (featureIds.has(symbology) && spell.id.startsWith('symbol-of-') && !learnedIds.has(spell.id)) {
        const level = spell.levels.cleric ?? Math.min(...Object.values(spell.levels));
        if (Number.isFinite(level)) {
          oracleCasting.spellLevels[spell.id] = level;
          oracleCasting.castOnly.push(spell);
        }
      }
    }
  }
  const witchCasting = characterClass.id === 'witch' ? { spellLevels: {} as Record<string, number>, patronNotes: {} as Record<string, string> } : undefined;
  if (witchCasting) {
    for (const row of witchPatronSpells(catalog, featureLevel, featureIds)) {
      const spell = catalog.spells.find(({ id }) => id === row.spell);
      if (!spell) continue;
      grantedIds.add(spell.id);
      witchCasting.spellLevels[spell.id] = Math.min(spell.levels.witch ?? row.level, row.level);
      if (row.note) witchCasting.patronNotes[spell.id] = row.note;
    }
  }
  // Spirit magic: one spontaneous slot for every castable spell level, cast from the spirit and wandering spirit lists.
  const spiritMagic = characterClass.id === 'shaman' ? shamanSpiritMagic(catalog, featureIds, slots, shaman?.wanderingSpirit) : undefined;
  const granted = catalog.spells.filter(spell => grantedIds.has(spell.id));
  const magusSpellOrigins: Record<string, MagusSpellOrigin> | undefined = characterClass.id === 'magus' && magusOrigins?.size
    ? Object.fromEntries(magusOrigins) : undefined;
  const borrowed = magusSpellOrigins && Object.fromEntries(catalog.spells.flatMap((spell) =>
    Object.hasOwn(magusSpellOrigins, spell.id) ? [[spell.id, spell.levels.wizard]] : []));
  const learned = catalog.spells.filter(spell => learnedIds.has(spell.id)
    && (magusOrigins?.has(spell.id) || eligible(spell, characterClass, maxLevel, featureIds, additions)));
  // Feat additions never override a level the class already has for the spell.
  const classLevels: Record<string, number> | undefined = oracleCasting?.spellLevels ?? witchCasting?.spellLevels ?? borrowed;
  const added: Record<string, number> = {};
  const listOrigins: Record<string, string> = {};
  for (const spell of catalog.spells) {
    const addition = additions?.get(spell.id);
    if (!addition || classLevels?.[spell.id] !== undefined || spell.levels[characterClass.id] !== undefined) continue;
    added[spell.id] = addition.level;
    listOrigins[spell.id] = addition.origin;
  }
  const hasAdditions = Object.keys(added).length > 0;
  const spellLevels = classLevels || hasAdditions ? { ...classLevels, ...added } : undefined;
  return {
    casterLevel, ability: casting.ability as AbilityId, slots, learned, granted, ...oracleCasting, ...witchCasting, ...(spiritMagic ? { spiritMagic } : {}),
    ...(borrowed ? { magusSpellOrigins } : {}),
    ...(spellLevels ? { spellLevels } : {}),
    ...(hasAdditions ? { listOrigins } : {}),
    ...(scoreBonus ? { scoreBonus } : {}),
  };
}

export function spellChoices(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null,
  featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>, oracle?: OracleSpellContext,
  paid: ReadonlySet<string> = new Set(), featureLevel = level) {
  const casting = characterClass.progression?.casting;
  if (!casting || level < casting.firstLevel) return [];
  const row = rowAt(characterClass, level);
  const max = highestCastableLevel(characterClass, level, score);
  const ids = new Set(learnedIds);
  if (characterClass.id === 'oracle') {
    for (const id of oracleAutomaticSpells(catalog, featureLevel, highestTableLevel(characterClass, level), featureIds, oracle).keys()) ids.add(id);
  }
  if (characterClass.id === 'witch') {
    for (const { spell } of witchPatronSpells(catalog, featureLevel, featureIds)) ids.add(spell);
  }
  if (characterClass.id === 'sorcerer') for (const id of bloodlineSpells(catalog, featureLevel, featureIds)) ids.add(id);
  if (casting.mode === 'spellbook') for (const spell of startingCantrips(catalog, characterClass.id, featureIds)) ids.add(spell.id);
  const result: { id: string; name: string; count: number; spellIds: string[]; optional?: boolean }[] = [];
  const add = (spellLevel: number, count: number) => {
    const spellIds = catalog.spells.filter(spell =>
      learnableSpellLevel(spell, characterClass.id, featureIds) === spellLevel && !ids.has(spell.id) && !paid.has(spell.id)).map(spell => spell.id);
    const allowance = Math.min(count, spellIds.length);
    if (allowance > 0) result.push({ id: `spells:${characterClass.id}:${level}:${spellLevel}`, name: spellLevel === 0 ? 'Cantrips' : `Level ${spellLevel} ${isExtractCaster(characterClass.id) ? 'formulae' : 'spells'}`, count: allowance, spellIds });
  };
  if (casting.mode === 'known') {
    for (let sl = 0; sl <= max; sl++) {
      const before = level > 1 ? characterClass.progression!.levels.find(x => x.level === level - 1)?.known?.[sl] ?? 0 : 0;
      const gained = Math.max(0, (row?.known?.[sl] ?? before) - before);
      if (gained) add(sl, gained);
    }
  } else if (casting.mode === 'spellbook') {
    if (level === 1 && (characterClass.id === 'wizard' || max >= 1)) {
      add(1, (isExtractCaster(characterClass.id) ? 2 : 3) + Math.max(0, Math.floor(((score ?? 10) - 10) / 2)));
    } else if (level > 1) {
      const spellIds = catalog.spells.filter((spell) =>
        eligible(spell, characterClass, max, featureIds) && !ids.has(spell.id) && !paid.has(spell.id)).map(({ id }) => id);
      if (spellIds.length > 0) result.push({
        id: `spells:${characterClass.id}:${level}:book`, name: characterClass.id === 'witch' ? 'Familiar spell additions' : isExtractCaster(characterClass.id) ? 'Formula additions' : 'Spellbook additions', count: Math.min(isExtractCaster(characterClass.id) ? 1 : 2, spellIds.length), spellIds, optional: characterClass.id === 'witch',
      });
    }
  }
  if (characterClass.id === 'sorcerer' && featureIds.has('sorcerer-bloodline-arcane') && [9, 13, 17].includes(featureLevel)) {
    const spellIds = catalog.spells.filter((spell) => eligible(spell, characterClass, max, featureIds) && !ids.has(spell.id)).map(({ id }) => id);
    if (spellIds.length > 0) result.push({
      id: `spells:sorcerer:${featureLevel}:new-arcana`, name: 'New Arcana', count: 1, spellIds,
    });
  }
  if (characterClass.id === 'oracle' && oracle?.favoredSpell) {
    const spellIds = catalog.spells.filter((spell) => eligible(spell, characterClass, max - 1, featureIds) && !ids.has(spell.id)).map(({ id }) => id);
    if (spellIds.length) result.push({ id: `spells:oracle:${featureLevel}:favored`, name: 'Favored class spell', count: 1, spellIds });
  }
  return result;
}

export function spellReplacement(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null, featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>, previousId: string,
  alignment?: { alignment?: string; deityAlignment?: string }, oracle?: OracleSpellContext) {
  const cls = characterClass.id;
  const eligibleLevels: Record<string, number[]> = { bard: [5, 8, 11, 14, 17, 20], inquisitor: [5, 8, 11, 14, 17, 20], sorcerer: [4, 6, 8, 10, 12, 14, 16, 18, 20] };
  if (cls === 'oracle' ? level < 4 || level % 2 !== 0 : !eligibleLevels[cls]?.includes(level)) return [];
  const prior = catalog.spells.find(s => s.id === previousId);
  if (!prior || !learnedIds.has(previousId)) return [];
  const highest = highestCastableLevel(characterClass, level, score);
  const granted = new Set(cls === 'sorcerer' ? bloodlineSpells(catalog, level, featureIds) : []);
  if (cls === 'oracle') {
    for (const id of oracleAutomaticSpells(catalog, level, highestTableLevel(characterClass, level), featureIds, oracle).keys()) granted.add(id);
  }
  if (granted.has(previousId)) return [];
  const oldLevel = learnableSpellLevel(prior, cls, featureIds);
  if (oldLevel === undefined || ((cls === 'bard' || cls === 'inquisitor') && oldLevel >= highest)) return [];
  return catalog.spells.filter(s => learnableSpellLevel(s, cls, featureIds) === oldLevel && eligible(s, characterClass, highest, featureIds)
    && !learnedIds.has(s.id) && !granted.has(s.id)
    && (!alignment || !opposedSpellReason(s, alignment.alignment, alignment.deityAlignment))).map(s => s.id);
}
