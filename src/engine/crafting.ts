import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import type { Ammunition, Catalog, Spell, Weapon } from '../catalog/types';
import {
  emptySession, evaluateCharacter, type AlchemyProject, type CharacterChoices, type CraftForm, type CraftProject, type CraftRecord, type Crafting,
  type GunsmithingProject, type GunsmithUpgradeProject, type MagicProject,
} from './character';
import { formatCoins } from './coins';
import { acquire, payCrafting, payExpense, setBroken, spellbookIds, type Ids } from './inventory';
import { useSlot } from './session';
import { castPrepared } from './spell-casting';
import { consumeComponents, craftComponents } from './spell-components';
import { isPreparedCaster, prepContext, validPreparedInstance } from './spell-preparation';
import { arcaneClasses, minCasterLevel, spellItemBasis, spellItemName, spellItemPrice, type SpellKind } from './spell-items';
import { spellLevelFor } from './spell-progression';
import { isExtractCaster } from './extracts';

type Evaluated = ReturnType<typeof evaluateCharacter>;
type ClassView = Evaluated['progression']['classHistory'][number];
export type Casting = NonNullable<ClassView['casting']>;
export type CraftOutcome = { ok: true; choices: CharacterChoices; message: string } | { ok: false; message: string };

export const craftFeats: Record<CraftForm, string> = { potion: 'brew-potion', scroll: 'scribe-scroll', wand: 'craft-wand' };
export const checkSkills: Record<CraftForm, string[]> = {
  potion: ['spellcraft', 'craft-alchemy'],
  scroll: ['spellcraft', 'craft-calligraphy', 'profession-scribe'],
  wand: ['spellcraft', 'craft-jewelry', 'craft-sculptures', 'profession-woodcutter'],
};
export const formVerbs: Record<CraftForm, { start: string; noun: string }> = {
  potion: { start: 'Start brewing', noun: 'potion' },
  scroll: { start: 'Start scribing', noun: 'scroll' },
  wand: { start: 'Start crafting', noun: 'wand' },
};
export const historyLimit = 20;
export const noInventoryMessage = 'Set starting gold on the Inventory page first.';
export const noAbilityMessage = 'Set your ability scores before crafting.';
export const checkTotalMessage = 'Enter the check total, for example 17.';

const refuse = (message: string): { ok: false; message: string } => ({ ok: false, message });
const forms: CraftForm[] = ['potion', 'scroll', 'wand'];

export function ownedForms(result: Evaluated): CraftForm[] {
  return forms.filter((form) => result.progression.ownedFeatIds.has(craftFeats[form])
    && (form === 'potion' || result.progression.classHistory.some(({ id, casting }) => !isExtractCaster(id) && casting)));
}

/** Classes that can cast at caster level 1 or more. */
export function craftingClasses(result: Evaluated): { id: string; name: string; casting: Casting }[] {
  return result.progression.classHistory.flatMap((entry) =>
    entry.casting && entry.casting.casterLevel >= 1 ? [{ id: entry.id, name: entry.name, casting: entry.casting }] : []);
}

export const scrollKindFor = (classId: string): SpellKind => arcaneClasses.includes(classId) ? 'arcane' : 'divine';

export function eligibleSpells(catalog: Catalog, choices: CharacterChoices, result: Evaluated, form: CraftForm, classId: string): { spell: Spell; level: number }[] {
  if (isExtractCaster(classId) && form !== 'potion') return [];
  const crafter = craftingClasses(result).find(({ id }) => id === classId);
  const characterClass = catalog.classes.find(({ id }) => id === classId);
  if (!crafter || !characterClass || (classId === 'witch' && prepContext(catalog, choices, result.progression, classId)?.missingFamiliar)) return [];
  const casting = crafter.casting;
  const prepared = isPreparedCaster(characterClass);
  const book = classId === 'wizard' || classId === 'magus' || classId === 'witch' || isExtractCaster(classId) ? spellbookIds(choices, catalog, casting, classId) : undefined;
  const known = new Set([...casting.granted, ...casting.learned].map(({ id }) => id));
  return catalog.spells.flatMap((spell) => {
    // Feat list additions (Fey Spell Lore) count; a Magus's borrowed wizard spells don't.
    const level = classId === 'oracle' ? casting.learnableLevels?.[spell.id] : classId === 'witch' ? spellLevelFor(spell, classId, casting)
      : spell.levels[classId] ?? (casting.listOrigins?.[spell.id] ? casting.spellLevels?.[spell.id] : undefined);
    if (level === undefined) return [];
    if (classId === 'oracle' && (spellLevelFor(spell, classId, casting) !== level
      || spellItemBasis(catalog, spell, form, form === 'scroll' ? 'divine' : undefined)?.level !== level)) return [];
    if (form === 'potion' && (spell.potion !== true || level > 3)) return [];
    if (form === 'wand' && level > 4) return [];
    if ((level !== 0 || classId === 'oracle') && !casting.slots.some((slot) => slot.level === level && slot.accessible)) return [];
    if (book) { if (!book.has(spell.id)) return []; } else if (!prepared && !known.has(spell.id)) return [];
    return [{ spell, level }];
  }).sort((a, b) => a.level - b.level || a.spell.name.localeCompare(b.spell.name));
}

