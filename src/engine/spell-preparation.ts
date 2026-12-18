import { turnedOffExpansionSpell, turnedOffMessage } from '../catalog/character-catalog';
import { abilityNames, type AbilityId, type Catalog, type CharacterClass, type Spell } from '../catalog/types';
import type { CharacterChoices, PreparedSpell, SavedPreparation } from './character';
import { spellbookIds } from './inventory';
import type { CharacterIssue } from './choices';
import { castingModifier, regularSlots, spellLevelFor, type classCasting } from './spell-progression';
import { domainSpellGrants } from './domains';
import { isExtractCaster } from './extracts';

export type SlotKind = PreparedSpell['slot'];
/** Prepared spells, saved sets and the based-on id of one class. */
export interface ClassSpells { prepared: PreparedSpell[]; saved: SavedPreparation[]; basedOn?: string }

export interface PrepContext {
  catalog: Catalog;
  characterClass: CharacterClass;
  casting: NonNullable<ReturnType<typeof classCasting>>;
  classLevel: number;
  /** The score that decides spell levels and bonus spells. */
  abilityScore: number | null;
  /** The current modifier for save DCs, with temporary boosts and damage; follows `abilityScore` when absent. */
  saveModifier?: number | null;
  /** Owned feature ids (cleric-domain-*, druid-bond-*, wizard-school-*, wizard-opposition-*, cleric-channel-*). */
  features: ReadonlySet<string>;
  /** Owned feat ids. */
  feats: ReadonlySet<string>;
  /** Alignment as saved, for example `Neutral Good`. */
  alignment: string;
  deityName?: string;
  deityAlignment?: string;
  /** Permanent spellbook contents. */
  spellbook?: ReadonlySet<string>;
  knowledge?: ReadonlySet<string>;
  missingFamiliar?: boolean;
}
export interface LevelSlots { level: number; regular: number; domain: 0 | 1; school: 0 | 1; dc: number | null }
export type Availability = { ok: true; note?: string } | { ok: false; reason: string };
export type Target = { level: number; slot: SlotKind };
export interface PrepareOptions { metamagic?: string[]; heightenTo?: number; infused?: true; combinedFormulaId?: string }
export type PrepareResult = { ok: true; prepared: PreparedSpell[] } | { ok: false; message: string };

const spellById = new WeakMap<Catalog, Map<string, Spell>>();
export function findSpell(catalog: Catalog, id: string): Spell | undefined {
  let map = spellById.get(catalog);
  if (!map) spellById.set(catalog, map = new Map(catalog.spells.map((spell) => [spell.id, spell])));
  return map.get(id);
}
const withPrefix = (ids: ReadonlySet<string>, prefix: string) =>
  [...ids].filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));

/** Held domain ids in pick order: two for a cleric, the nature bond domain for a druid. */
export function heldDomains(ctx: PrepContext): string[] {
  if (ctx.characterClass.id === 'cleric') return withPrefix(ctx.features, 'cleric-domain-').slice(0, 2);
  if (ctx.characterClass.id === 'druid') return withPrefix(ctx.features, 'druid-bond-').filter((id) => id !== 'companion').slice(0, 1);
  return [];
}
export function domainName(catalog: Catalog, domain: string): string {
  const option = catalog.choiceOptions.find(({ id }) => id === `cleric-domain-${domain}` || id === `druid-bond-${domain}`);
  const name = option?.name.replace(/ domain$/i, '') ?? domain;
  return name.charAt(0).toUpperCase() + name.slice(1);
}
export const wizardSchool = (ctx: PrepContext) =>
  ctx.characterClass.id === 'wizard' ? withPrefix(ctx.features, 'wizard-school-')[0] : undefined;
const oppositionSchools = (ctx: PrepContext) =>
  ctx.characterClass.id === 'wizard' ? withPrefix(ctx.features, 'wizard-opposition-') : [];
export const isOpposition = (spell: Spell, ctx: PrepContext) => oppositionSchools(ctx).includes(spell.school);

export function domainSpellMatches(spellId: string, ctx: PrepContext, domainKey?: string) {
  return heldDomains(ctx).filter((domain) => !domainKey || domainKey === domain).flatMap((domain) =>
    Object.entries(domainSpellGrants(ctx.catalog, domain)).flatMap(([level, rows]) => {
      const row = rows.find((entry) => entry.spellId === spellId);
      return row ? [{ level: Number(level), domain, note: row.note }] : [];
    }));
}

