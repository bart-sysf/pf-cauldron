import type { Catalog, Spell } from '../catalog/types';
import type { SpellText } from '../catalog/spell-texts';
import { emptySession, type CharacterChoices, type Inventory, type TableSession } from './character';
import { abilityBonus, validateCustomization, weaponCustom } from './customization';
import type { WeaponLine } from './equipment';
import type { FeatureView } from './features';
import { allowedGrips, handsTaken } from './inventory';
import type { combatSummary } from './progression';
import { spendUse } from './session';
import { restorePrepared } from './spell-casting';
import { casterLevelFor, concentrationFor } from './spell-modifiers';
import { findSpell, isPreparedCaster, prepContext, preparationLevel, spellAvailability, validPreparedInstance } from './spell-preparation';
import { regularSlots, spellLevelFor } from './spell-progression';

export const arcanePoolId = 'magus-arcane-pool';
export const magusAbilities = ['flaming', 'frost', 'shock', 'keen', 'flaming-burst', 'icy-burst', 'shocking-burst', 'speed', 'dancing', 'vorpal'];
type Enhancement = NonNullable<NonNullable<TableSession['magus']>['enhancement']>;
type Sheet = ReturnType<typeof combatSummary>;
type Change = { ok: true; choices: CharacterChoices } | { ok: false; message: string };
const refuse = (message: string): Change => ({ ok: false, message });

export const magusLevel = (sheet: Sheet) => sheet.classHistory.find(({ id }) => id === 'magus')?.level ?? 0;

export const poolRemaining = (features: readonly FeatureView[], session?: TableSession) =>
  Math.max(0, (features.find(({ id }) => id === arcanePoolId)?.usesMax ?? 0) - (session?.spentUses[arcanePoolId] ?? 0));

function spendPool(catalog: Catalog, sheet: Sheet, choices: CharacterChoices, cost: number): TableSession | undefined {
  if (!catalog.classes.some(({ id }) => id === 'magus') || !magusLevel(sheet)
    || !Number.isSafeInteger(cost) || cost < 1 || cost > poolRemaining(sheet.features, choices.session)) return undefined;
  const max = sheet.features.find(({ id }) => id === arcanePoolId)?.usesMax ?? 0;
  return spendUse(choices.session ?? emptySession(), arcanePoolId, cost, max);
}

export const enhancementBudget = (level: number) => Math.min(5, 1 + Math.floor((level - 1) / 4));

export function heldWeapons(catalog: Catalog, inventory: Inventory | undefined) {
  return (inventory?.entries ?? []).flatMap((entry) => {
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    return entry.location === 'equipped' && entry.grip && item?.type === 'weapon' && item.category !== 'unarmed'
      && allowedGrips(item).includes(entry.grip) ? [{ entry, item }] : [];
  });
}

function enhancementCheck(catalog: Catalog, inventory: Inventory | undefined, level: number,
  pick: Pick<Enhancement, 'key' | 'bonus' | 'abilities'>) {
  const target = heldWeapons(catalog, inventory).find(({ entry }) => entry.key === pick.key);
  if (!level || !target) return { message: 'Choose a held weapon.' };
  const { entry, item } = target;
  if (!Number.isSafeInteger(pick.bonus) || pick.bonus < 0 || pick.bonus > 5 || new Set(pick.abilities).size !== pick.abilities.length) {
    return { message: 'Choose a whole enhancement bonus and distinct properties.' };
  }
  if (pick.abilities.length && level < 5) return { message: 'Weapon properties become available at Magus level 5.' };
  const properties = pick.abilities.flatMap((id) =>
    magusAbilities.includes(id) ? catalog.itemAbilities.filter((ability) => ability.id === id) : []);
  if (properties.length !== pick.abilities.length) return { message: 'Choose available Arcane Pool weapon properties.' };
  const budget = enhancementBudget(level);
  const cost = pick.bonus + properties.reduce((sum, property) => sum + abilityBonus(property), 0);
  if (cost < 1 || cost > budget) return { message: `Choose a bonus and properties totaling +1 to +${budget}.` };
  const permanent = weaponCustom(catalog, item, entry);
  const adjusted = {
    ...entry, enhancement: permanent.enhancement[0] + pick.bonus,
    abilities: [...entry.abilities ?? [], ...pick.abilities],
  };
  const problem = validateCustomization(catalog, adjusted, { temporary: true });
  return problem ? { message: problem } : { entry: adjusted };
}

export function enhancementProblem(catalog: Catalog, inventory: Inventory | undefined, level: number,
  pick: Pick<Enhancement, 'key' | 'bonus' | 'abilities'>) {
  return enhancementCheck(catalog, inventory, level, pick).message;
}

