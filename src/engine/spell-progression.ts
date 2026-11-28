import type { AbilityId, Catalog, CharacterClass, Spell } from '../catalog/types';
import { opposedSpellReason } from './spell-preparation';

export interface SpellSlot { level: number; base: number | null; bonus: number; extra: number; atWill: boolean; accessible: boolean }
const picked = (ids: ReadonlySet<string>, prefix: string) => [...ids].filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length));
const spellLevelFor = (spell: Spell, classId: string) => spell.levels[classId];
const eligible = (spell: Spell, cls: CharacterClass, max: number) => {
  const level = spellLevelFor(spell, cls.id);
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

function highestCastableLevel(cls: CharacterClass, level: number, score: number | null) {
  if (score === null || score < 10) return -1;
  const slots = rowAt(cls, level)?.slots ?? [];
  for (let spellLevel = Math.min(slots.length - 1, score - 10); spellLevel > 0; spellLevel--) {
    const base = slots[spellLevel];
    if (base !== null && (base > 0 || spellAbilityBonus(score, spellLevel) > 0)) return spellLevel;
  }
  return cls.progression?.casting?.atWill ? 0 : -1;
}

function bloodlineSpells(catalog: Catalog, level: number, features: ReadonlySet<string>) {
  return picked(features, 'sorcerer-bloodline-').flatMap((bloodline) =>
    Object.entries(catalog.spellGrants.bloodlines[bloodline] ?? {})
      .filter(([at]) => Number(at) <= level)
      .map(([, id]) => id));
}

function startingCantrips(catalog: Catalog, classId: string, features: ReadonlySet<string>) {
  const opposition = new Set(picked(features, 'wizard-opposition-'));
  return catalog.spells.filter((spell) =>
    spellLevelFor(spell, classId) === 0 && (spell.id === 'read-magic' || !opposition.has(spell.school)));
}

export function classCasting(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null, featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>) {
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
    const accessible = canUseLevel && (atWill || (base ?? 0) + bonus + extra > 0);
    slots.push({ level: spellLevel, base, bonus, extra, atWill: atWill && accessible, accessible });
  }
  const grantedIds = new Set<string>();
  for (const domainId of domain) {
    for (let spellLevel = 1; spellLevel <= Math.min(9, maxLevel); spellLevel++) {
      if (!slots[spellLevel]?.accessible) continue;
      const spellId = catalog.spellGrants.domains[domainId]?.[String(spellLevel)];
      if (spellId) grantedIds.add(spellId);
    }
  }
  if (characterClass.id === 'sorcerer') {
    for (const spellId of bloodlineSpells(catalog, level, featureIds)) grantedIds.add(spellId);
  }
  if (casting.mode === 'spellbook') {
    for (const spell of startingCantrips(catalog, characterClass.id, featureIds)) grantedIds.add(spell.id);
  }
  const granted = catalog.spells.filter(spell => grantedIds.has(spell.id));
  const learned = catalog.spells.filter(spell => learnedIds.has(spell.id) && eligible(spell, characterClass, maxLevel));
  return { casterLevel, ability: casting.ability as AbilityId, slots, learned, granted };
}

export function spellChoices(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null, featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>) {
  const casting = characterClass.progression?.casting;
  if (!casting || level < casting.firstLevel) return [];
  const row = rowAt(characterClass, level);
  const max = highestCastableLevel(characterClass, level, score);
  const ids = new Set(learnedIds);
  if (characterClass.id === 'sorcerer') for (const id of bloodlineSpells(catalog, level, featureIds)) ids.add(id);
  if (casting.mode === 'spellbook') for (const spell of startingCantrips(catalog, characterClass.id, featureIds)) ids.add(spell.id);
  const result: { id: string; name: string; count: number; spellIds: string[]; optional?: boolean }[] = [];
  const add = (spellLevel: number, count: number) => {
    const spellIds = catalog.spells.filter(spell => spellLevelFor(spell, characterClass.id) === spellLevel && !ids.has(spell.id)).map(spell => spell.id);
    const allowance = Math.min(count, spellIds.length);
    if (allowance > 0) result.push({ id: `spells:${characterClass.id}:${level}:${spellLevel}`, name: spellLevel === 0 ? 'Cantrips' : `Level ${spellLevel} spells`, count: allowance, spellIds });
  };
  if (casting.mode === 'known') {
    for (let sl = 0; sl <= max; sl++) {
      const before = level > 1 ? characterClass.progression!.levels.find(x => x.level === level - 1)?.known?.[sl] ?? 0 : 0;
      const gained = Math.max(0, (row?.known?.[sl] ?? before) - before);
      if (gained) add(sl, gained);
    }
  } else if (casting.mode === 'spellbook') {
    if (level === 1) {
      add(1, 3 + Math.max(0, Math.floor(((score ?? 10) - 10) / 2)));
    } else {
      const spellIds = catalog.spells.filter((spell) => eligible(spell, characterClass, max) && !ids.has(spell.id)).map(({ id }) => id);
      if (spellIds.length > 0) result.push({
        id: `spells:${characterClass.id}:${level}:book`, name: 'Spellbook additions', count: Math.min(2, spellIds.length), spellIds,
      });
    }
  }
  if (characterClass.id === 'sorcerer' && featureIds.has('sorcerer-bloodline-arcane') && [9, 13, 17].includes(level)) {
    const spellIds = catalog.spells.filter((spell) => eligible(spell, characterClass, max) && !ids.has(spell.id)).map(({ id }) => id);
    if (spellIds.length > 0) result.push({
      id: `spells:sorcerer:${level}:new-arcana`, name: 'New Arcana', count: 1, spellIds,
    });
  }
  return result;
}

export function spellReplacement(catalog: Catalog, characterClass: CharacterClass, level: number, score: number | null, featureIds: ReadonlySet<string>, learnedIds: ReadonlySet<string>, previousId: string,
  alignment?: { alignment?: string; deityAlignment?: string }) {
  const cls = characterClass.id;
  const eligibleLevels: Record<string, number[]> = { bard: [5, 8, 11, 14, 17, 20], inquisitor: [5, 8, 11, 14, 17, 20], sorcerer: [4, 6, 8, 10, 12, 14, 16, 18, 20] };
  if (!eligibleLevels[cls]?.includes(level)) return [];
  const prior = catalog.spells.find(s => s.id === previousId);
  if (!prior || !learnedIds.has(previousId)) return [];
  const highest = highestCastableLevel(characterClass, level, score);
  const granted = new Set(cls === 'sorcerer' ? bloodlineSpells(catalog, level, featureIds) : []);
  if (granted.has(previousId)) return [];
  const oldLevel = prior.levels[cls];
  if (oldLevel === undefined || ((cls === 'bard' || cls === 'inquisitor') && oldLevel >= highest)) return [];
  return catalog.spells.filter(s => s.levels[cls] === oldLevel && eligible(s, characterClass, highest)
    && !learnedIds.has(s.id) && !granted.has(s.id)
    && (!alignment || !opposedSpellReason(s, alignment.alignment, alignment.deityAlignment))).map(s => s.id);
}