function domainLevel(spellId: string, ctx: PrepContext, level?: number) {
  const matches = domainSpellMatches(spellId, ctx);
  return matches.find((grant) => grant.level === level) ?? matches[0];
}

function domainPreparation(spellId: string, ctx: PrepContext, slotLevel: number, options: PrepareOptions, domain?: string) {
  return domainSpellMatches(spellId, ctx, domain).find(({ level }) => {
    const effective = effectiveLevel(level, options, ctx);
    return effective.ok && effective.level === slotLevel;
  });
}
const modifier = (score: number | null) => score === null ? null : Math.floor((score - 10) / 2);

/** The ability modifier in a class's spell save DCs. */
export const dcModifier = (ctx: PrepContext) => ctx.saveModifier === undefined ? modifier(ctx.abilityScore) : ctx.saveModifier;

export function preparationSlots(ctx: PrepContext): LevelSlots[] {
  const mod = dcModifier(ctx);
  const domains = heldDomains(ctx).length > 0;
  const school = wizardSchool(ctx);
  return ctx.casting.slots.filter((slot) => slot.accessible).map((slot) => ({
    level: slot.level,
    regular: regularSlots(slot),
    domain: domains && slot.level >= 1 && slot.extra > 0 ? 1 : 0,
    school: school && school !== 'universalist' && slot.level >= 1 && slot.extra > 0 ? 1 : 0,
    dc: mod === null ? null : 10 + slot.level + mod,
  }));
}
const capacity = (row: LevelSlots | undefined, kind: SlotKind) => row ? row[kind] : 0;

const opposed: Record<string, { component: string; word: string }> = {
  chaotic: { component: 'lawful', word: 'lawful' },
  lawful: { component: 'chaotic', word: 'chaotic' },
  good: { component: 'evil', word: 'evil' },
  evil: { component: 'good', word: 'good' },
};
/** Alignment components named in a full alignment (`Neutral Good`) or its short form (`NG`). */
function components(alignment: string | undefined): Set<string> {
  const found = new Set<string>();
  const text = (alignment ?? '').trim();
  const short = /^([LNC])([GNE])$/i.exec(text);
  if (short) {
    const [, law, moral] = short;
    if (law.toUpperCase() === 'L') found.add('lawful');
    if (law.toUpperCase() === 'C') found.add('chaotic');
    if (moral.toUpperCase() === 'G') found.add('good');
    if (moral.toUpperCase() === 'E') found.add('evil');
    return found;
  }
  for (const word of ['lawful', 'chaotic', 'good', 'evil']) if (text.toLowerCase().includes(word)) found.add(word);
  return found;
}
export const alignedCasters = ['cleric', 'druid', 'inquisitor'];

export function opposedSpellReason(spell: Spell, alignment?: string, deityAlignment?: string, deityName?: string): string | undefined {
  const own = components(alignment);
  const deity = components(deityAlignment);
  for (const descriptor of spell.descriptors) {
    const opposite = opposed[descriptor];
    if (!opposite) continue;
    if (own.has(opposite.component)) return `${capitalize(descriptor)} spell: your alignment is ${opposite.word}`;
    if (deity.has(opposite.component)) return `${capitalize(descriptor)} spell: ${deityName ?? 'your deity'} is ${opposite.word}`;
  }
}

/** A plain copy that also works on Vue's reactive proxies. */
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The level a class casts the spell at in a slot of this kind. */
export function preparationLevel(spell: Spell, ctx: PrepContext, slot: SlotKind): number | undefined {
  const listed = spellLevelFor(spell, ctx.characterClass.id, ctx.casting);
  const granted = domainLevel(spell.id, ctx)?.level;
  if (slot === 'domain') return granted ?? listed;
  return listed ?? granted;
}

