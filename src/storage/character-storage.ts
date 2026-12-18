import { pointBuyBudgets, pointBuyCosts, rolledTotal, type AbilityRoll, type PointBuyBudget } from '../engine/ability-generation.ts';
import { abilities, ageCategories, alignments, characterSteps, customStats, handednessOptions, type CharacterChoices, type CharacterSnapshot } from '../engine/character.ts';
import type { AbilityId } from '../catalog/types.ts';
import { companionTricks } from '../engine/companion-tricks.ts';
import { oracleMountIds } from '../engine/companion';
import { homebrewSourcesSchema } from '../catalog/homebrew-schema.ts';
import { validMutagenDose } from '../engine/alchemist';
import { snapshotLimit, snapshotNameLimit } from '../engine/snapshots';
import { isExtractCaster } from '../engine/extracts';

const SCHEMA_VERSION = 4;
const DATABASE_VERSION = 3;

export interface CharacterRecord {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
  choices: CharacterChoices;
}
export interface StoredCharacter { id: string; revision: number; record: CharacterRecord }
export interface CharacterSummary { id: string; choices: CharacterChoices }
export type LoadResult =
  | { status: 'restored'; record: CharacterRecord; revision: number }
  | { status: 'missing' }
  | { status: 'recovery'; reason: string }
  | { status: 'error'; message: string };
type WriteFailure = { ok: false; reason: 'conflict' | 'error'; message: string };
export type SaveResult = { ok: true; record: CharacterRecord; revision: number } | WriteFailure;
type RemoveResult = { ok: true } | WriteFailure;
export type ListResult =
  | { status: 'listed'; characters: CharacterSummary[]; recovery?: string }
  | { status: 'error'; message: string };
export interface StorageOptions {
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
  databaseName?: string;
  indexedDB?: IDBFactory;
  /** Called after a successful create, save or replaceFromSync, never after remove. */
  onCommitted?: (id: string, revision: number) => void;
}
export interface SyncLink {
  id: string;
  writeSecret: string;
  readToken: string;
  serverRevision: number;
  syncedLocalRevision: number;
  lastSyncedAt: string | null;
}
export type ImportFileResult =
  | { ok: true; characters: CharacterChoices[]; skipped: number[] }
  | { ok: false; message: string };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function stringMap(value: unknown): value is Record<string, string> {
  return object(value) && Object.values(value).every((entry) => typeof entry === 'string');
}
function isBaseChoices(value: unknown): value is Record<string, unknown> {
  return object(value) && object(value.baseScores) && object(value.skillRanks)
    && typeof value.name === 'string' && typeof value.raceId === 'string' && typeof value.classId === 'string'
    && abilities.every((id) => object(value.baseScores)
      && (value.baseScores[id] === null || Number.isFinite(value.baseScores[id])))
    && Object.values(value.skillRanks).every(Number.isFinite);
}
function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}
function isPreviousChoices(value: unknown): value is Record<string, unknown> {
  return isBaseChoices(value) && object(value.picks) && Object.values(value.picks).every(stringList);
}
function isGeneration(value: unknown): boolean {
  if (!object(value)) return false;
  if (value.method === 'manual') return true;
  if (value.method === 'point-buy') return pointBuyBudgets.includes(value.budget as PointBuyBudget);
  if (value.method !== 'roll' || !Array.isArray(value.rolls) || value.rolls.length !== 6 || !object(value.assignments)) return false;
  const ids = new Set<string>();
  for (const roll of value.rolls) {
    if (!object(roll) || typeof roll.id !== 'string' || !roll.id || ids.has(roll.id)
      || !Array.isArray(roll.dice) || roll.dice.length !== 4
      || !roll.dice.every((die) => Number.isInteger(die) && die >= 1 && die <= 6)
      || roll.total !== rolledTotal(roll.dice as AbilityRoll['dice'])) return false;
    ids.add(roll.id);
  }
  const used = new Set<string>();
  for (const id of abilities) {
    const assignment = value.assignments[id];
    if (assignment === null) continue;
    if (typeof assignment !== 'string' || !ids.has(assignment) || used.has(assignment)) return false;
    used.add(assignment);
  }
  return true;
}
function isV3Choices(value: unknown): value is Record<string, unknown> {
  if (!isPreviousChoices(value) || !alignments.some((alignment) => alignment === value.alignment)
    || (value.deityId !== undefined && typeof value.deityId !== 'string')
    || (value.divineConcept !== undefined && typeof value.divineConcept !== 'string')
    || !['hair', 'height', 'age', 'eyes', 'weight'].every((key) => typeof value[key] === 'string')
    || (value.ageCategory !== undefined && !ageCategories.some(({ id }) => id === value.ageCategory))
    || (value.creationStep !== null && !characterSteps.includes(value.creationStep as typeof characterSteps[number]))
    || !isGeneration(value.generation)) return false;
  const choices = value as unknown as CharacterChoices;
  if (choices.generation.method === 'roll') {
    const generation = choices.generation;
    return abilities.every((id) => choices.baseScores[id]
      === (generation.rolls.find((roll) => roll.id === generation.assignments[id])?.total ?? null));
  }
  if (choices.generation.method === 'point-buy') {
    return abilities.every((id) => {
      const score = choices.baseScores[id];
      return score !== null && Object.hasOwn(pointBuyCosts, score);
    });
  }
  return true;
}
function isAdvancement(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 19 && value.every((entry) =>
    object(entry) && typeof entry.classId === 'string' && Number.isSafeInteger(entry.hitDieResult)
    && (entry.abilityIncrease === undefined || abilities.includes(entry.abilityIncrease as AbilityId))
    && (entry.castingClassId === undefined || (typeof entry.castingClassId === 'string' && entry.castingClassId.length > 0))
    && (entry.favoredBenefit === undefined || (typeof entry.favoredBenefit === 'string' && entry.favoredBenefit.length > 0))
    && object(entry.skillRanks) && Object.values(entry.skillRanks).every(Number.isSafeInteger)
    && object(entry.picks) && Object.values(entry.picks).every(stringList)
    && Array.isArray(entry.replacements) && entry.replacements.every((replacement) =>
      object(replacement) && ['grantId', 'previousId', 'optionId'].every((key) => typeof replacement[key] === 'string'),
    ),
  );
}
const transactionKinds = ['start', 'gold', 'buy', 'sell', 'loot', 'discard', 'upgrade', 'scribe', 'use', 'craft', 'crafted', 'component', 'service', 'learn-witch', 'gunsmith-award'];
const scribeSources = ['scroll', 'spellbook', 'other'];
const enhancementValue = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
function isCustomization(value: Record<string, unknown>): boolean {
  const second = value.second;
  return (value.masterwork === undefined || typeof value.masterwork === 'boolean')
    && (value.material === undefined || (typeof value.material === 'string' && value.material.length <= 64))
    && (value.strengthened === undefined || typeof value.strengthened === 'boolean')
    && (value.enhancement === undefined || enhancementValue(value.enhancement))
    && (value.abilities === undefined || (stringList(value.abilities) && (value.abilities as string[]).length <= 12))
    && (value.choices === undefined || (object(value.choices) && Object.values(value.choices).every((entry) => typeof entry === 'string')))
    && (second === undefined || (object(second) && (second.enhancement === undefined || enhancementValue(second.enhancement))
      && (second.abilities === undefined || (stringList(second.abilities) && (second.abilities as string[]).length <= 12))))
    && (value.spikes === undefined || typeof value.spikes === 'boolean')
    && (value.throwing === undefined || typeof value.throwing === 'boolean')
    && (value.amentum === undefined || typeof value.amentum === 'boolean')
    && (value.barding === undefined || value.barding === 'medium' || value.barding === 'large')
    && (value.modification === undefined || idText(value.modification))
    && (value.modificationChoice === undefined || idText(value.modificationChoice))
    && (value.kilt === undefined || typeof value.kilt === 'boolean');
}
const wornIds = ['head', 'headband', 'eyes', 'neck', 'shoulders', 'body', 'chest', 'belt', 'wrists', 'hands', 'ring', 'feet', 'other'];
const bonusTypeIds = ['untyped', 'dodge', 'morale', 'enhancement', 'deflection', 'natural', 'racial', 'insight', 'luck',
  'sacred', 'profane', 'competence', 'resistance', 'inherent', 'circumstance', 'size', 'armor', 'shield', 'natural-enhancement', 'alchemical'];