/** The `M (...)` or `M/DF (...)` text of a component line, matched by parenthesis depth. */
function materialGroup(components: string): string | undefined {
  const start = /\bM(?:\/DF)? \(/.exec(components);
  if (!start) return undefined;
  let depth = 1;
  for (let index = start.index + start[0].length; index < components.length; index += 1) {
    if (components[index] === '(') depth += 1;
    else if (components[index] === ')' && --depth === 0) return components.slice(start.index + start[0].length, index);
  }
  return undefined;
}

/** Copper pieces per unit for a fixed `worth N gp` material component, or undefined. */
export function componentCost(components: string | undefined): number | undefined {
  const group = components && materialGroup(components);
  if (!group || /\b(per|plus)\b/i.test(group)) return undefined;
  const match = /worth (?:at least )?([\d,]+) gp/i.exec(group) ?? /([\d,]+) gp worth/i.exec(group);
  return match ? Number(match[1]!.replaceAll(',', '')) * 100 : undefined;
}
/** A material component names a gold cost that `componentCost` can't read. */
export function unparsedComponentCost(components: string | undefined): boolean {
  const group = components && materialGroup(components);
  return Boolean(group && /gp/i.test(group) && componentCost(components) === undefined);
}
/** The prefilled component cost: a wand needs 50 of each component. */
export const defaultComponentCp = (form: CraftForm, components: string | undefined): number | undefined => {
  const cost = componentCost(components);
  return cost === undefined ? undefined : cost * (form === 'wand' ? 50 : 1);
};

/** Whether an item takes the 2-hour shortcut: a potion or scroll of 250 gp or less. */
export const isQuick = (form: CraftForm, basePrice: number) => form !== 'wand' && basePrice <= 25000;
export function magicHours(form: CraftForm, basePrice: number, accelerated: boolean): number {
  if (isQuick(form, basePrice)) return 2;
  const thousands = Math.ceil(basePrice / 100000);
  return accelerated ? Math.max(4, 4 * thousands) : Math.max(8, 8 * thousands);
}

export function magicQuote(catalog: Catalog, form: CraftForm, classId: string, spell: Spell, casterLevel: number, accelerated: boolean, componentCp: number,
  spellLevel = spell.levels[classId] ?? 0) {
  const basePrice = spellItemPrice(form, spellLevel, casterLevel);
  const quick = isQuick(form, basePrice);
  const effective = accelerated && !quick;
  return {
    spellLevel, basePrice, accelerated: effective,
    materialsCp: Math.floor(basePrice / 2) + componentCp,
    hoursNeeded: magicHours(form, basePrice, effective),
    dc: 5 + casterLevel + (effective ? 5 : 0),
    ...(form === 'scroll' ? { spellKind: scrollKindFor(classId) } : {}),
    minCasterLevel: minCasterLevel(catalog, classId, spellLevel),
  };
}

export function alchemyQuote(catalog: Catalog, itemId: string, quantity: number): { targetCp: number; materialsCp: number; dc: number } | undefined {
  const item = catalog.items.find(({ id }) => id === itemId);
  if (item?.type !== 'gear' || !item.craft) return undefined;
  const targetCp = item.price * quantity;
  return { targetCp, materialsCp: Math.floor(targetCp / 3), dc: item.craft.dc };
}
export const alchemyItems = (catalog: Catalog) => catalog.items.flatMap((item) => item.type === 'gear' && item.craft ? [item] : [])
  .sort((a, b) => a.name.localeCompare(b.name));

export const kitMessage = "You need a gunsmith's kit in your inventory.";
/** Firearms and firearm ammunition the character can make with Gunsmithing. */
export const gunsmithingItems = (catalog: Catalog): (Weapon | Ammunition)[] =>
  catalog.items.flatMap((item) => (item.type === 'weapon' || item.type === 'ammunition') && item.firearm ? [item] : [])
    .sort((a, b) => a.name.localeCompare(b.name));

/** Price, raw materials and time of making firearms or firearm ammunition, with the character catalog's prices. */
export function gunsmithingQuote(catalog: Catalog, itemId: string, quantity: number) {
  const item = catalog.items.find(({ id }) => id === itemId);
  if ((item?.type !== 'weapon' && item?.type !== 'ammunition') || !item.firearm) return undefined;
  const priceCp = item.price * quantity;
  const ammunition = item.type === 'ammunition' ? item.firearm : undefined;
  const cheap = Boolean(ammunition && !ammunition.cartridge && ammunition.kind !== 'advanced');
  const alchemical = Boolean(ammunition?.cartridge && ammunition.kind === 'early');
  return {
    priceCp, materialsCp: Math.floor(cheap ? priceCp / 10 : priceCp / 2), days: Math.max(1, Math.ceil(priceCp / 100000)),
    discretion: item.firearm.kind === 'advanced', needsAlchemy: alchemical,
  };
}

export function projectLabel(catalog: Catalog, project: CraftProject): string {
  if (project.kind === 'magic') {
    return spellItemName(catalog, project.form, { spellId: project.spellId, casterLevel: project.casterLevel, spellKind: project.spellKind });
  }
  const name = catalog.items.find(({ id }) => id === project.itemId)?.name ?? project.itemId;
  if (project.kind === 'gunsmith-upgrade') return `Restore battered ${name.toLowerCase()}`;
  return project.quantity > 1 ? `${project.quantity} ${name}` : name;
}

/** The skills that can make the check, in rule order, with the best total first marked by the caller. */
export function checkOptions(result: Evaluated, skillIds: string[]): { id: string; name: string; total: number }[] {
  return skillIds.flatMap((id) => {
    const skill = result.skills.find((candidate) => candidate.id === id);
    return skill && skill.total !== null ? [{ id, name: skill.name, total: skill.total }] : [];
  });
}
export const bestCheck = (options: { id: string; total: number }[]) =>
  options.reduce<{ id: string; total: number } | undefined>((best, option) => !best || option.total > best.total ? option : best, undefined);

const withHistory = (crafting: Crafting | undefined, record: CraftRecord): CraftRecord[] => [record, ...crafting?.history ?? []].slice(0, historyLimit);
const crafted = (choices: CharacterChoices, change: Partial<CharacterChoices>): CharacterChoices => ({ ...choices, ...change });
const record = (catalog: Catalog, project: CraftProject, outcome: CraftRecord['outcome'], ids: Ids): CraftRecord =>
  ({ id: ids.key, at: ids.at, label: projectLabel(catalog, project), outcome });
const active = (choices: CharacterChoices) => choices.crafting?.project;

function busy(catalog: Catalog, choices: CharacterChoices): { ok: false; message: string } | undefined {
  const project = active(choices);
  return project ? refuse(`Finish or abandon ${projectLabel(catalog, project)} first.`) : undefined;
}

export interface MagicInput { form: CraftForm; classId: string; spellId: string; casterLevel: number; accelerated: boolean; componentCp: number }

export function startMagic(catalog: Catalog, choices: CharacterChoices, result: Evaluated, input: MagicInput, ids: Ids): CraftOutcome {
  const blocked = busy(catalog, choices);
  if (blocked) return blocked;
  const { form, classId } = input;
  if (!result.progression.ownedFeatIds.has(craftFeats[form])) {
    const feat = catalog.feats.find(({ id }) => id === craftFeats[form])?.name ?? craftFeats[form];
    return refuse(`You need ${feat} to make a ${form}.`);
  }
  const crafter = craftingClasses(result).find(({ id }) => id === classId);
  const option = crafter && eligibleSpells(catalog, choices, result, form, classId).find(({ spell }) => spell.id === input.spellId);
  if (!crafter || !option) return refuse(`That spell can't be made into a ${form} with ${crafter?.name ?? 'that class'}.`);
  const min = isExtractCaster(classId) ? crafter.casting.casterLevel : minCasterLevel(catalog, classId, option.level) ?? 1;
  const max = crafter.casting.casterLevel;
  if (!Number.isInteger(input.casterLevel) || input.casterLevel < min || input.casterLevel > max) return refuse(`Choose a caster level from ${min} to ${max}.`);
  if (!Number.isSafeInteger(input.componentCp) || input.componentCp < 0) return refuse('Enter the component cost as coins, for example 25 gp.');
  if (!checkOptions(result, checkSkills[form]).length) return refuse(noAbilityMessage);
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const quote = magicQuote(catalog, form, classId, option.spell, input.casterLevel, input.accelerated, input.componentCp, option.level);
  const project: MagicProject = {
    kind: 'magic', id: ids.key, startedAt: ids.at, form, classId, spellId: option.spell.id, spellLevel: option.level,
    casterLevel: input.casterLevel, ...(quote.spellKind ? { spellKind: quote.spellKind } : {}), accelerated: quote.accelerated,
    basePrice: quote.basePrice, componentCp: input.componentCp, materialsCp: quote.materialsCp,
    hoursNeeded: quote.hoursNeeded, hoursDone: 0, days: 0,
  };
  const label = projectLabel(catalog, project);
  // Carried component items go first; the coins the player entered cover the rest.
  const plan = craftComponents(catalog, inventory, form, classId, option.spell.id);
  let serial = 0;
  const taken = consumeComponents(inventory, catalog, plan.fromInventory.map(({ itemId, quantity }) =>
    ({ kind: 'material' as const, itemIds: [itemId], quantity })), label, () => ({ key: `${ids.key}-c${++serial}`, id: `${ids.id}-c${serial}`, at: ids.at }));
  const paid = payCrafting(taken.inventory ?? inventory, project.materialsCp, `Materials for ${label}`, ids);
  if (!paid.ok) return paid;
  return { ok: true, message: `Started ${label}`, choices: crafted(choices, { inventory: paid.inventory, crafting: { project, history: choices.crafting?.history ?? [] } }) };
}

export interface AlchemyInput { itemId: string; quantity: number }
export function startAlchemy(catalog: Catalog, choices: CharacterChoices, input: AlchemyInput, ids: Ids): CraftOutcome {
  const blocked = busy(catalog, choices);
  if (blocked) return blocked;
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) return refuse('Choose a quantity from 1 to 99.');
  const quote = alchemyQuote(catalog, input.itemId, input.quantity);
  if (!quote) return refuse("That item can't be made with Craft (alchemy).");
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const project: AlchemyProject = {
    kind: 'alchemy', id: ids.key, startedAt: ids.at, itemId: input.itemId, quantity: input.quantity, targetCp: quote.targetCp,
    progressCp: 0, originalMaterialsCp: quote.materialsCp, materialsCp: quote.materialsCp, checks: 0,
  };
  const label = projectLabel(catalog, project);
  const paid = payCrafting(inventory, quote.materialsCp, `Materials for ${label}`, ids);
  if (!paid.ok) return paid;
  return { ok: true, message: `Started ${label}`, choices: crafted(choices, { inventory: paid.inventory, crafting: { project, history: choices.crafting?.history ?? [] } }) };
}