export function spellAvailability(spell: Spell, ctx: PrepContext, target: Target): Availability {
  const classId = ctx.characterClass.id;
  if (isExtractCaster(classId) && spell.components?.foci?.length) return { ok: false, reason: 'Extracts cannot supply a mandatory non-divine focus.' };
  const granted = domainLevel(spell.id, ctx, target.slot === 'domain' ? target.level : undefined);
  const level = target.slot === 'domain' ? granted?.level ?? preparationLevel(spell, ctx, target.slot) : preparationLevel(spell, ctx, target.slot);
  if (alignedCasters.includes(classId)) {
    const reason = opposedSpellReason(spell, ctx.alignment, ctx.deityAlignment, ctx.deityName);
    if (reason) return { ok: false, reason };
  }
  if (level !== undefined) {
    if (ctx.abilityScore === null || ctx.abilityScore < 10 + level) {
      return { ok: false, reason: `Needs ${abilityNames[ctx.casting.ability]} ${10 + level} for level ${level} spells` };
    }
    const highest = Math.max(-1, ...ctx.casting.slots.filter((slot) => slot.accessible).map((slot) => slot.level));
    if (level > highest) {
      const row = ctx.characterClass.progression?.levels.find((candidate) => candidate.slots?.[level] != null);
      const name = ctx.characterClass.name.toLowerCase();
      return { ok: false, reason: row ? `Level ${level} spells from ${name} level ${row.level}` : `Level ${level} spells aren't available to a ${name}` };
    }
  }
  if (ctx.missingFamiliar) return { ok: false, reason: 'Choose a familiar before preparing Witch spells' };
  if (ctx.characterClass.progression?.casting?.mode === 'spellbook' && ctx.spellbook
    && (classId !== 'wizard' || spell.id !== 'read-magic') && !ctx.spellbook.has(spell.id) && !ctx.knowledge?.has(spell.id)) {
    return { ok: false, reason: classId === 'witch' ? 'Not in your familiar’s spells' : 'Not in your spellbook' };
  }
  const onList = spellLevelFor(spell, classId, ctx.casting) !== undefined;
  if (!onList && granted && target.slot !== 'domain') {
    return { ok: false, reason: `${domainName(ctx.catalog, granted.domain)} domain spell: domain slot only` };
  }
  if (target.slot === 'school') {
    const school = wizardSchool(ctx);
    if (!school || spell.school !== school) return { ok: false, reason: `Not ${/^[aeiou]/.test(school ?? 'x') ? 'an' : 'a'} ${school ?? 'specialty school'} spell` };
  }
  if (target.slot === 'domain' && !granted) return { ok: false, reason: 'Not a domain spell' };
  const disabled = !onList && turnedOffExpansionSpell(ctx.catalog, spell.id, 'Remove it from your prepared spells', classId);
  if (disabled) return { ok: false, reason: disabled.message };
  if (!onList && !granted) return { ok: false, reason: `Not on the ${ctx.characterClass.name.toLowerCase()} spell list` };
  if (ctx.knowledge?.has(spell.id) && !ctx.spellbook?.has(spell.id)) return { ok: true, note: 'Knowledge Pool · temporary' };
  if (target.slot === 'regular' && isOpposition(spell, ctx)) return { ok: true, note: 'Opposition school · uses 2 slots' };
  const origin = target.slot === 'domain' ? undefined : ctx.casting.listOrigins?.[spell.id];
  if (origin) return { ok: true, note: origin };
  return { ok: true, ...(target.slot === 'domain' && granted?.note ? { note: granted.note } : {}) };
}

/** Slot levels each metamagic feat adds, or `heighten` for a chosen level. */
function metamagicOf(ctx: PrepContext, id: string) {
  return ctx.catalog.feats.find((feat) => feat.id === id)?.metamagic;
}
const tags: Record<string, string> = {
  'empower-spell': 'Empowered', 'enlarge-spell': 'Enlarged', 'extend-spell': 'Extended', 'heighten-spell': 'Heightened',
  'maximize-spell': 'Maximized', 'piercing-spell': 'Piercing', 'quicken-spell': 'Quickened', 'silent-spell': 'Silent', 'still-spell': 'Still', 'widen-spell': 'Widened',
};
export const metamagicTag = (featId: string) => tags[featId] ?? featId;