export function enhancedInventory(catalog: Catalog, inventory: Inventory | undefined, level: number, enhancement?: Enhancement) {
  if (!inventory || !enhancement?.rounds) return inventory;
  const adjusted = enhancementCheck(catalog, inventory, level, enhancement).entry;
  if (!adjusted) return inventory;
  return { ...inventory, entries: inventory.entries.map((entry) => entry.key === adjusted.key ? adjusted : entry) };
}

export function enhanceWeapon(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, pick: Omit<Enhancement, 'rounds'>): Change {
  const problem = enhancementProblem(catalog, choices.inventory, magusLevel(sheet), pick);
  if (problem) return refuse(problem);
  const session = spendPool(catalog, sheet, choices, 1);
  if (!session) return refuse('Arcane Pool needs 1 point.');
  return { ok: true, choices: { ...choices, session: {
    ...session, magus: { ...session.magus, enhancement: { ...pick, abilities: [...pick.abilities], rounds: 10 } },
  } } };
}

export function setEnhancementRounds(session: TableSession, rounds: number) {
  if (!session.magus?.enhancement || !Number.isSafeInteger(rounds) || rounds < 0 || rounds > 10) return session;
  const { enhancement, ...magus } = session.magus;
  return { ...session, magus: rounds ? { ...magus, enhancement: { ...enhancement, rounds } } : magus };
}

export function knowledgePool(catalog: Catalog, choices: CharacterChoices, sheet: Sheet) {
  const ctx = prepContext(catalog, choices, sheet, 'magus');
  const used = choices.spells?.classes.magus?.prepared.some(({ cast }) => cast);
  const limit = ctx && ctx.classLevel >= 7 && !used && choices.session?.magus?.knowledge === undefined
    ? Math.max(0, Math.min(20, sheet.currentAbilities.int.modifier ?? 0, poolRemaining(sheet.features, choices.session))) : 0;
  const spells = limit && ctx ? catalog.spells.filter(({ id, levels }) =>
    levels.magus !== undefined && !ctx.spellbook?.has(id) && ctx.casting.slots.some(({ level, accessible }) => accessible && level === levels.magus)) : [];
  return { limit, spells };
}

export function useKnowledgePool(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, ids: readonly string[]): Change {
  const { limit, spells } = knowledgePool(catalog, choices, sheet);
  if (!ids.length || ids.length > limit || new Set(ids).size !== ids.length
    || ids.some((id) => !spells.some((spell) => spell.id === id))) return refuse('Choose distinct available Knowledge Pool spells.');
  const session = spendPool(catalog, sheet, choices, ids.length);
  if (!session) return refuse('Arcane Pool has too few points.');
  return { ok: true, choices: { ...choices, session: { ...session, magus: { ...session.magus, knowledge: [...ids] } } } };
}

export function recallCost(level: number, slotLevel: number, replacing = false) {
  return Math.max(1, level >= 11 && !replacing ? Math.floor(slotLevel / 2) : slotLevel);
}

export function recallOptions(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, index: number) {
  const ctx = prepContext(catalog, choices, sheet, 'magus');
  const row = choices.spells?.classes.magus?.prepared[index];
  if (!ctx || ctx.classLevel < 11 || !row?.cast || row.slot !== 'regular') return [];
  return catalog.spells.filter((spell) => preparationLevel(spell, ctx, 'regular') === row.slotLevel
    && spell.id !== row.spellId && spellAvailability(spell, ctx, { level: row.slotLevel, slot: 'regular' }).ok);
}

export function recallSpell(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, index: number, replacement?: string): Change {
  const ctx = prepContext(catalog, choices, sheet, 'magus');
  const prepared = choices.spells?.classes.magus?.prepared ?? [];
  const row = prepared[index];
  if (!ctx || ctx.classLevel < 4 || !row?.cast || row.slot !== 'regular' || !validPreparedInstance(prepared, index, ctx)) {
    return refuse('Choose an expended, available Magus preparation.');
  }
  if (replacement && !recallOptions(catalog, choices, sheet, index).some(({ id }) => id === replacement)) {
    return refuse('Choose an available spell of the same level.');
  }
  const cost = recallCost(ctx.classLevel, row.slotLevel, Boolean(replacement));
  const session = spendPool(catalog, sheet, choices, cost);
  if (!session) return refuse(`Arcane Pool needs ${cost} points.`);
  const next = restorePrepared(catalog, choices, 'magus', index, { endBuff: false });
  if (!replacement) return { ok: true, choices: { ...next, session } };
  const spells = next.spells!;
  const magus = spells.classes.magus;
  const temporary = ctx.knowledge?.has(replacement) && !ctx.spellbook?.has(replacement);
  const replaced = magus.prepared.map((entry, at) => at === index ? {
    spellId: replacement, slotLevel: row.slotLevel, slot: row.slot, ...(temporary ? { knowledgePool: true as const } : {}),
  } : entry);
  return { ok: true, choices: { ...next, session, spells: { ...spells, classes: { ...spells.classes, magus: { ...magus, prepared: replaced } } } } };
}