const hasKit = (choices: CharacterChoices) => Boolean(choices.inventory?.entries.some(({ itemId }) => itemId === 'gunsmiths-kit'));

export interface GunsmithingInput { itemId: string; quantity: number }
export function startGunsmithing(catalog: Catalog, choices: CharacterChoices, result: Evaluated, input: GunsmithingInput, ids: Ids): CraftOutcome {
  const blocked = busy(catalog, choices);
  if (blocked) return blocked;
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 999) return refuse('Choose a quantity from 1 to 999.');
  if (!result.progression.ownedFeatIds.has('gunsmithing')) return refuse('You need the Gunsmithing feat.');
  if (!hasKit(choices)) return refuse(kitMessage);
  const quote = gunsmithingQuote(catalog, input.itemId, input.quantity);
  if (!quote) return refuse("That item can't be made with Gunsmithing.");
  if (quote.needsAlchemy && (result.skills.find(({ id }) => id === 'craft-alchemy')?.rank ?? 0) < 1) {
    return refuse('Alchemical cartridges need 1 rank in Craft (alchemy).');
  }
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const project: GunsmithingProject = {
    kind: 'gunsmithing', id: ids.key, startedAt: ids.at, itemId: input.itemId, quantity: input.quantity,
    materialsCp: quote.materialsCp, daysNeeded: quote.days, daysDone: 0,
  };
  const label = projectLabel(catalog, project);
  const paid = payCrafting(inventory, quote.materialsCp, `Materials for ${label}`, ids);
  if (!paid.ok) return paid;
  return { ok: true, message: `Started ${label}`, choices: crafted(choices, { inventory: paid.inventory, crafting: { project, history: choices.crafting?.history ?? [] } }) };
}