/** Slot level of a spell with metamagic applied, or a message when the combination isn't valid. */
export function effectiveLevel(spellLevel: number, options: PrepareOptions, ctx: PrepContext): { ok: true; level: number } | { ok: false; message: string } {
  let level = spellLevel;
  const chosen = options.metamagic ?? [];
  if (isExtractCaster(ctx.characterClass.id) && chosen.length) return { ok: false, message: 'Extracts cannot use metamagic.' };
  if (options.infused || options.combinedFormulaId) {
    if (!isExtractCaster(ctx.characterClass.id)) return { ok: false, message: 'Only extracts can be combined or infused.' };
    if (options.infused && !ctx.features.has('alchemist-discovery-infusion')) return { ok: false, message: 'Infusion is unavailable.' };
    if (options.combinedFormulaId) {
      if (!ctx.features.has('alchemist-discovery-combine-extracts')) return { ok: false, message: 'Combine Extracts is unavailable.' };
      const other = findSpell(ctx.catalog, options.combinedFormulaId);
      const otherLevel = other?.levels[ctx.characterClass.id];
      if (!other || otherLevel === undefined || !spellAvailability(other, ctx, { level: otherLevel, slot: 'regular' }).ok) return { ok: false, message: 'The second formula must be known and mixable.' };
      if (options.infused && other.id === 'universal-formula') return { ok: false, message: 'Universal Formula cannot be infused.' };
      level = Math.max(level, otherLevel) + 2;
    }
  }
  if (new Set(chosen).size !== chosen.length) return { ok: false, message: 'Pick each metamagic feat once.' };
  for (const id of chosen) {
    const adjustment = metamagicOf(ctx, id);
    const name = ctx.catalog.feats.find((feat) => feat.id === id)?.name ?? id;
    if (adjustment === undefined) return { ok: false, message: `${name} isn't a metamagic feat.` };
    if (!ctx.feats.has(id)) return { ok: false, message: `You don't have ${name}.` };
    if (adjustment === 'heighten') {
      if (!options.heightenTo || options.heightenTo <= spellLevel || options.heightenTo > 9) {
        return { ok: false, message: `Choose a level above ${spellLevel} for Heighten Spell.` };
      }
      level = options.heightenTo + (level - spellLevel);
    } else level += adjustment;
  }
  if (level > 9) return { ok: false, message: 'That would need a level above 9 slot.' };
  return { ok: true, level };
}

const count = (prepared: PreparedSpell[], kind: SlotKind, level: number) =>
  prepared.filter((entry) => entry.slot === kind && entry.slotLevel === level).length;

export function prepare(prepared: PreparedSpell[], spellId: string, target: Target, options: PrepareOptions, ctx: PrepContext): PrepareResult {
  const spell = findSpell(ctx.catalog, spellId);
  if (!spell) return { ok: false, message: 'Unknown spell.' };
  const availability = spellAvailability(spell, ctx, target);
  if (!availability.ok) return { ok: false, message: availability.reason };
  const grant = target.slot === 'domain' ? domainPreparation(spellId, ctx, target.level, options) : undefined;
  const spellLevel = grant?.level ?? preparationLevel(spell, ctx, target.slot) ?? 0;
  if (isExtractCaster(ctx.characterClass.id) && (target.slot !== 'regular' || (options.infused && spellId === 'universal-formula'))) {
    return { ok: false, message: 'Extracts need regular slots; Universal Formula cannot be infused.' };
  }
  const effective = effectiveLevel(spellLevel, options, ctx);
  if (!effective.ok) return effective;
  if (effective.level !== target.level) return { ok: false, message: `That fills a level ${effective.level} slot.` };
  const metamagic = options.metamagic?.length ? options.metamagic : undefined;
  if (spellLevel === 0 && metamagic && target.level < 1) return { ok: false, message: 'Metamagic needs a level 1 or higher slot.' };
  const row = preparationSlots(ctx).find((candidate) => candidate.level === target.level);
  const free = capacity(row, target.slot) - count(prepared, target.slot, target.level);
  const needed = target.slot === 'regular' && isOpposition(spell, ctx) ? 2 : 1;
  if (free < needed) return { ok: false, message: `No free level ${target.level} slot${needed > 1 && free === 1 ? 's' : ''}` };
  const domain = grant?.domain;
  const entry: PreparedSpell = {
    slotLevel: target.level, spellId, slot: target.slot,
    ...(options.infused ? { infused: true as const } : {}),
    ...(options.combinedFormulaId ? { combinedFormulaId: options.combinedFormulaId } : {}),
    ...(ctx.knowledge?.has(spellId) && !ctx.spellbook?.has(spellId) ? { knowledgePool: true as const } : {}),
    ...(domain ? { domain } : {}),
    ...(metamagic ? { metamagic: [...metamagic] } : {}),
    ...(metamagic && options.metamagic?.includes('heighten-spell') && options.heightenTo ? { heightenTo: options.heightenTo } : {}),
  };
  return { ok: true, prepared: [...prepared, ...Array.from({ length: needed }, () => ({ ...entry }))] };
}

/**
 * Replaces the prepared entry at `index` (and the twin of an opposition spell) with `spellId` in the same slot.
 * The new entry takes the old position so the board row stays where it was; `index` is where it now sits.
 */