export type MagusAction = 'combat' | 'strike' | 'combined';
export type TrueMagusBonus = 'dc' | 'resistance' | 'attacks';
export const includesCombat = (mode: MagusAction) => mode !== 'strike';
export const includesStrike = (mode: MagusAction) => mode !== 'combat';
export function magusWeapons(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, mode: MagusAction): WeaponLine[] {
  if (!magusLevel(sheet) || (includesStrike(mode) && magusLevel(sheet) < 2)
    || (includesCombat(mode) && (sheet.combatFlags.has('no-actions')
      || (choices.session?.effects ?? []).some((id) => ['staggered', 'nauseated', 'disabled', 'grappled'].includes(id))
      || sheet.stats.hp === choices.session?.damage))) return [];
  const held = new Set(heldWeapons(catalog, choices.inventory).map(({ entry }) => entry.key));
  const allHands = handsTaken(choices.inventory, catalog);
  const unarmed = sheet.equipment.magusUnarmed;
  const weapons = unarmed && !sheet.equipment.weapons.includes(unarmed) ? [...sheet.equipment.weapons, unarmed] : sheet.equipment.weapons;
  return weapons.filter(({ key, grip, inHand, kind, blocked, category }) => {
    if (!inHand || kind !== 'melee' || blocked) return false;
    if (key === 'unarmed-strike') return includesCombat(mode) ? !allHands.main && !allHands.off : !allHands.main || !allHands.off;
    const entryKey = key.endsWith(':melee') ? key.slice(0, -6) : key;
    if (!held.has(entryKey)) return false;
    if (!includesCombat(mode)) return true;
    if ((category !== 'light' && category !== 'one-handed') || grip === 'two-handed') return false;
    const otherHands = handsTaken(choices.inventory, catalog, entryKey);
    return !otherHands.main && !otherHands.off;
  });
}

export function magusSpellMode(text: SpellText | undefined, closeRange: boolean) {
  const prose = [text?.target, text?.area, text?.effect, ...text?.description ?? []].join(' ');
  const rangedTouch = /\branged[ -]touch\b/i.test(prose);
  const ray = /\brays?\b/i.test(prose);
  const time = text?.castingTime?.trim().replace(/^time\s+/i, '') ?? '';
  const range = text?.range?.trim() ?? '';
  const printedTouch = /^touch\.?$/i.test(range);
  const rayTouch = closeRange && ray && rangedTouch;
  return {
    standard: /^1 standard action\.?$/i.test(time),
    knownAction: /^\d+ (?:(?:standard|swift|immediate|move|full[- ]round) actions?|rounds?|minutes?|hours?|days?)\.?$/i.test(time),
    knownRange: Boolean(range && !/\b(?:see text|varies|or touch|touch or)\b/i.test(range)),
    touch: printedTouch || rayTouch,
    printedTouch, rayTouch, rangedTouch,
  };
}

export function magusTouchRoll(sheet: Sheet, text: SpellText | undefined, modifier: number, meleeRay: boolean) {
  const mode = magusSpellMode(text, sheet.ownedFeatureIds.has('magus-arcana-close-range'));
  if (!mode.touch && !mode.rangedTouch) return undefined;
  const melee = mode.printedTouch || (mode.rayTouch && meleeRay);
  const base = melee ? sheet.stats.melee : sheet.stats.ranged;
  return base === null ? undefined : { label: melee ? 'Melee touch' : 'Ranged touch', value: base + modifier };
}

export interface MagusCandidate {
  classId: string;
  spell: Spell;
  slotLevel: number;
  index?: number;
  snapshot: string;
  total: number;
  casterLevel: number;
  modifier: number;
  still: boolean;
  tableOnly?: true;
  text?: SpellText;
}
export const candidateKey = (candidate: MagusCandidate) =>
  `${candidate.classId}:${candidate.index ?? '-'}:${candidate.spell.id}:${candidate.slotLevel}`;