export function logGunsmithingDay(catalog: Catalog, choices: CharacterChoices, ids: Ids): CraftOutcome {
  const project = active(choices);
  if (project?.kind !== 'gunsmithing') return refuse('There is no Gunsmithing project in progress.');
  const label = projectLabel(catalog, project);
  const daysDone = project.daysDone + 1;
  if (daysDone < project.daysNeeded) {
    return {
      ok: true, message: `Logged a day on ${label} · ${project.daysNeeded - daysDone} days left`,
      choices: crafted(choices, { crafting: { project: { ...project, daysDone }, history: choices.crafting?.history ?? [] } }),
    };
  }
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const made = acquire(inventory, catalog, { itemId: project.itemId, quantity: project.quantity, size: 'medium', crafted: true }, ids);
  if (!made.ok) return made;
  return {
    ok: true, message: `Crafted ${label}`,
    choices: crafted(choices, { inventory: made.inventory, crafting: { history: withHistory(choices.crafting, record(catalog, project, 'crafted', ids)) } }),
  };
}

export const gunsmithUpgradePrice = 30_000;

function gunsmithUpgradeProblem(catalog: Catalog, choices: CharacterChoices, result: Evaluated, key: string, itemId?: string) {
  if (!result.progression.state.classes.has('gunslinger')) return 'You need an active Gunslinger level.';
  if (!result.progression.ownedFeatIds.has('gunsmithing')) return 'You need the Gunsmithing feat.';
  if (!hasKit(choices)) return kitMessage;
  const entry = choices.inventory?.entries.find((entry) => entry.key === key && (itemId === undefined || entry.itemId === itemId));
  if (!entry?.battered || entry.quantity !== 1 || !catalog.items.some((item) => item.id === entry.itemId && item.type === 'weapon' && item.firearm)) {
    return 'Choose a battered firearm in your inventory.';
  }
}