export function replaceAt(prepared: PreparedSpell[], index: number, spellId: string, options: PrepareOptions, ctx: PrepContext):
  { ok: true; prepared: PreparedSpell[]; index: number } | { ok: false; message: string } {
  const old = prepared[index];
  if (!old) return { ok: false, message: 'That slot is empty.' };
  const drop = new Set([index]);
  const oldSpell = findSpell(ctx.catalog, old.spellId);
  if (old.slot === 'regular' && oldSpell && isOpposition(oldSpell, ctx)) {
    const twin = prepared.findIndex((other, at) => at !== index && other.slot === 'regular'
      && other.slotLevel === old.slotLevel && other.spellId === old.spellId);
    if (twin >= 0) drop.add(twin);
  }
  const remaining = prepared.filter((_, at) => !drop.has(at));
  const result = prepare(remaining, spellId, { level: old.slotLevel, slot: old.slot }, options, ctx);
  if (!result.ok) return result;
  const added = result.prepared.slice(remaining.length);
  const at = index - [...drop].filter((dropped) => dropped < index).length;
  return { ok: true, prepared: [...remaining.slice(0, at), ...added, ...remaining.slice(at)], index: at };
}

export function fillDomainSlots(prepared: PreparedSpell[], ctx: PrepContext): PreparedSpell[] {
  const domains = heldDomains(ctx);
  if (!domains.length) return prepared;
  const added: PreparedSpell[] = [];
  for (const row of preparationSlots(ctx)) {
    if (!row.domain || count(prepared, 'domain', row.level) > 0) continue;
    const entry = firstDomainSpell(domains, row.level, ctx);
    if (entry) added.push(entry);
  }
  return added.length ? [...prepared, ...added] : prepared;
}
export function toggleDomain(prepared: PreparedSpell[], level: number, ctx: PrepContext): PreparedSpell[] {
  const domains = heldDomains(ctx);
  if (domains.length < 2) return prepared;
  const index = prepared.findIndex((entry) => entry.slot === 'domain' && entry.slotLevel === level);
  if (index < 0) return prepared;
  const current = domains.indexOf(prepared[index].domain ?? '');
  const other = [...domains.slice(current + 1), ...domains.slice(0, Math.max(0, current))];
  const next = firstDomainSpell(other, level, ctx);
  return next ? prepared.map((entry, at) => at === index ? next : entry) : prepared;
}

function firstDomainSpell(domains: string[], level: number, ctx: PrepContext): PreparedSpell | undefined {
  for (const domain of domains) {
    for (const { spellId } of domainSpellGrants(ctx.catalog, domain)[level] ?? []) {
      const spell = findSpell(ctx.catalog, spellId);
      if (spell && spellAvailability(spell, ctx, { level, slot: 'domain' }).ok) return { slotLevel: level, spellId, slot: 'domain', domain };
    }
  }
}

export type SpontaneousKind = 'positive' | 'negative' | 'summon' | 'unchosen' | 'none';
export function spontaneousKind(ctx: PrepContext): SpontaneousKind {
  if (ctx.characterClass.id === 'druid') return 'summon';
  if (ctx.characterClass.id !== 'cleric') return 'none';
  if (ctx.features.has('cleric-channel-positive')) return 'positive';
  if (ctx.features.has('cleric-channel-negative')) return 'negative';
  return 'unchosen';
}
export function spontaneousSpell(level: number, ctx: PrepContext): Spell | undefined {
  const kind = spontaneousKind(ctx);
  const prefix = kind === 'positive' ? 'Cure ' : kind === 'negative' ? 'Inflict ' : kind === 'summon' ? "Summon Nature's Ally" : undefined;
  if (!prefix) return undefined;
  const classId = ctx.characterClass.id;
  let best: Spell | undefined;
  for (const spell of ctx.catalog.spells) {
    const spellLevel = spell.levels[classId];
    if (spellLevel === undefined || spellLevel > level || !spell.name.startsWith(prefix)) continue;
    if (!best || spellLevel > best.levels[classId]) best = spell;
  }
  return best;
}

export function fillEmpty(prepared: PreparedSpell[], favorites: string[], ctx: PrepContext): { prepared: PreparedSpell[]; filled: number; open: number } {
  let result = fillDomainSlots(prepared, ctx);
  let filled = result.length - prepared.length;
  const named = favorites.map((id) => findSpell(ctx.catalog, id)).filter((spell): spell is Spell => spell !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const row of preparationSlots(ctx)) {
    for (const spell of named) {
      if (capacity(row, 'regular') - count(result, 'regular', row.level) <= 0) break;
      if (preparationLevel(spell, ctx, 'regular') !== row.level) continue;
      if (result.some((entry) => entry.slotLevel === row.level && entry.spellId === spell.id)) continue;
      const next = prepare(result, spell.id, { level: row.level, slot: 'regular' }, {}, ctx);
      if (!next.ok) continue;
      filled += next.prepared.length - result.length;
      result = next.prepared;
    }
  }
  const open = preparationSlots(ctx).reduce((total, row) => total + Math.max(0, row.regular - count(result, 'regular', row.level)), 0);
  return { prepared: result, filled, open };
}
export const clearAll = (prepared: PreparedSpell[], ctx?: PrepContext): PreparedSpell[] => prepared.filter((entry) =>
  entry.slot === 'domain' || (isExtractCaster(ctx?.characterClass.id) && entry.cast));