export function magusCandidates(catalog: Catalog, choices: CharacterChoices, sheet: Sheet, mode: MagusAction,
  texts: ReadonlyMap<string, SpellText>, options: { includeTableOnly?: boolean } = {}): MagusCandidate[] {
  if (!magusLevel(sheet) || (includesStrike(mode) && magusLevel(sheet) < 2)) return [];
  const classes = sheet.classHistory.filter(({ id }) => id === 'magus' || sheet.ownedFeatureIds.has(`magus-study-${id}`));
  const closeRange = sheet.ownedFeatureIds.has('magus-arcana-close-range');
  return classes.flatMap(({ id: classId }) => {
    const ctx = prepContext(catalog, choices, sheet, classId);
    if (!ctx) return [];
    const { casting, characterClass } = ctx;
    const make = (spell: Spell, slotLevel: number, total: number, snapshot: string, index?: number, metamagic: string[] = []) => {
      const text = texts.get(spell.id);
      const flags = magusSpellMode(text, closeRange);
      if (includesCombat(mode) && (metamagic.includes('quicken-spell') || (flags.knownAction && !flags.standard))) return [];
      if (includesStrike(mode) && flags.knownRange && !flags.touch) return [];
      const tableOnly = !flags.knownAction || !flags.knownRange;
      if (tableOnly && !options.includeTableOnly) return [];
      return [{
        classId, spell, slotLevel, index, snapshot, total, casterLevel: casting.casterLevel,
        modifier: sheet.currentAbilities[casting.ability].modifier ?? 0,
        still: metamagic.includes('still-spell') || casting.magusSpellOrigins?.[spell.id] === 'greater-spell-access', text,
        ...(tableOnly ? { tableOnly: true as const } : {}),
      }];
    };
    if (isPreparedCaster(characterClass)) {
      const prepared = choices.spells?.classes[classId]?.prepared ?? [];
      const snapshot = JSON.stringify(prepared);
      return prepared.flatMap(({ spellId, slot, slotLevel, cast, metamagic }, index) => {
        const spell = findSpell(catalog, spellId);
        if (!spell || slot !== 'regular' || (slotLevel !== 0 && cast) || !validPreparedInstance(prepared, index, ctx)) return [];
        return make(spell, slotLevel, 0, snapshot, index, metamagic);
      });
    }
    return [...new Map([...casting.learned, ...casting.granted, ...casting.castOnly ?? []].map((spell) => [spell.id, spell])).values()].flatMap((spell) => {
      const slotLevel = spellLevelFor(spell, classId, casting);
      const slot = casting.slots.find(({ level, accessible }) => level === slotLevel && accessible);
      if (!slot) return [];
      const used = choices.session?.slotsUsed[classId]?.[slot.level] ?? 0;
      const total = regularSlots(slot);
      return slot.atWill || used < total ? make(spell, slot.level, total, String(used)) : [];
    });
  });
}

export function magusRolls(sheet: Sheet, mode: MagusAction, weapon: WeaponLine, spell: MagusCandidate,
  options: { defensive: boolean; penalty: number; sameTarget: boolean; bonus: TrueMagusBonus | '' }) {
  const level = magusLevel(sheet);
  const combat = includesCombat(mode);
  const castingDefensively = options.defensive && (!combat || level < 20);
  const int = Math.max(0, sheet.currentAbilities.int.modifier ?? 0);
  const penalty = combat && castingDefensively && Number.isSafeInteger(options.penalty) ? Math.max(0, Math.min(int, options.penalty)) : 0;
  const trueBonus = combat && level >= 20 && options.sameTarget ? options.bonus : '';
  const attackModifier = (combat ? -2 - penalty : 0) + (trueBonus === 'attacks' ? 2 : 0);
  const checked = concentrationFor(sheet.spellModifiers, spell.classId, casterLevelFor(sheet.spellModifiers, spell.classId, spell.casterLevel), spell.modifier);
  return {
    attackModifier,
    attacks: combat ? weapon.attacks.map((attack) => attack + attackModifier) : [],
    delivery: includesStrike(mode) ? weapon.hit + attackModifier : undefined,
    concentration: castingDefensively ? {
      modifier: (checked.defensive ?? checked.value) + (combat && level >= 8 ? 2 : 0) + penalty * (level >= 14 ? 2 : 1),
      dc: 15 + 2 * spell.slotLevel,
    } : undefined,
    trueBonus,
  };
}

export function magusSpellFailure(sheet: Sheet, candidate: MagusCandidate, stillMagic: boolean) {
  if (candidate.still || (stillMagic && candidate.classId === 'magus') || (candidate.text?.components && !/(?:^|,\s*)S\b/.test(candidate.text.components))) return 0;
  if (candidate.classId === 'magus') return sheet.equipment.magusSpellFailure ?? 0;
  if (candidate.classId === 'bard') return sheet.equipment.bardSpellFailure ?? sheet.stats.spellFailure;
  if (['cleric', 'druid', 'inquisitor', 'oracle', 'paladin', 'ranger'].includes(candidate.classId)) return 0;
  return sheet.stats.spellFailure;
}