export function startGunsmithUpgrade(catalog: Catalog, choices: CharacterChoices, result: Evaluated, key: string, ids: Ids): CraftOutcome {
  const blocked = busy(catalog, choices);
  if (blocked) return blocked;
  const problem = gunsmithUpgradeProblem(catalog, choices, result, key);
  if (problem) return refuse(problem);
  const inventory = choices.inventory!;
  const entry = inventory.entries.find((entry) => entry.key === key)!;
  const project: GunsmithUpgradeProject = {
    kind: 'gunsmith-upgrade', id: ids.key, startedAt: ids.at, key, itemId: entry.itemId,
    quantity: 1, materialsCp: gunsmithUpgradePrice, daysNeeded: 1, daysDone: 0,
  };
  const paid = payCrafting(inventory, project.materialsCp, `Materials to restore ${catalog.items.find(({ id }) => id === entry.itemId)!.name}`, ids);
  if (!paid.ok) return paid;
  return { ok: true, message: 'Started firearm restoration', choices: crafted(choices, {
    inventory: paid.inventory, crafting: { project, history: choices.crafting?.history ?? [] },
  }) };
}

export function finishGunsmithUpgrade(catalog: Catalog, choices: CharacterChoices, result: Evaluated, ids: Ids): CraftOutcome {
  const project = active(choices);
  if (project?.kind !== 'gunsmith-upgrade') return refuse('There is no firearm restoration in progress.');
  const problem = gunsmithUpgradeProblem(catalog, choices, result, project.key, project.itemId);
  if (problem) return refuse(problem);
  const inventory = choices.inventory!;
  const entry = inventory.entries.find(({ key }) => key === project.key)!;
  const { battered: _battered, broken: _broken, breakCause: _cause, ...rest } = entry;
  const message = `Restored ${catalog.items.find(({ id }) => id === entry.itemId)!.name} to masterwork`;
  const logged = payExpense(inventory, 0, { kind: 'craft', id: ids.id, at: ids.at, label: message, key: entry.key, itemId: entry.itemId, entry });
  if (!logged.ok) return logged;
  return { ok: true, message, choices: crafted(choices, {
    inventory: { ...logged.inventory, entries: inventory.entries.map((candidate) => candidate === entry ? { ...rest, masterwork: true } : candidate) },
    crafting: { history: withHistory(choices.crafting, record(catalog, project, 'crafted', ids)) },
  }) };
}