function validKnowledge(entry: PreparedSpell, ctx: PrepContext) {
  if (entry.knowledgePool) return ctx.knowledge?.has(entry.spellId) === true;
  return ctx.characterClass.id !== 'magus' || !ctx.knowledge?.has(entry.spellId) || ctx.spellbook?.has(entry.spellId) === true;
}

export function validPreparedInstance(prepared: PreparedSpell[], index: number, ctx: PrepContext) {
  const entry = prepared[index];
  if (!entry || !validKnowledge(entry, ctx)) return false;
  const spell = findSpell(ctx.catalog, entry.spellId);
  const level = spell && preparedSpellLevel(spell, entry, ctx);
  if (!spell || level === undefined || !spellAvailability(spell, ctx, { level: entry.slotLevel, slot: entry.slot }).ok) return false;
  const effective = effectiveLevel(level, entry, ctx);
  const row = preparationSlots(ctx).find((candidate) => candidate.level === entry.slotLevel);
  return effective.ok && effective.level === entry.slotLevel
    && count(prepared.slice(0, index + 1), entry.slot, entry.slotLevel) <= capacity(row, entry.slot);
}

export function preparedSpellLevel(spell: Spell, entry: PreparedSpell, ctx: PrepContext) {
  return entry.slot === 'domain'
    ? domainPreparation(spell.id, ctx, entry.slotLevel, entry, entry.domain)?.level
    : preparationLevel(spell, ctx, entry.slot);
}

export function preparedDomainProblem(entry: PreparedSpell, ctx: PrepContext) {
  if (entry.slot !== 'domain' || !entry.domain || heldDomains(ctx).includes(entry.domain)) return;
  const id = `${ctx.characterClass.id === 'druid' ? 'druid-bond' : 'cleric-domain'}-${entry.domain}`;
  return turnedOffMessage(ctx.catalog, ['choice-options'], id, 'Change this preparation')
    ?? 'This preparation belongs to a domain you no longer have.';
}

export function preparationIssues(prepared: PreparedSpell[], ctx: PrepContext): CharacterIssue[] {
  const issues: CharacterIssue[] = [];
  const classId = ctx.characterClass.id;
  const rows = preparationSlots(ctx);
  const levels = new Set([...rows.map(({ level }) => level), ...prepared.map(({ slotLevel }) => slotLevel)]);
  for (const level of [...levels].sort((a, b) => a - b)) {
    const row = rows.find((candidate) => candidate.level === level);
    let over = 0;
    for (const kind of ['regular', 'domain', 'school'] as const) over += Math.max(0, count(prepared, kind, level) - capacity(row, kind));
    if (over > 0) issues.push({ field: `spells:${classId}:${level}`, message: `Level ${level} has ${over} spell${over === 1 ? '' : 's'} more than its slots` });
  }
  for (const entry of prepared) {
    const field = `spells:${classId}:${entry.slotLevel}`;
    const domainProblem = preparedDomainProblem(entry, ctx);
    if (domainProblem) {
      issues.push({ field, message: domainProblem });
      continue;
    }
    const spell = findSpell(ctx.catalog, entry.spellId);
    if (!spell) {
      const disabledSpell = turnedOffExpansionSpell(ctx.catalog, entry.spellId, 'Remove it from your prepared spells', classId);
      if (disabledSpell) issues.push({ field, message: disabledSpell.message });
      continue;
    }
    if (!validKnowledge(entry, ctx)) {
      issues.push({ field, message: `${spell.name} needs a matching Knowledge Pool preparation for today` });
      continue;
    }
    const availability = spellAvailability(spell, ctx, { level: entry.slotLevel, slot: entry.slot });
    if (!availability.ok) issues.push({ field, message: `${spell.name} can't be prepared: ${availability.reason}` });
    else if (entry.slot === 'domain' && preparedSpellLevel(spell, entry, ctx) === undefined) {
      issues.push({ field, message: `${spell.name} isn't granted by this domain at the recorded level.` });
    }
    for (const id of entry.metamagic ?? []) {
      if (ctx.feats.has(id)) continue;
      const feat = ctx.catalog.feats.find((candidate) => candidate.id === id);
      issues.push({ field, message: `${metamagicTag(id)} ${spell.name} needs ${feat?.name ?? id}` });
    }
  }
  return issues;
}