function isUses(value: Record<string, unknown>): boolean {
  const left = value.usesLeft;
  const total = value.usesTotal;
  if ((left === undefined) !== (total === undefined)) return false;
  return (left === undefined || (Number.isInteger(left) && Number.isInteger(total)
      && (left as number) >= 0 && (left as number) <= (total as number) && (total as number) <= 100 && (total as number) >= 1))
    && (value.spellId === undefined || typeof value.spellId === 'string')
    && (value.casterLevel === undefined
      || (Number.isInteger(value.casterLevel) && (value.casterLevel as number) >= 1 && (value.casterLevel as number) <= 20))
    && (value.spellLevel === undefined || whole(value.spellLevel, 0, 9))
    && (value.spellKind === undefined || value.spellKind === 'arcane' || value.spellKind === 'divine')
    && (value.cursed === undefined || value.cursed === true)
    && (value.broken === undefined || value.broken === true);
}
const activationKey = (value: unknown) => typeof value === 'string' && value.length >= 1 && value.length <= 120;
function isActivationState(value: unknown): boolean {
  return object(value) && (value.recharged === undefined || value.recharged === true)
    && (value.balances === undefined || (object(value.balances) && Object.keys(value.balances).length <= 40
      && Object.entries(value.balances).every(([key, left]) => activationKey(key) && Number.isSafeInteger(left) && (left as number) >= 0 && (left as number) <= 100_000)));
}
function isInventoryEntry(value: unknown): boolean {
  return object(value) && typeof value.key === 'string' && value.key.length > 0 && typeof value.itemId === 'string'
    && Number.isSafeInteger(value.quantity) && (value.quantity as number) >= 1
    && (value.paid === undefined || (Number.isSafeInteger(value.paid) && (value.paid as number) >= 0))
    && ['equipped', 'carried', 'stored'].includes(value.location as string)
    && (value.form === undefined || (typeof value.form === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.form)
      && value.location === 'equipped' && value.grip !== undefined))
    && (value.grip === undefined || ['main', 'off', 'two-handed'].includes(value.grip as string))
    && (value.worn === undefined || (value.location === 'equipped' && wornIds.includes(value.worn as string)))
    && (value.size === 'small' || value.size === 'medium')
    && (value.strengthRating === undefined
      || (Number.isInteger(value.strengthRating) && (value.strengthRating as number) >= 0 && (value.strengthRating as number) <= 5))
    && (value.container === undefined || (typeof value.container === 'string' && value.container.length > 0))
    && (value.battered === undefined || (value.battered === true && value.quantity === 1))
    && (value.breakCause === undefined || (value.breakCause === 'misfire' && value.broken === true))
    && (value.poisoned === undefined || (object(value.poisoned) && Object.keys(value.poisoned).every((key) => key === 'itemId' || key === 'dc')
      && idText(value.poisoned.itemId) && whole(value.poisoned.dc, 1, 200)))
    && (value.poisonId === undefined || idText(value.poisonId))
    && (value.harvested === undefined || isoTime(value.harvested))
    && (value.poisonDc === undefined || whole(value.poisonDc, 1, 200))
    && (value.activationState === undefined || isActivationState(value.activationState))
    && isUses(value)
    && isCustomization(value);
}
function isWitchLearning(transaction: Record<string, unknown>): boolean {
  const learning = transaction.witchLearning;
  if (transaction.kind !== 'learn-witch') return learning === undefined;
  if (!object(learning) || typeof learning.spellId !== 'string' || !learning.spellId.length
    || !Number.isSafeInteger(learning.checkTotal) || typeof learning.learned !== 'boolean'
    || !count(learning.spellcraftRanks) || transaction.cp !== 0) return false;
  if (learning.method === 'familiar') return transaction.entry === undefined && transaction.quantity === undefined;
  const entry = transaction.entry;
  return learning.method === 'scroll' && object(entry) && entry.spellId === learning.spellId
    && entry.itemId === 'scroll' && entry.location === 'carried' && !entry.cursed
    && transaction.quantity === 1 && transaction.key === entry.key;
}
function isInventory(value: unknown): boolean {
  if (!object(value) || !Number.isSafeInteger(value.coins) || ((value.coins as number) < 0 && value.allowDebt !== true)
    || !Array.isArray(value.entries) || !Array.isArray(value.log)) return false;
  if (value.allowDebt !== undefined && typeof value.allowDebt !== 'boolean') return false;
  if (value.sellPercent !== undefined
    && (!Number.isInteger(value.sellPercent) || (value.sellPercent as number) < 0 || (value.sellPercent as number) > 100)) return false;
  if (!value.entries.every(isInventoryEntry)) return false;
  const keys = (value.entries as { key: string }[]).map(({ key }) => key);
  return new Set(keys).size === keys.length && value.log.every((entry) => object(entry)
    && typeof entry.id === 'string' && typeof entry.at === 'string' && typeof entry.label === 'string'
    && transactionKinds.includes(entry.kind as string) && Number.isSafeInteger(entry.cp) && isWitchLearning(entry)
    && (entry.key === undefined || typeof entry.key === 'string')
    && (entry.itemId === undefined || typeof entry.itemId === 'string')
    && (entry.quantity === undefined || Number.isSafeInteger(entry.quantity))
    && (entry.parts === undefined || (Array.isArray(entry.parts) && entry.parts.every((part) =>
      object(part) && typeof part.key === 'string' && Number.isSafeInteger(part.quantity) && (part.quantity as number) >= 1)))
    && (entry.entry === undefined || isInventoryEntry(entry.entry))
    && (entry.released === undefined || (Array.isArray(entry.released) && entry.released.every((key) => typeof key === 'string')))
    && (entry.undone === undefined || typeof entry.undone === 'boolean')
    && (entry.kind !== 'gunsmith-award' || (typeof entry.key === 'string' && entry.key.length > 0 && typeof entry.itemId === 'string' && entry.quantity === 1 && entry.cp === 0))
    && (entry.tableEffect === undefined || (entry.tableEffect === true && (entry.kind === 'use'
      || ((entry.kind === 'buy' || entry.kind === 'loot') && typeof entry.key === 'string' && typeof entry.itemId === 'string' && entry.quantity === 1))))
    && (entry.spellId === undefined || (entry.kind === 'scribe' && typeof entry.spellId === 'string'))
    && (entry.spellbookClass === undefined || (entry.kind === 'scribe' && ['magus', 'alchemist', 'investigator'].includes(String(entry.spellbookClass))))
    && (entry.source === undefined || (entry.kind === 'scribe' && scribeSources.includes(entry.source as string))));
}
function isPreparedSpell(value: unknown, owner?: string, saved = false): boolean {
  return object(value) && Number.isInteger(value.slotLevel) && (value.slotLevel as number) >= 0 && (value.slotLevel as number) <= 9
    && typeof value.spellId === 'string' && ['regular', 'domain', 'school'].includes(value.slot as string)
    && (value.knowledgePool === undefined || value.knowledgePool === true)
    && (value.domain === undefined || typeof value.domain === 'string')
    && (value.metamagic === undefined || stringList(value.metamagic))
    && (value.heightenTo === undefined
      || (Number.isInteger(value.heightenTo) && (value.heightenTo as number) >= 1 && (value.heightenTo as number) <= 9))
    && (value.backup === undefined || typeof value.backup === 'boolean') // Older records: ignored.
    && (value.cast === undefined || typeof value.cast === 'boolean')
    && (value.infused === undefined || (isExtractCaster(owner) && value.infused === true))
    && (value.combinedFormulaId === undefined || (isExtractCaster(owner) && typeof value.combinedFormulaId === 'string' && value.combinedFormulaId.length > 0))
    && (value.infusion === undefined || (isExtractCaster(owner) && !saved && value.infused === true && value.cast === true
      && object(value.infusion) && witchHexLabel(value.infusion.recipient)
      && value.infusion.recipient === (value.infusion.recipient as string).trim()
      && ['outstanding', 'used', 'discarded'].includes(String(value.infusion.state))))
    && (value.components === undefined || (Array.isArray(value.components) && value.components.length <= 20 && value.components.every((use) =>
      object(use) && typeof use.itemId === 'string' && Number.isInteger(use.quantity) && (use.quantity as number) >= 1)))
    && (value.castAs === undefined || typeof value.castAs === 'string');
}
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
function isCustomModifier(value: unknown): boolean {
  if (!object(value) || typeof value.id !== 'string' || typeof value.label !== 'string'
    || value.label.length < 1 || value.label.length > 40
    || !Number.isInteger(value.value) || value.value === 0 || (value.value as number) < -20 || (value.value as number) > 20
    || !bonusTypeIds.includes(value.bonusType as string) || !object(value.target)) return false;
  const target = value.target;
  if (target.kind === 'skill') return typeof target.skill === 'string';
  if (target.kind === 'save') return ['fort', 'ref', 'will', 'saves'].includes(target.save as string);
  if (target.kind === 'stat') return customStats.includes(target.stat as never);
  return target.kind === 'ability' && abilities.includes(target.ability as AbilityId);
}
const positive = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1;
const damageAmount = /^(\d{1,3}|\d{1,2}d\d{1,3}([+-]\d{1,3})?)$/;
const optionId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function isDamageList(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => object(entry) && typeof entry.id === 'string'
    && typeof entry.label === 'string' && entry.label.length >= 1 && entry.label.length <= 40
    && typeof entry.amount === 'string' && damageAmount.test(entry.amount));
}
const activationDurations = ['rounds', 'dice', 'per-level', 'turn-boundary', 'concentration', 'round-pool', 'charges-left', 'until-dismissed'];
const activationExpiry = ['deactivate', 'lose-placement', 'end-encounter', 'dismiss'];
function isActivationRecord(value: unknown): boolean {
  return object(value) && activationKey(value.key) && ['active', 'pending', 'cooldown'].includes(value.kind as string)
    && typeof value.itemId === 'string' && activationKey(value.entryKey) && activationKey(value.power) && activationKey(value.outcome)
    && (value.propertyId === undefined || activationKey(value.propertyId))
    && typeof value.label === 'string' && value.label.length >= 1 && value.label.length <= 160
    && (value.condition === undefined || typeof value.condition === 'string')
    && (value.sheet === undefined || (Array.isArray(value.sheet) && value.sheet.length <= 20 && value.sheet.every(object)))
    && (value.suspends === undefined || (object(value.suspends) && stringList(value.suspends.conditions) && (value.suspends.pause === undefined || value.suspends.pause === true)))
    && (value.target === undefined || (object(value.target) && activationKey(value.target.key) && typeof value.target.name === 'string'
      && value.target.name.length >= 1 && value.target.name.length <= 40))
    && ['owner-round', 'owner-turn', 'reported'].includes(value.clock as string)
    && Array.isArray(value.expiry) && value.expiry.every((entry) => activationExpiry.includes(entry as string))
    && object(value.duration) && activationDurations.includes(value.duration.kind as string)
    && (value.rounds === undefined || whole(value.rounds, 1, 1_000_000))
    && (value.pool === undefined || activationKey(value.pool))
    && (value.concentrating === undefined || value.concentrating === true)
    && (value.tail === undefined || whole(value.tail, 1, 1000))
    && (value.boundary === undefined || value.boundary === 'start' || value.boundary === 'end')
    && (value.after === undefined || whole(value.after, 0, 1_000_000))
    && (value.rolled === undefined || whole(value.rolled, 1, 1000));
}
function isActivationSession(value: Record<string, unknown>): boolean {
  return (value.itemActivations === undefined || (Array.isArray(value.itemActivations) && value.itemActivations.length <= 200 && value.itemActivations.every(isActivationRecord)))
    && (value.activationEvents === undefined || (object(value.activationEvents) && Object.entries(value.activationEvents).every(([key, list]) =>
      activationKey(key) && Array.isArray(list) && list.length <= 200 && list.every(activationKey))))
    && (value.rechargedToday === undefined || value.rechargedToday === true)
    && (value.activationTurn === undefined || (object(value.activationTurn) && count(value.activationTurn.turn)
      && (value.activationTurn.open === undefined || value.activationTurn.open === true)));
}
const idString = (value: unknown) => typeof value === 'string' && value.length >= 1 && value.length <= 100;
function isActiveSpell(value: unknown): boolean {
  return object(value) && idString(value.key) && idString(value.spellId) && whole(value.casterLevel, 1, 40)
    && (value.dc === undefined || whole(value.dc, 1, 99)) && (value.by === 'self' || value.by === 'ally')
    && (value.classId === undefined || idString(value.classId)) && (value.rounds === undefined || whole(value.rounds, 1, 1_000_000))
    && (value.concentrating === undefined || value.concentrating === true) && (value.charges === undefined || whole(value.charges, 1))
    && (value.origin === undefined || (object(value.origin) && idString(value.origin.classId) && whole(value.origin.index, 0)));
}
function isCombatSession(value: Record<string, unknown>): boolean {
  return isActivationSession(value)
    && (value.activeSpells === undefined || (Array.isArray(value.activeSpells) && value.activeSpells.length <= 50 && value.activeSpells.every(isActiveSpell)))
    && (value.rounds === undefined || (object(value.rounds) && Object.values(value.rounds).every(positive)))
    && (value.amounts === undefined || (object(value.amounts) && Object.values(value.amounts).every(positive)))
    && (value.ongoing === undefined || isDamageList(value.ongoing))
    && (value.reminders === undefined || isDamageList(value.reminders))
    && (value.encounter === undefined || (object(value.encounter) && positive(value.encounter.round) && typeof value.encounter.acted === 'boolean'))
    && (value.options === undefined || (object(value.options)
      && Object.entries(value.options).every(([id, state]) => optionId.test(id) && (state === 'turn' || state === 'kept'))))
    && (value.stateRounds === undefined || (object(value.stateRounds) && Object.values(value.stateRounds).every(count)))
    && (value.difficultTerrain === undefined || typeof value.difficultTerrain === 'boolean')
    && (value.companion === undefined || (object(value.companion) && count(value.companion.damage) && count(value.companion.nonlethal)))
    && (value.mounted === undefined || isMounted(value.mounted));
}
function isMounted(value: unknown): boolean {
  return object(value) && (value.mount === 'companion' || value.mount === 'other')
    && (value.speed === undefined || whole(value.speed, 5, 120))
    && (value.key === undefined || (typeof value.key === 'string' && value.key.length > 0 && value.key.length <= 120))
    && (value.move === undefined || value.move === 'double' || value.move === 'run');
}
function isHouse(value: unknown): boolean {
  return object(value) && (value.freeAmmo === undefined || typeof value.freeAmmo === 'boolean')
    && (value.fullHpRest === undefined || typeof value.fullHpRest === 'boolean')
    && (value.firearms === undefined || value.firearms === 'commonplace' || value.firearms === 'everywhere');
}
const witchHexLabel = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;