/** Repairs a broken firearm; it needs the Gunsmithing feat and a gunsmith's kit, and works while a project runs. */
export function repairFirearm(catalog: Catalog, choices: CharacterChoices, result: Evaluated, key: string, ids: Ids): CraftOutcome {
  if (!result.progression.ownedFeatIds.has('gunsmithing')) return refuse('You need the Gunsmithing feat.');
  if (!hasKit(choices)) return refuse(kitMessage);
  const inventory = choices.inventory;
  const entry = inventory?.entries.find((candidate) => candidate.key === key);
  if (!inventory || !entry?.broken) return refuse('That firearm is not broken.');
  const repaired = setBroken(inventory, catalog, key, false, ids);
  if (!repaired.ok) return repaired;
  const name = catalog.items.find(({ id }) => id === entry.itemId)?.name ?? entry.itemId;
  return { ok: true, message: `Repaired ${name}`, choices: crafted(choices, { inventory: repaired.inventory }) };
}

const spellName = (catalog: Catalog, spellId: string) => catalog.spells.find(({ id }) => id === spellId)?.name ?? spellId;
const slotTotal = (casting: Casting, level: number) => {
  const slot = casting.slots.find((candidate) => candidate.level === level);
  return slot ? (slot.base ?? 0) + slot.bonus + slot.extra : 0;
};
/** Index of the prepared entry that a crafting day uses, or undefined. */
function preparedIndex(choices: CharacterChoices, project: MagicProject): number | undefined {
  const list = choices.spells?.classes[project.classId]?.prepared ?? [];
  const index = list.findIndex((spell) => spell.spellId === project.spellId
    && (!isExtractCaster(project.classId) || (!spell.combinedFormulaId && !spell.infusion))
    && (project.spellLevel === 0 || (!spell.cast && !spell.castAs && !spell.metamagic?.length && spell.heightenTo === undefined)));
  return index < 0 ? undefined : index;
}

/** Why the next crafting day can't be logged, or undefined. */
export function dayBlocker(catalog: Catalog, choices: CharacterChoices, result: Evaluated): string | undefined {
  const project = active(choices);
  if (project?.kind === 'gunsmith-upgrade') return gunsmithUpgradeProblem(catalog, choices, result, project.key, project.itemId);
  if (project?.kind !== 'magic') return undefined;
  const disabledSpell = turnedOffExpansionSpell(catalog, project.spellId, 'Cancel this project');
  if (disabledSpell) return disabledSpell.message;
  const characterClass = catalog.classes.find(({ id }) => id === project.classId);
  const crafter = craftingClasses(result).find(({ id }) => id === project.classId);
  if (!characterClass || !crafter) return `You can't cast as ${project.classId} yet.`;
  if (isPreparedCaster(characterClass)) {
    if (isExtractCaster(project.classId)) {
      const ctx = prepContext(catalog, choices, result.progression, project.classId);
      const index = preparedIndex(choices, project);
      if (!ctx || index === undefined || !validPreparedInstance(choices.spells?.classes[project.classId]?.prepared ?? [], index, ctx)) return 'No available single prepared extract for this potion.';
    }
    return preparedIndex(choices, project) === undefined
      ? `No prepared ${spellName(catalog, project.spellId)} left today. Prepare it on the Spells page or rest on the At the table page.` : undefined;
  }
  if (project.spellLevel === 0) return undefined;
  const used = choices.session?.slotsUsed[project.classId]?.[project.spellLevel] ?? 0;
  return used >= slotTotal(crafter.casting, project.spellLevel)
    ? `No level ${project.spellLevel} ${crafter.name} spells left today. Rest on the At the table page.` : undefined;
}