// Saved sets.
type Change = { ok: true; state: ClassSpells } | { ok: false; message: string };
const nameTaken = (state: ClassSpells, name: string, except?: string) =>
  state.saved.some((set) => set.id !== except && set.name.toLowerCase() === name.toLowerCase());
function checkName(state: ClassSpells, raw: string, except?: string): { ok: true; name: string } | { ok: false; message: string } {
  const name = raw.trim();
  if (name.length < 1 || name.length > 40) return { ok: false, message: 'Enter a name of 1 to 40 characters.' };
  if (nameTaken(state, name, except)) return { ok: false, message: 'A saved preparation with that name exists.' };
  return { ok: true, name };
}
export function saveAs(state: ClassSpells, name: string, id: string = crypto.randomUUID()): Change {
  const checked = checkName(state, name);
  if (!checked.ok) return checked;
  return { ok: true, state: { ...state, saved: [...state.saved, { id, name: checked.name, prepared: clone(permanentPrepared(state.prepared)) }], basedOn: id } };
}
const permanentPrepared = (prepared: PreparedSpell[]) => prepared.filter(({ knowledgePool }) => !knowledgePool)
  .map(({ cast: _cast, components: _components, infusion: _infusion, castAs: _castAs, ...plan }) => plan);
export function update(state: ClassSpells, id: string): Change {
  if (!state.saved.some((set) => set.id === id)) return { ok: false, message: 'That saved preparation no longer exists.' };
  return { ok: true, state: { ...state, saved: state.saved.map((set) => set.id === id ? { ...set, prepared: clone(permanentPrepared(state.prepared)) } : set), basedOn: id } };
}
export function load(state: ClassSpells, id: string, ctx: PrepContext): { ok: true; state: ClassSpells; dropped: string[] } | { ok: false; message: string } {
  const set = state.saved.find((candidate) => candidate.id === id);
  if (!set) return { ok: false, message: 'That saved preparation no longer exists.' };
  const kept: PreparedSpell[] = isExtractCaster(ctx.characterClass.id) ? state.prepared.filter(({ cast }) => cast) : [];
  const committed = [...kept];
  const dropped: string[] = [];
  const rows = preparationSlots(ctx);
  for (const entry of set.prepared) {
    const match = committed.findIndex((row) => row.spellId === entry.spellId && row.slotLevel === entry.slotLevel
      && row.combinedFormulaId === entry.combinedFormulaId && row.infused === entry.infused);
    if (match >= 0) { committed.splice(match, 1); continue; }
    const spell = findSpell(ctx.catalog, entry.spellId);
    const fits = spell && validKnowledge(entry, ctx) && spellAvailability(spell, ctx, { level: entry.slotLevel, slot: entry.slot }).ok
      && (entry.slot !== 'domain' || preparedSpellLevel(spell, entry, ctx) !== undefined)
      && (entry.metamagic ?? []).every((feat) => ctx.feats.has(feat))
      && capacity(rows.find((row) => row.level === entry.slotLevel), entry.slot) - count(kept, entry.slot, entry.slotLevel) > 0;
    if (fits && validPreparedInstance([...kept, entry], kept.length, ctx)) kept.push(clone(entry));
    else {
      const name = spell?.name ?? entry.spellId;
      if (!dropped.includes(name)) dropped.push(name);
    }
  }
  return { ok: true, state: { ...state, prepared: fillDomainSlots(kept, ctx), basedOn: id }, dropped };
}
export function rename(state: ClassSpells, id: string, name: string): Change {
  const checked = checkName(state, name, id);
  if (!checked.ok) return checked;
  return { ok: true, state: { ...state, saved: state.saved.map((set) => set.id === id ? { ...set, name: checked.name } : set) } };
}
export function remove(state: ClassSpells, id: string): ClassSpells {
  const { basedOn, ...rest } = state;
  return { ...rest, saved: state.saved.filter((set) => set.id !== id), ...(basedOn && basedOn !== id ? { basedOn } : {}) };
}
const fingerprint = (prepared: PreparedSpell[]) => JSON.stringify(prepared.map((entry) => JSON.stringify(entry)).sort());
/** True when the current preparation differs from the saved set it is based on. */
export function isChanged(state: ClassSpells): boolean {
  const base = state.saved.find((set) => set.id === state.basedOn);
  return base ? fingerprint(base.prepared) !== fingerprint(permanentPrepared(state.prepared)) : false;
}