function isWitchHexSession(value: unknown): boolean {
  return object(value) && Number.isSafeInteger(value.minute) && (value.minute as number) >= 0
    && Array.isArray(value.cooldowns) && value.cooldowns.length <= 256
    && value.cooldowns.every((row) => object(row) && typeof row.hexId === 'string' && witchHexLabel(row.label)
      && Number.isSafeInteger(row.untilMinute) && (row.untilMinute as number) > (value.minute as number))
    && (value.dreamTargets === undefined || (Array.isArray(value.dreamTargets) && value.dreamTargets.length <= 256
      && value.dreamTargets.every(witchHexLabel)));
}
function isShamanSession(value: unknown): boolean {
  return object(value) && Object.keys(value).every((key) => key === 'wanderingSpirit' || key === 'wanderingHexes')
    && (value.wanderingSpirit === undefined || idText(value.wanderingSpirit))
    && (value.wanderingHexes === undefined || (Array.isArray(value.wanderingHexes) && value.wanderingHexes.length <= 2 && value.wanderingHexes.every(idText)));
}
function isSession(value: unknown): boolean {
  return object(value) && isCombatSession(value) && count(value.damage) && count(value.nonlethal) && count(value.temp)
    && stringList(value.effects) && Array.isArray(value.custom) && value.custom.every(isCustomModifier)
    && object(value.spentUses) && Object.values(value.spentUses).every(count)
    && object(value.slotsUsed) && Object.values(value.slotsUsed).every((used) => Array.isArray(used) && used.every(count))
    && typeof value.notes === 'string' && value.notes.length <= 10000
    && (value.grit === undefined || (object(value.grit) && Object.keys(value.grit).every((key) => ['points', 'signatureUsed', 'noNameRounds'].includes(key))
      && whole(value.grit.points, 0) && (value.grit.signatureUsed === undefined || value.grit.signatureUsed === true)
      && (value.grit.noNameRounds === undefined || whole(value.grit.noNameRounds, 1))))
    && (value.magus === undefined || isMagusSession(value.magus))
    && (value.shaman === undefined || isShamanSession(value.shaman))
    && (value.alchemist === undefined || (object(value.alchemist)
      && Object.keys(value.alchemist).every((key) => key === 'dose' || key === 'active')
      && (value.alchemist.dose === undefined || validMutagenDose(value.alchemist.dose))
      && (value.alchemist.active === undefined || (validMutagenDose(value.alchemist.active)
        && whole((value.alchemist.active as unknown as Record<string, unknown>).roundsLeft, 1, 12000)))))
    && (value.witchHexes === undefined || isWitchHexSession(value.witchHexes))
    && (value.afflictions === undefined || (Array.isArray(value.afflictions) && value.afflictions.length <= 50 && value.afflictions.every(isAffliction)))
    && (value.abilityDamage === undefined || isAbilityLoss(value.abilityDamage))
    && (value.abilityDrain === undefined || isAbilityLoss(value.abilityDrain));
}
const idText = (value: unknown) => typeof value === 'string' && value.length >= 1 && value.length <= 120;
const isoTime = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
const lossTargets = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'hp'];
const afflictionUnits = ['round', 'minute', 'hour', 'day'];
function isAbilityLoss(value: unknown): boolean {
  return object(value) && Object.entries(value).every(([ability, amount]) => (abilities as readonly string[]).includes(ability) && whole(amount, 1, 99));
}
function isAffliction(value: unknown): boolean {
  if (!object(value)) return false;
  const every = value.every;
  return idText(value.id) && typeof value.name === 'string' && value.name.trim().length >= 1 && value.name.length <= 80
    && (value.itemId === undefined || idText(value.itemId)) && whole(value.dc, 1, 200) && whole(value.doses, 1, 99)
    && (value.phase === 'initial' || value.phase === 'ongoing')
    && (every === undefined || (object(every) && whole(every.count, 1, 60) && afflictionUnits.includes(every.unit as string)))
    && (value.left === undefined || whole(value.left, 0, 10_000)) && (value.total === undefined || whole(value.total, 1, 10_000))
    && (value.cure === undefined || whole(value.cure, 1, 5)) && whole(value.streak, 0, 10_000) && whole(value.failures, 0, 10_000)
    && (value.onset === undefined || (typeof value.onset === 'string' && value.onset.length <= 80))
    && typeof value.effect === 'string' && value.effect.length <= 500
    && (value.damage === undefined || (Array.isArray(value.damage) && value.damage.length <= 10 && value.damage.every((entry) => object(entry)
      && lossTargets.includes(entry.target as string)
      && (whole(entry.amount, 1, 1000) || (typeof entry.amount === 'string' && /^\d+(?:d\d+)?$/.test(entry.amount)))
      && (entry.drain === undefined || (entry.drain === true && entry.target !== 'hp'))
      && (entry.when === undefined || entry.when === 'initial' || entry.when === 'secondary'))));
}
function uniqueIds(value: unknown, max: number): boolean {
  return Array.isArray(value) && value.length <= max && stringList(value)
    && value.every((id) => id.length > 0) && new Set(value).size === value.length;
}
function isMagusSession(value: unknown): boolean {
  if (!object(value) || Object.keys(value).some((key) => key !== 'enhancement' && key !== 'knowledge')) return false;
  const enhancement = value.enhancement;
  return (value.knowledge === undefined || uniqueIds(value.knowledge, 20))
    && (enhancement === undefined || (object(enhancement)
      && Object.keys(enhancement).every((key) => ['key', 'bonus', 'abilities', 'rounds'].includes(key))
      && typeof enhancement.key === 'string' && enhancement.key.length > 0
      && whole(enhancement.bonus, 0, 5) && whole(enhancement.rounds, 1, 10) && uniqueIds(enhancement.abilities, 10)));
}
function isSpells(value: unknown): boolean {
  return object(value) && stringList(value.favorites) && object(value.classes) && Object.entries(value.classes).every(([owner, entry]) =>
    object(entry) && Array.isArray(entry.prepared) && entry.prepared.every((row) => isPreparedSpell(row, owner))
    && Array.isArray(entry.saved) && entry.saved.every((set) => object(set) && typeof set.id === 'string'
      && typeof set.name === 'string' && set.name.length >= 1 && set.name.length <= 40
      && Array.isArray(set.prepared) && set.prepared.every((row) => isPreparedSpell(row, owner, true)))
    && (entry.basedOn === undefined || typeof entry.basedOn === 'string'));
}
const whole = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
function isCraftProject(value: unknown): boolean {
  if (!object(value) || typeof value.id !== 'string' || typeof value.startedAt !== 'string') return false;
  if (value.kind === 'alchemy') {
    return typeof value.itemId === 'string' && whole(value.quantity, 1, 99) && whole(value.targetCp, 0)
      && whole(value.progressCp, 0) && whole(value.originalMaterialsCp, 0) && whole(value.materialsCp, 0) && whole(value.checks, 0);
  }
  if (value.kind === 'gunsmithing') {
    return typeof value.itemId === 'string' && whole(value.quantity, 1, 999) && whole(value.materialsCp, 0)
      && whole(value.daysNeeded, 1) && whole(value.daysDone, 0);
  }
  if (value.kind === 'gunsmith-upgrade') {
    return typeof value.key === 'string' && value.key.length > 0 && typeof value.itemId === 'string' && value.quantity === 1
      && value.materialsCp === 30_000 && value.daysNeeded === 1 && value.daysDone === 0;
  }
  return value.kind === 'magic' && ['potion', 'scroll', 'wand'].includes(value.form as string)
    && typeof value.classId === 'string' && typeof value.spellId === 'string'
    && whole(value.spellLevel, 0, 9) && whole(value.casterLevel, 1, 20)
    && (value.spellKind === undefined || value.spellKind === 'arcane' || value.spellKind === 'divine')
    && typeof value.accelerated === 'boolean' && whole(value.basePrice, 0) && whole(value.componentCp, 0)
    && whole(value.materialsCp, 0) && whole(value.hoursNeeded, 1) && whole(value.hoursDone, 0) && whole(value.days, 0);
}
function isCrafting(value: unknown): boolean {
  return object(value) && (value.project === undefined || isCraftProject(value.project))
    && Array.isArray(value.history) && value.history.length <= 20 && value.history.every((record) => object(record)
      && typeof record.id === 'string' && typeof record.at === 'string' && typeof record.label === 'string'
      && ['crafted', 'failed', 'cursed', 'abandoned'].includes(record.outcome as string));
}
const trickIds: readonly string[] = companionTricks.map(({ id }) => id);
function isCompanionChoices(value: unknown): boolean {
  return object(value) && (value.name === undefined || (typeof value.name === 'string' && value.name.length <= 40))
    && (value.oracleMount === undefined || oracleMountIds.some((id) => id === value.oracleMount))
    && (value.increases === undefined || (Array.isArray(value.increases) && value.increases.length <= 4
      && value.increases.every((id) => abilities.includes(id as AbilityId))))
    && (value.feats === undefined || (stringList(value.feats) && (value.feats as string[]).length <= 10))
    && (value.tricks === undefined || (Array.isArray(value.tricks) && value.tricks.length <= trickIds.length
      && new Set(value.tricks).size === value.tricks.length && value.tricks.every((id) => trickIds.includes(id as string))))
    && (value.skillRanks === undefined || (object(value.skillRanks) && Object.values(value.skillRanks).every((rank) => whole(rank, 1, 20))))
    && (value.dexCon === undefined || value.dexCon === true);
}
function isSnapshots(value: unknown): value is CharacterSnapshot[] {
  return Array.isArray(value) && value.length <= snapshotLimit
    && Array.from(value).every((snapshot) =>
      object(snapshot) && typeof snapshot.id === 'string' && snapshot.id.length > 0
      && typeof snapshot.name === 'string' && snapshot.name.trim() === snapshot.name
      && snapshot.name.length > 0 && snapshot.name.length <= snapshotNameLimit
      && typeof snapshot.savedAt === 'string' && Number.isFinite(Date.parse(snapshot.savedAt))
      && object(snapshot.choices) && !('snapshots' in snapshot.choices) && !('homebrew' in snapshot.choices)
      && isChoices(snapshot.choices))
    && new Set(value.map(({ id }) => id)).size === value.length;
}
const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
function isInherentBonuses(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 60 && value.every((entry) => object(entry)
    && typeof entry.itemId === 'string' && entry.itemId.length <= 100 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(entry.itemId)
    && abilityKeys.includes(entry.ability as string) && whole(entry.value, 1, 5));
}
function isChoices(value: unknown): value is CharacterChoices {
  return isV3Choices(value) && ['gender', 'region', 'bio'].every((key) => typeof value[key] === 'string')
    && handednessOptions.some((option) => option === value.handedness)
    && stringList(value.favoredClassIds) && isAdvancement(value.advancement)
    && (value.activeStates === undefined || stringList(value.activeStates))
    && (value.inventory === undefined || isInventory(value.inventory))
    && (value.session === undefined || isSession(value.session))
    && (value.crafting === undefined || isCrafting(value.crafting))
    && (value.companion === undefined || isCompanionChoices(value.companion))
    && (value.house === undefined || isHouse(value.house))
    && (value.optionTaps === undefined || ['cycle', 'turn', 'kept'].includes(value.optionTaps as string))
    && (value.trackTurns === undefined || typeof value.trackTurns === 'boolean')
    && (value.returnComponents === undefined || typeof value.returnComponents === 'boolean')
    && (value.favoriteSkills === undefined || stringList(value.favoriteSkills))
    && (value.ruleChoices === undefined || (object(value.ruleChoices) && Object.values(value.ruleChoices).every(stringList)))
    && (value.inherentBonuses === undefined || isInherentBonuses(value.inherentBonuses))
    && (value.spells === undefined || isSpells(value.spells))
    && (value.homebrew === undefined || homebrewSourcesSchema.safeParse(value.homebrew).success)
    && (value.disabledSources === undefined || stringList(value.disabledSources))
    && (value.snapshots === undefined || isSnapshots(value.snapshots));
}
// Stays in code: migration defaults for records saved before these fields existed.
function addProfileAndHistory(choices: Record<string, unknown>): CharacterChoices {
  return {
    ...choices,
    gender: '', handedness: '', region: '', bio: '', divineConcept: '', advancement: [],
    favoredClassIds: choices.classId === 'fighter' || choices.classId === 'rogue' ? [choices.classId] : [],
  } as unknown as CharacterChoices;
}
function normalizePrevious(choices: Record<string, unknown>): CharacterChoices {
  return addProfileAndHistory({
    ...choices, alignment: '', hair: '', height: '', age: '', eyes: '', weight: '',
    generation: { method: 'manual' }, creationStep: null,
  });
}
function isPreviousRecord(value: unknown): value is RecordIdentity & { choices: Record<string, unknown> } {
  return isIdentity(value) && value.schemaVersion === 2 && isPreviousChoices(value.choices);
}
interface RecordIdentity {
  schemaVersion: number;
  id: string;
  rulesetVersion: string;
  sourceVersions: Record<string, string>;
}
function isIdentity(value: unknown): value is RecordIdentity & Record<string, unknown> {
  return object(value) && typeof value.id === 'string' && value.id.length > 0
    && typeof value.rulesetVersion === 'string' && stringMap(value.sourceVersions);
}
function isRecord(value: unknown): value is CharacterRecord {
  return isIdentity(value) && value.schemaVersion === SCHEMA_VERSION && isChoices(value.choices);
}
function sameSources(left: Record<string, string>, right: Record<string, string>): boolean {
  return Object.keys(left).length === Object.keys(right).length
    && Object.entries(left).every(([id, version]) => right[id] === version);
}
function isLegacyRecord(value: unknown): value is RecordIdentity & { choices: Record<string, unknown> } {
  return isIdentity(value) && value.schemaVersion === 1
    && value.rulesetVersion === 'pf1e:level-1:1' && sameSources(value.sourceVersions, { core: '1.0.0' })
    && isBaseChoices(value.choices)
    && (value.choices.racialAbility === '' || abilities.includes(value.choices.racialAbility as AbilityId))
    && ['', 'hp', 'skill'].includes(value.choices.favoredBonus as string)
    && stringMap(value.choices.feats) && stringList(value.choices.bonusLanguages);
}
function migrateLegacyChoices(value: RecordIdentity & { choices: Record<string, unknown> }): CharacterChoices {
  const { name, raceId, classId, baseScores, skillRanks, racialAbility, favoredBonus, feats, bonusLanguages } = value.choices;
  const picks: Record<string, string[]> = {
    'human-adjustment': racialAbility ? [`racial-${racialAbility}`] : [],
    'favored-benefit': favoredBonus ? [`favored-${favoredBonus}`] : [],
    'bonus-languages': bonusLanguages as string[],
  };
  for (const [slot, feat] of Object.entries(feats as Record<string, string>)) {
    let key = slot;
    // Preserve malformed/inactive legacy keys as visible unknown slots. Never
    // overwrite a standard pick or another original feat key while escaping.
    if (Object.hasOwn(picks, key)) {
      do { key = `legacy-feat:${key}`; } while (Object.hasOwn(feats as object, key) || Object.hasOwn(picks, key));
    }
    Object.defineProperty(picks, key, { value: feat ? [feat] : [], enumerable: true, writable: true, configurable: true });
  }
  return normalizePrevious({ name, raceId, classId, baseScores, skillRanks, picks });
}
function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Browser storage is unavailable.';
}