export const dayHours = { downtime: 8, adventuring: 2 } as const;
export function logMagicDay(catalog: Catalog, choices: CharacterChoices, result: Evaluated, mode: keyof typeof dayHours): CraftOutcome {
  const project = active(choices);
  if (project?.kind !== 'magic') return refuse('There is no potion, scroll or wand in progress.');
  if (project.hoursDone >= project.hoursNeeded) return refuse('The work is done. Record the check.');
  const blocked = dayBlocker(catalog, choices, result);
  if (blocked) return refuse(blocked);
  const hours = Math.min(dayHours[mode], project.hoursNeeded - project.hoursDone);
  const next: MagicProject = { ...project, hoursDone: project.hoursDone + hours, days: project.days + 1 };
  let changed = choices;
  if (project.spellLevel > 0) {
    const characterClass = catalog.classes.find(({ id }) => id === project.classId)!;
    if (isPreparedCaster(characterClass)) changed = castPrepared(choices, project.classId, preparedIndex(choices, project)!);
    else {
      const total = slotTotal(craftingClasses(result).find(({ id }) => id === project.classId)!.casting, project.spellLevel);
      changed = { ...choices, session: useSlot(choices.session ?? emptySession(), project.classId, project.spellLevel, 1, total) };
    }
  }
  const left = next.hoursNeeded - next.hoursDone;
  const label = projectLabel(catalog, project);
  return {
    ok: true,
    message: `Logged ${hours} hours on ${label} · ${left > 0 ? `${left} hours left` : 'ready for the check'}`,
    choices: crafted(changed, { crafting: { project: next, history: changed.crafting?.history ?? [] } }),
  };
}

const wholeTotal = (total: number) => Number.isSafeInteger(total);

export function finishMagic(catalog: Catalog, choices: CharacterChoices, result: Evaluated, input: { skillId: string; total: number }, ids: Ids): CraftOutcome {
  const project = active(choices);
  if (project?.kind !== 'magic') return refuse('There is no potion, scroll or wand in progress.');
  if (project.hoursDone < project.hoursNeeded) return refuse(`${project.hoursNeeded - project.hoursDone} hours of work are left.`);
  if (!wholeTotal(input.total)) return refuse(checkTotalMessage);
  if (!checkOptions(result, checkSkills[project.form]).some(({ id }) => id === input.skillId)) return refuse(`Choose a skill to use for the ${project.form}.`);
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const label = projectLabel(catalog, project);
  const dc = 5 + project.casterLevel + (project.accelerated ? 5 : 0);
  const done = (outcome: CraftRecord['outcome'], change: Partial<CharacterChoices>, message: string): CraftOutcome => ({
    ok: true, message,
    choices: crafted(choices, { ...change, crafting: { history: withHistory(choices.crafting, record(catalog, project, outcome, ids)) } }),
  });
  if (input.total > dc - 5 && input.total < dc) {
    return done('failed', {}, `The ${project.form} failed. The materials and time are lost.`);
  }
  const cursed = input.total <= dc - 5;
  const made = acquire(inventory, catalog, {
    itemId: project.form, quantity: 1, size: result.stats.size, crafted: true, ...(cursed ? { cursed: true as const } : {}),
    spell: {
      spellId: project.spellId, casterLevel: project.casterLevel, ...(project.spellKind ? { kind: project.spellKind } : {}),
      ...(project.classId === 'witch' || isExtractCaster(project.classId) ? { craftedBasis: { level: project.spellLevel, minCl: minCasterLevel(catalog, project.classId, project.spellLevel) ?? 1 } } : {}),
    },
  }, ids);
  if (!made.ok) return made;
  return done(cursed ? 'cursed' : 'crafted', { inventory: made.inventory },
    cursed ? `Crafted ${label}, but it is cursed. Your GM decides what the curse does.` : `Crafted ${label}`);
}