/** Classes that prepare spells; bard and sorcerer know theirs. */
export const isPreparedCaster = (characterClass: CharacterClass) => characterClass.progression?.casting?.mode !== 'known';

interface ProgressionView {
  classHistory: { id: string; casting?: PrepContext['casting'] }[];
  state: { scores: Record<string, { score: number | null }> };
  currentAbilities?: Record<AbilityId, { score: number | null; modifier: number | null }>;
  /** The sheet without table effects; its scores count worn items. */
  baseline?: { scores: Record<string, { score: number | null }> };
  ownedFeatureIds: ReadonlySet<string>;
  ownedFeatIds: ReadonlySet<string>;
}
/** The preparation context of one casting class, or undefined when it doesn't cast yet. */
export function prepContext(catalog: Catalog, choices: CharacterChoices, progression: ProgressionView, classId: string): PrepContext | undefined {
  const entry = progression.classHistory.find(({ id }) => id === classId);
  const characterClass = catalog.classes.find(({ id }) => id === classId);
  if (!entry?.casting || !characterClass) return undefined;
  const deity = catalog.deities.find(({ id }) => id === choices.deityId);
  const current = progression.currentAbilities;
  const scores: Record<string, { score: number | null }> = ((classId === 'witch' || isExtractCaster(classId)) && current)
    || progression.baseline?.scores || progression.state.scores;
  const level = (choices.advancement.filter((advance) => advance.classId === classId).length) + (choices.classId === classId ? 1 : 0);
  return {
    catalog, characterClass, casting: entry.casting, classLevel: level,
    abilityScore: withScoreBonus(scores[entry.casting.ability]?.score ?? null, entry.casting.scoreBonus),
    ...(current ? { saveModifier: current[entry.casting.ability].score === null ? null : castingModifier(current, entry.casting) } : {}),
    features: progression.ownedFeatureIds, feats: progression.ownedFeatIds, alignment: choices.alignment,
    deityName: deity?.name, deityAlignment: deity?.alignment,
    ...(classId === 'wizard' || classId === 'magus' || classId === 'witch' || isExtractCaster(classId) ? { spellbook: spellbookIds(choices, catalog, entry.casting, classId) } : {}),
    ...(classId === 'witch' ? { missingFamiliar: !catalog.companions.some(({ type, optionIds }) =>
      type === 'familiar' && optionIds.some((id) => progression.ownedFeatureIds.has(id))) } : {}),
    ...(classId === 'magus' && level >= 7 ? { knowledge: new Set(choices.session?.magus?.knowledge) } : {}),
  };
}
/** Every issue with the saved preparations of all prepared casters. */
export function spellIssues(catalog: Catalog, choices: CharacterChoices, progression: ProgressionView): CharacterIssue[] {
  return progression.classHistory.flatMap(({ id }) => {
    const ctx = prepContext(catalog, choices, progression, id);
    const saved = choices.spells?.classes[id]?.prepared;
    return ctx && saved?.length && isPreparedCaster(ctx.characterClass) ? preparationIssues(saved, ctx) : [];
  });
}

/** The owned metamagic feats that lift a spell of `spellLevel` into a slot of `slotLevel`, or undefined. */
export function metamagicFor(spellLevel: number, slotLevel: number, ctx: PrepContext): PrepareOptions | undefined {
  if (spellLevel === slotLevel) return {};
  if (spellLevel > slotLevel) return undefined;
  const owned = ctx.catalog.feats.filter((feat) => feat.metamagic !== undefined && ctx.feats.has(feat.id));
  const numeric = owned.filter((feat) => typeof feat.metamagic === 'number');
  const gap = slotLevel - spellLevel;
  let best: string[] | undefined;
  for (let mask = 1; mask < 1 << numeric.length; mask++) {
    const picked = numeric.filter((_, bit) => mask & (1 << bit));
    if (picked.reduce((sum, feat) => sum + (feat.metamagic as number), 0) !== gap) continue;
    if (!best || picked.length < best.length) best = picked.map(({ id }) => id);
  }
  if (best) return { metamagic: best };
  const heighten = owned.find((feat) => feat.metamagic === 'heighten');
  return heighten ? { metamagic: [heighten.id], heightenTo: slotLevel } : undefined;
}

const withScoreBonus = (score: number | null, bonus = 0) => score === null ? null : score + bonus;