/** Browser-local characters with revision checks for edits from multiple tabs. */
export function createCharacterStorage(options: StorageOptions) {
  const sourceVersions = { ...options.sourceVersions };
  function normalizeRecord(value: unknown): CharacterRecord | undefined {
    if (!isIdentity(value)) return;
    const currentRules = value.rulesetVersion === options.rulesetVersion;
    const exactSources = sameSources(value.sourceVersions, sourceVersions);
    const compatibleCore = currentRules && typeof sourceVersions.core === 'string'
      && value.sourceVersions.core === sourceVersions.core
      && Object.entries(value.sourceVersions).every(([id, version]) => !Object.hasOwn(sourceVersions, id) || sourceVersions[id] === version);
    if (isRecord(value) && currentRules && (exactSources || compatibleCore)) return value;
    const knownStarter = sameSources(value.sourceVersions, { core: '1.0.0' })
      && (options.rulesetVersion === 'pf1e:advancement:1' && sourceVersions.core === '2.0.0'
        || options.rulesetVersion === 'pf1e:level-1:2' && sourceVersions.core === '1.0.0');
    let choices: CharacterChoices | undefined;
    if (knownStarter && isLegacyRecord(value)) choices = migrateLegacyChoices(value);
    if ((knownStarter && value.rulesetVersion === 'pf1e:level-1:2') || (currentRules && exactSources)) {
      if (isPreviousRecord(value)) choices = normalizePrevious(value.choices);
      if (value.schemaVersion === 3 && isV3Choices(value.choices)) choices = addProfileAndHistory(value.choices);
    }
    if (choices) return {
      schemaVersion: SCHEMA_VERSION, id: value.id, rulesetVersion: options.rulesetVersion,
      sourceVersions: { ...sourceVersions }, choices,
    };
  }
  const queues = new Map<string, Promise<unknown>>();
  function enqueue<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const previous = queues.get(id) ?? Promise.resolve();
    const result = previous.then(operation);
    const settled = result.then(() => undefined, () => undefined);
    queues.set(id, settled);
    void settled.then(() => { if (queues.get(id) === settled) queues.delete(id); });
    return result;
  }
  async function open(): Promise<IDBDatabase> {
    const factory = options.indexedDB ?? globalThis.indexedDB;
    if (!factory) throw new Error('Browser storage is unavailable. Your current form is not saved.');
    return new Promise((resolve, reject) => {
      const request = factory.open(options.databaseName ?? 'featforge', DATABASE_VERSION);
      let settled = false;
      request.onupgradeneeded = () => {
        const db = request.result;
        const tx = request.transaction!;
        if (!db.objectStoreNames.contains('sync')) db.createObjectStore('sync', { keyPath: 'id' });
        const oldStore = db.objectStoreNames.contains('characters') ? tx.objectStore('characters') : db.createObjectStore('characters');
        const roster = db.objectStoreNames.contains('roster') ? tx.objectStore('roster') : db.createObjectStore('roster', { keyPath: 'id' });
        const current = oldStore.get('current');
        current.onsuccess = () => {
          const value: unknown = current.result;
          if (value === undefined) return;
          const record = normalizeRecord(value);
          if (record) {
            try {
              const add = roster.add({ id: record.id, revision: 1, record } satisfies StoredCharacter);
              add.onsuccess = () => oldStore.delete('current');
              add.onerror = (event) => {
                // Retain the legacy bytes and let the database upgrade finish if an
                // earlier roster row already owns this ID.
                if (add.error?.name === 'ConstraintError') event.preventDefault();
              };
            } catch {
              // A synchronous storage failure must roll back the whole upgrade,
              // including store creation, so the original v1 record can be retried.
              tx.abort();
            }
          }
        };
      };
      request.onsuccess = () => {
        if (settled) { request.result.close(); return; }
        settled = true;
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => { if (!settled) { settled = true; reject(request.error ?? new Error('Unable to open browser storage.')); } };
      request.onblocked = () => { if (!settled) { settled = true; reject(new Error('Browser storage upgrade is blocked by another open tab. Close old FeatForge tabs and retry.')); } };
    });
  }
  async function transact<T>(mode: IDBTransactionMode, action: (tx: IDBTransaction) => IDBRequest<T>, stores: string | string[] = 'roster'): Promise<T> {
    let db: IDBDatabase | undefined;
    try {
      db = await open();
      return await new Promise<T>((resolve, reject) => {
        const tx = db!.transaction(stores, mode);
        let value: T;
        let failure: unknown;
        try {
          const request = action(tx);
          request.addEventListener('success', () => { value = request.result; });
          request.onerror = () => { failure = request.error; };
        } catch (error) { failure = error; tx.abort(); }
        tx.oncomplete = () => resolve(value!);
        tx.onerror = () => reject(failure ?? tx.error);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Storage transaction aborted.'));
      });
    } finally {
      db?.close();
    }
  }
  function readStored(entry: unknown, id: string): StoredCharacter | undefined {
    if (!object(entry) || entry.id !== id || typeof entry.revision !== 'number'
      || !Number.isSafeInteger(entry.revision) || entry.revision < 1) return;
    const record = normalizeRecord(entry.record);
    if (record?.id === id) return { id, revision: entry.revision, record };
  }
  function makeRecord(id: string, choices: CharacterChoices): CharacterRecord {
    if (!id) throw new Error('A character ID is required.');
    if (!isChoices(choices)) throw new Error('The current choices cannot be saved because their format is invalid.');
    return { schemaVersion: SCHEMA_VERSION, id, rulesetVersion: options.rulesetVersion, sourceVersions: { ...sourceVersions }, choices: structuredClone(choices) };
  }
  async function snapshotSave(id: string, expectedRevision: number, choices: CharacterChoices, create: boolean) {
    let conflict = false;
    let writeFailure: unknown;
    try {
      const snapshot = structuredClone(choices);
      return await enqueue(id, async () => {
        const record = makeRecord(id, snapshot);
        await transact<StoredCharacter | undefined>('readwrite', (tx) => {
          const store = tx.objectStore('roster');
          if (create) {
            const request = store.add({ id, revision: 1, record } satisfies StoredCharacter);
            request.onerror = () => { conflict = request.error?.name === 'ConstraintError'; };
            return store.get(id);
          }
          const get = store.get(id);
          get.onsuccess = () => {
            const existing = readStored(get.result, id);
            if (!existing || existing.revision !== expectedRevision || expectedRevision === Number.MAX_SAFE_INTEGER) {
              conflict = true;
              tx.abort();
              return;
            }
            try {
              const put = store.put({ id, revision: expectedRevision + 1, record } satisfies StoredCharacter);
              put.onerror = () => { writeFailure = put.error; };
            } catch (error) {
              writeFailure = error;
              tx.abort();
            }
          };
          return get;
        });
        const revision = create ? 1 : expectedRevision + 1;
        options.onCommitted?.(id, revision);
        return { ok: true as const, record: structuredClone(record), revision };
      });
    } catch (error) {
      return conflict
        ? { ok: false as const, reason: 'conflict' as const, message: 'This character changed in another tab. Reload it or return to the roster.' }
        : { ok: false as const, reason: 'error' as const, message: message(writeFailure ?? error) };
    }
  }
  function readImport(text: string): { ok: true; choices: CharacterChoices } | { ok: false; message: string } {
    let wrapper: unknown;
    try { wrapper = JSON.parse(text); } catch { return { ok: false, message: "This file isn't valid JSON." }; }
    if (!object(wrapper) || wrapper.format !== 'cauldron-character' || wrapper.formatVersion !== 1) {
      return { ok: false, message: "This file isn't a Cauldron character export." };
    }
    const record = normalizeRecord(wrapper.record);
    if (!record) return { ok: false, message: "This character uses a format or rules this version of Cauldron can't read." };
    return { ok: true, choices: structuredClone(record.choices) };
  }
  function readImportFile(text: string): ImportFileResult {
    let wrapper: unknown;
    try { wrapper = JSON.parse(text); } catch { return { ok: false, message: "This file isn't valid JSON." }; }
    if (object(wrapper) && wrapper.format === 'cauldron-roster' && wrapper.formatVersion === 1 && Array.isArray(wrapper.characters)) {
      const characters: CharacterChoices[] = [];
      const skipped: number[] = [];
      wrapper.characters.forEach((entry, index) => {
        const record = normalizeRecord(entry);
        if (record) characters.push(structuredClone(record.choices));
        else skipped.push(index + 1);
      });
      return { ok: true, characters, skipped };
    }
    if (object(wrapper) && wrapper.format === 'cauldron-roster') return { ok: false, message: "This file isn't a Cauldron character export." };
    const single = readImport(text);
    return single.ok ? { ok: true, characters: [single.choices], skipped: [] } : single;
  }
  async function replaceFromSync(id: string, record: CharacterRecord): Promise<SaveResult> {
    if (record.id !== id) return { ok: false, reason: 'error', message: 'The synced record belongs to a different character.' };
    let writeFailure: unknown;
    try {
      return await enqueue(id, async () => {
        const normalized = normalizeRecord(structuredClone(record));
        if (!normalized || normalized.id !== id) throw new Error('The synced record cannot be read by this version of Cauldron.');
        let revision = 1;
        await transact<unknown>('readwrite', (tx) => {
          const store = tx.objectStore('roster');
          const get = store.get(id);
          get.onsuccess = () => {
            const existing = get.result === undefined ? undefined : readStored(get.result, id);
            revision = existing ? existing.revision + 1 : 1;
            try {
              const put = store.put({ id, revision, record: normalized } satisfies StoredCharacter);
              put.onerror = () => { writeFailure = put.error; };
            } catch (error) {
              writeFailure = error;
              tx.abort();
            }
          };
          return get;
        });
        options.onCommitted?.(id, revision);
        return { ok: true as const, record: structuredClone(normalized), revision };
      });
    } catch (error) {
      return { ok: false, reason: 'error', message: message(writeFailure ?? error) };
    }
  }
  return {
    readRecord: (value: unknown): CharacterRecord | undefined => normalizeRecord(value),
    readImportFile,
    replaceFromSync,
    getSync: (id: string) => transact<SyncLink | undefined>('readonly', (tx) => tx.objectStore('sync').get(id), 'sync'),
    listSync: () => transact<SyncLink[]>('readonly', (tx) => tx.objectStore('sync').getAll(), 'sync'),
    putSync: async (link: SyncLink) => { await transact<IDBValidKey>('readwrite', (tx) => tx.objectStore('sync').put(link), 'sync'); },
    removeSync: async (id: string) => { await transact<undefined>('readwrite', (tx) => tx.objectStore('sync').delete(id), 'sync'); },
    exportRecord: (id: string, choices: CharacterChoices): CharacterRecord => makeRecord(id, choices),
    readImport,
    list: async () => {
      try {
        const entries = await transact<StoredCharacter[]>('readonly', (tx) => tx.objectStore('roster').getAll());
        const characters: CharacterSummary[] = entries.flatMap((entry) => {
          const stored = typeof entry?.id === 'string' ? readStored(entry, entry.id) : undefined;
          return stored ? [{ id: stored.id, choices: stored.record.choices }] : [];
        })
          .sort((a, b) => a.choices.name.localeCompare(b.choices.name) || a.id.localeCompare(b.id));
        let recovery: string | undefined;
        const raw = await transact<unknown>('readonly', (tx) => tx.objectStore('characters').get('current'), ['roster', 'characters']);
        if (raw !== undefined || entries.length !== characters.length) recovery = 'Some saved data needs recovery and has been preserved.';
        return { status: 'listed' as const, characters, ...(recovery ? { recovery } : {}) };
      } catch (error) { return { status: 'error' as const, message: message(error) }; }
    },
    load: async (id: string) => {
      try {
        const stored = await transact<StoredCharacter | undefined>('readonly', (tx) => tx.objectStore('roster').get(id));
        const recovery = { status: 'recovery' as const, reason: 'This character uses an unsupported format or different rules and has been preserved.' };
        if (stored === undefined) {
          const raw = await transact<unknown>('readonly', (tx) => tx.objectStore('characters').get('current'), 'characters');
          return object(raw) && raw.id === id ? recovery : { status: 'missing' as const };
        }
        const normalized = readStored(stored, id);
        if (!normalized) return recovery;
        return { status: 'restored' as const, record: structuredClone(normalized.record), revision: normalized.revision };
      } catch (error) { return { status: 'error' as const, message: message(error) }; }
    },
    remove: (id: string, expectedRevision: number | null) => enqueue<RemoveResult>(id, async () => {
      let conflict = false;
      let writeFailure: unknown;
      try {
        await transact<StoredCharacter | undefined>('readwrite', (tx) => {
          const store = tx.objectStore('roster');
          const get = store.get(id);
          get.onsuccess = () => {
            if (get.result === undefined) {
              tx.objectStore('sync').delete(id);
              return;
            }
            const existing = readStored(get.result, id);
            if (!existing || existing.revision !== expectedRevision) {
              conflict = true;
              tx.abort();
              return;
            }
            try {
              const remove = store.delete(id);
              remove.onerror = () => { writeFailure = remove.error; };
              tx.objectStore('sync').delete(id);
            } catch (error) {
              writeFailure = error;
              tx.abort();
            }
          };
          return get;
        }, ['roster', 'sync']);
        return { ok: true };
      } catch (error) {
        return conflict
          ? { ok: false, reason: 'conflict', message: 'This character changed in another tab. Reload it before deleting.' }
          : { ok: false, reason: 'error', message: message(writeFailure ?? error) };
      }
    }),
    create: (id: string, choices: CharacterChoices) => snapshotSave(id, 0, choices, true),
    save: (id: string, expectedRevision: number, choices: CharacterChoices) => snapshotSave(id, expectedRevision, choices, false),
  };
}