export interface AlchemyCheck { period: 'week' | 'day'; harder: boolean; total: number; instant?: boolean }
export function alchemySkillTotal(result: Evaluated): number | null {
  const skill = result.skills.find(({ id }) => id === 'craft-alchemy');
  if (skill?.total == null) return null;
  // Alchemist and Investigator alchemy are competence bonuses, so only the higher class level counts.
  const classLevel = (feature: string, classId: string) => result.progression.ownedFeatureIds.has(feature)
    ? result.progression.classHistory.find(({ id }) => id === classId)?.level ?? 0 : 0;
  const level = Math.max(classLevel('alchemist-alchemy', 'alchemist'), classLevel('investigator-alchemy', 'investigator'));
  const competence = Math.max(0, ...skill.parts.filter(({ bonusType, value }) => bonusType === 'competence' && value > 0).map(({ value }) => value));
  return skill.total + Math.max(0, level - competence);
}
export function alchemyCheck(catalog: Catalog, choices: CharacterChoices, input: AlchemyCheck, ids: Ids): CraftOutcome {
  const project = active(choices);
  if (project?.kind !== 'alchemy') return refuse('There is no alchemy project in progress.');
  if (!wholeTotal(input.total)) return refuse(checkTotalMessage);
  const inventory = choices.inventory;
  if (!inventory) return refuse(noInventoryMessage);
  const item = catalog.items.find(({ id }) => id === project.itemId);
  if (item?.type !== 'gear' || !item.craft) return refuse("That item can't be made with Craft (alchemy).");
  const dc = item.craft.dc + (!input.instant && input.harder ? 10 : 0);
  const label = projectLabel(catalog, project);
  const period = input.period;
  const result = evaluateCharacter(catalog, choices);
  const features = result.progression.ownedFeatureIds;
  if (input.instant && (project.quantity !== 1 || !features.has('alchemist-instant-alchemy'))) return refuse('Instant Alchemy requires Alchemist 18 and a quantity-one project.');
  const history = choices.crafting?.history ?? [];
  const update = (change: Partial<AlchemyProject>, extra: Partial<CharacterChoices>, message: string): CraftOutcome => ({
    ok: true, message,
    choices: crafted(choices, { ...extra, crafting: { project: { ...project, checks: project.checks + 1, ...change }, history } }),
  });
  if (input.total >= dc) {
    const gross = input.total * dc * 10;
    const gain = input.instant ? project.targetCp : (period === 'week' ? gross : Math.floor(gross / 7)) * (features.has('alchemist-swift-alchemy') || features.has('investigator-swift-alchemy') ? 2 : 1);
    const progressCp = project.progressCp + gain;
    if (progressCp < project.targetCp) return update({ progressCp }, {}, `Progress ${formatCoins(gain)} · ${formatCoins(project.targetCp - progressCp)} left`);
    const made = acquire(inventory, catalog, { itemId: project.itemId, quantity: project.quantity, size: 'medium', crafted: true }, ids);
    if (!made.ok) return made;
    return {
      ok: true, message: `Crafted ${label}`,
      choices: crafted(choices, { inventory: made.inventory, crafting: { history: withHistory(choices.crafting, record(catalog, project, 'crafted', ids)) } }),
    };
  }
  if (input.total > dc - 5) return update({}, {}, `No progress this ${period}.`);
  const replace = Math.floor(project.originalMaterialsCp / 2);
  const paid = payCrafting(inventory, replace, `Replaced ruined materials for ${label}`, ids);
  if (!paid.ok) {
    return refuse(`Ruined materials: replacing half costs ${formatCoins(replace)}; you have ${formatCoins(inventory.coins)}. Add gold on the Inventory page or abandon the project.`);
  }
  return update({ materialsCp: project.materialsCp + replace }, { inventory: paid.inventory }, `Ruined half the materials · paid ${formatCoins(replace)}`);
}

export function abandonProject(catalog: Catalog, choices: CharacterChoices, ids: Ids): CraftOutcome {
  const project = active(choices);
  if (!project) return refuse('There is no project to abandon.');
  return {
    ok: true, message: `Abandoned ${projectLabel(catalog, project)}`,
    choices: crafted(choices, { crafting: { history: withHistory(choices.crafting, record(catalog, project, 'abandoned', ids)) } }),
  };
}
