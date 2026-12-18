import type {
  ActivationAction, ActivationDuration, ActivationEffect, ActivationOutcome, ActivationPlacement, ActivationResource, Armor, Catalog, CharacterEffect, Item,
  ItemActivation, Shield,
} from '../catalog/types';
import { emptySession, type ActivationRecord, type CharacterChoices, type Inventory, type InventoryEntry, type TableSession } from './character';
import { abilitySource, customName, endsOf, fixedOf, forWielder, withEnhancement, wielderVariant, type Wielder } from './customization';
import type { TransferredEnhancement } from './equipment';
import { allowedGrips, handsTaken, removeEntry, use, type Ids } from './inventory';
import { rechargeLevel, staffCasting, type casterClasses } from './staves';

/** Everything an activated-item action returns: the whole character update, or why nothing changed. */
export type ActivationResult = { ok: true; choices: CharacterChoices; note: string } | { ok: false; message: string };
const refuse = (message: string): { ok: false; message: string } => ({ ok: false, message });

const tracked = (choices: CharacterChoices) => choices.trackTurns !== false && choices.session?.encounter !== undefined;
const sessionOf = (choices: CharacterChoices) => choices.session ?? emptySession();

// ---------------------------------------------------------------------------------------------------------------------
// Powers of an owned entry
// ---------------------------------------------------------------------------------------------------------------------

export interface PowerRef {
  entry: InventoryEntry;
  item: Item;
  propertyId?: string;
  /** The power's owner: an item or a property. */
  ownerName: string;
  activation: ItemActivation;
  resources: Record<string, ActivationResource>;
}
/** Resource ids are kept per owner, so a property's resources never collide with the item's. */
export const resourceKey = (propertyId: string | undefined, resource: string) => propertyId ? `${propertyId}/${resource}` : resource;
export const powerId = (entryKey: string, propertyId: string | undefined, power: string) => [entryKey, propertyId, power].filter(Boolean).join(':');

/** Who holds the character's items, for fixed wielder variants such as Mail of malevolence's unrighteous form. */
export function choicesWielder(choices: CharacterChoices): Wielder {
  return {
    classIds: new Set([choices.classId, ...choices.advancement.map(({ classId }) => classId)].filter(Boolean)),
    raceId: choices.raceId, alignment: choices.alignment,
  };
}

export function powersOf(catalog: Catalog, entry: InventoryEntry, wielder?: Wielder): PowerRef[] {
  const item = catalog.items.find(({ id }) => id === entry.itemId);
  if (!item) return [];
  const refs: PowerRef[] = (item.activations ?? []).map((activation) => ({
    entry, item, ownerName: customName(catalog, entry), activation, resources: item.activationResources ?? {},
  }));
  const hidden = new Set(item.type === 'weapon' ? item.hidesPropertyPowers ?? [] : []);
  const propertyIds = new Set([...entry.abilities ?? [], ...entry.second?.abilities ?? [], ...fixedOf(item)?.abilities ?? [],
    ...wielderVariant(item, wielder)?.abilities ?? []]);
  for (const id of propertyIds) {
    if (hidden.has(id)) continue;
    const property = abilitySource(catalog, item).itemAbilities.find((ability) => ability.id === id);
    for (const activation of property?.activations ?? []) {
      refs.push({ entry, item, propertyId: id, ownerName: property!.name, activation, resources: property!.activationResources ?? {} });
    }
  }
  return refs;
}
/** The enhancement bonus and the end of the weapon, armor or shield end that holds a property. */
export function propertyEnd(catalog: Catalog, entry: InventoryEntry, propertyId: string | undefined, wielder?: Wielder): { enhancement: number; end: 0 | 1 } | undefined {
  const item = catalog.items.find(({ id }) => id === entry.itemId);
  if (!item || !propertyId) return undefined;
  const ends = endsOf(catalog, forWielder(item, entry, wielder), item);
  const end = ends.findIndex(({ abilities }) => abilities.some(({ id }) => id === propertyId));
  return end < 0 ? undefined : { enhancement: ends[end]!.enhancement, end: end as 0 | 1 };
}

/** What active Defending and Guardian records took off each weapon's lines, by entry key. */
export function transferredEnhancements(catalog: Catalog, choices: CharacterChoices): Map<string, TransferredEnhancement> {
  const result = new Map<string, TransferredEnhancement>();
  for (const record of choices.session?.itemActivations ?? []) {
    if (record.kind !== 'active' || !record.propertyId) continue;
    const property = catalog.itemAbilities.find(({ id }) => id === record.propertyId);
    const value = record.sheet?.[0] && 'value' in record.sheet[0] ? record.sheet[0].value : undefined;
    const entry = choices.inventory?.entries.find(({ key }) => key === record.entryKey);
    const end = entry && propertyEnd(catalog, entry, record.propertyId, choicesWielder(choices));
    if (!property?.weapon?.transfer || typeof value !== 'number' || !end) continue;
    result.set(record.entryKey, { value, label: `${property.name} (moved)`, end: end.end });
  }
  return result;
}

export const allPowers = (catalog: Catalog, inventory: Inventory | undefined, wielder?: Wielder) =>
  (inventory?.entries ?? []).flatMap((entry) => powersOf(catalog, entry, wielder));

export function findPower(catalog: Catalog, choices: CharacterChoices, entryKey: string, propertyId: string | undefined, power: string) {
  const entry = choices.inventory?.entries.find(({ key }) => key === entryKey);
  return entry && powersOf(catalog, entry, choicesWielder(choices)).find((ref) => ref.propertyId === propertyId && ref.activation.id === power);
}

/** Why the entry can't start a power from where it is, if it can't. */
export function placementProblem(ref: Pick<PowerRef, 'entry' | 'item' | 'activation'>, placement: ActivationPlacement | undefined = ref.activation.placement): string | undefined {
  const { entry, item } = ref;
  if (entry.location === 'stored') return `Take ${item.name} out of storage first.`;
  const equipped = entry.location === 'equipped';
  switch (placement) {
    case 'worn': return equipped ? undefined : `Wear ${item.name} first.`;
    case 'wielded': return equipped && (item.type !== 'weapon' || entry.grip) ? undefined : `Wield ${item.name} first.`;
    case 'held': return equipped && !entry.worn ? undefined : `Hold ${item.name} first.`;
    default: return undefined;
  }
}

export function balanceOf(entry: InventoryEntry, propertyId: string | undefined, resources: Record<string, ActivationResource>, resource: string): number {
  const definition = resources[resource];
  if (!definition) return 0;
  return entry.activationState?.balances?.[resourceKey(propertyId, resource)] ?? definition.capacity;
}
function withBalance(inventory: Inventory, entryKey: string, key: string, value: number): Inventory {
  return {
    ...inventory, entries: inventory.entries.map((entry) => entry.key !== entryKey ? entry
      : { ...entry, activationState: { ...entry.activationState, balances: { ...entry.activationState?.balances, [key]: value } } }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------------------------------

const actionNames: Record<ActivationAction['kind'], string> = {
  free: 'Free action', swift: 'Swift action', immediate: 'Immediate action', move: 'Move action', standard: 'Standard action',
  'full-round': 'Full-round action', minutes: 'Minutes', trigger: 'When it happens', 'at-will': 'At will',
};
export const actionText = (action: ActivationAction) => action.text ?? actionNames[action.kind];
export const diceBounds = (duration: Extract<ActivationDuration, { kind: 'dice' }>) =>
  ({ min: duration.count + (duration.bonus ?? 0), max: duration.count * duration.sides + (duration.bonus ?? 0) });
export const diceText = (duration: Extract<ActivationDuration, { kind: 'dice' }>) =>
  `${duration.count}d${duration.sides}${duration.bonus ? `+${duration.bonus}` : ''}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
function perLevelRounds(duration: Extract<ActivationDuration, { kind: 'per-level' }>, casterLevel = 0) {
  return (duration.bonus ?? 0) + duration.perLevel * Math.floor(Math.max(casterLevel, duration.casterLevel) / (duration.every ?? 1));
}

function concentrationRounds(duration: Extract<ActivationDuration, { kind: 'concentration' }>, casterLevel = 0) {
  const level = Math.max(casterLevel, duration.casterLevel ?? 0);
  return { max: duration.maxPerLevel ? duration.maxPerLevel * level : duration.max,
    tail: duration.tailPerLevel ? duration.tailPerLevel * level : duration.tail };
}

export function durationText(duration: ActivationDuration, casterLevel?: number): string {
  switch (duration.kind) {
    case 'rounds': return plural(duration.rounds, 'round');
    case 'dice': return `${diceText(duration)} rounds`;
    case 'per-level': return plural(perLevelRounds(duration, casterLevel), 'round');
    case 'turn-boundary': return `until the ${duration.boundary} of your next turn`;
    case 'concentration': {
      const { max, tail } = concentrationRounds(duration, casterLevel);
      return ['concentration', max ? `up to ${plural(max, 'round')}` : '', tail ? `then ${plural(tail, 'round')}` : ''].filter(Boolean).join(', ');
    }
    case 'round-pool': return 'rounds from the pool';
    case 'charges-left': return 'rounds equal to charges left';
    case 'until-dismissed': return 'until dismissed';
  }
}
const resourceUnit = (definition: ActivationResource, id?: string) =>
  id === 'minutes' ? 'minute' : id === 'charges' || definition.kind === 'charges' ? 'charge' : definition.kind === 'round-pool' ? 'round' : 'use';

export function resourceText(definition: ActivationResource, left: number, id?: string): string {
  const unit = resourceUnit(definition, id);
  const reset = definition.kind === 'round-pool' ? (definition.reset === 'rest' ? ' per day' : '')
    : definition.reset === 'rest' ? ' per day' : definition.reset === 'event' ? ` per ${definition.event ?? 'event'}` : '';
  return `${left} of ${definition.capacity} ${unit}s left${reset}`;
}

/** Counters for the Inventory page: what each resource of an entry has left. */
export function counterNotes(catalog: Catalog, entry: InventoryEntry, wielder?: Wielder): string[] {
  return powersOf(catalog, entry, wielder).flatMap(({ propertyId, resources }) => Object.entries(resources).map(([id, definition]) => ({ id, definition, propertyId })))
    .filter(({ id, propertyId }, index, all) => all.findIndex((other) => other.id === id && other.propertyId === propertyId) === index)
    .map(({ id, definition, propertyId }) => resourceText(definition, balanceOf(entry, propertyId, { [id]: definition }, id), id));
}

// ---------------------------------------------------------------------------------------------------------------------
// Rows for the table
// ---------------------------------------------------------------------------------------------------------------------

export interface ActivationRow {
  id: string;
  entryKey: string;
  propertyId?: string;
  power: string;
  itemName: string;
  name: string;
  action: string;
  rules: string;
  /** Plain-language duration of each outcome's effects. */
  durations: string[];
  resource?: string;
  casting?: ReturnType<typeof staffCasting> & { level: number };
  forms?: { id?: string; label: string; action: string }[];
  formName?: string;
  /** Worn armor or a shield with modes: the modes it can switch to, and the current one. */
  modes?: { id: string; label: string; action: string }[];
  modeName?: string;
  /** Set when the power can't start now. */
  unmet?: string;
  trigger?: string;
  outcomes: { id: string; name: string; rules?: string; roll?: { min: number; max: number; label: string }; targets: number }[];
  records: ActivationRecord[];
  active: boolean;
  /** Recovery that happens at the table and the first row that shows it. */
  recovery?: { resource: string; kind: 'restore' | 'recharge'; label: string };
  /** A table event that gives back one unit of the resource, such as the Bottle of shadows' kill. */
  gain?: { resource: string; label: string };
}

export function activationRows(catalog: Catalog, choices: CharacterChoices, casters: ReturnType<typeof casterClasses> = []): ActivationRow[] {
  const records = choices.session?.itemActivations ?? [];
  const shownRecovery = new Set<string>();
  const rows = allPowers(catalog, choices.inventory, choicesWielder(choices)).flatMap((ref): ActivationRow[] => {
    if (ref.entry.location === 'stored') return [];
    const { activation, entry } = ref;
    const casting = activation.spell && { ...staffCasting(catalog, casters, activation.spell), level: activation.spell.level };
    const level = rechargeLevel(ref.item);
    const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
    const rechargeLabel = `Recharge ${ref.ownerName}${level ? ` · ${level}${suffix}-level spell or slot` : ''}`;
    const id = powerId(entry.key, ref.propertyId, activation.id);
    const own = records.filter((record) => record.entryKey === entry.key && record.propertyId === ref.propertyId && record.power === activation.id);
    const placement = placementProblem(ref);
    if (placement && !own.length && (activation.placement === 'held' || activation.placement === 'wielded')) return [];
    const spend = activation.spend;
    const shown = spend ?? activation.outcomes.find((outcome) => outcome.spend)?.spend;
    const pool = activation.outcomes.flatMap(({ effects }) => effects).find(({ duration }) => duration.kind === 'round-pool');
    const poolResource = pool?.duration.kind === 'round-pool' ? pool.duration.resource : undefined;
    const resourceId = shown?.resource ?? poolResource ?? (ref.resources.charges?.kind === 'charges' ? 'charges' : undefined);
    const definition = resourceId ? ref.resources[resourceId] : undefined;
    const balance = resourceId ? balanceOf(entry, ref.propertyId, ref.resources, resourceId) : undefined;
    const cooldown = own.find(({ kind }) => kind === 'cooldown');
    const recoveryKey = `${entry.key}:${ref.propertyId ?? ''}:${resourceId ?? ''}`;
    const recoverable = definition && definition.kind !== 'round-pool' && (definition.reset === 'event' || definition.reset === 'recharge');
    const recovery = recoverable && !shownRecovery.has(recoveryKey) && resourceId
      ? { resource: resourceId, kind: definition.reset === 'recharge' ? 'recharge' as const : 'restore' as const,
        label: definition.reset === 'recharge' ? rechargeLabel : `Recover ${definition.event ?? 'allowance'}` } : undefined;
    const gain = recovery && definition && definition.kind !== 'round-pool' && definition.gain && (balance ?? 0) < definition.capacity
      ? { resource: recovery.resource, label: definition.gain } : undefined;
    if (recovery) shownRecovery.add(recoveryKey);
    // An empty round pool, such as a spent Hourglass of last chances, reads as such and can't start.
    const drained = poolResource !== undefined && poolResource === resourceId && balance === 0 && !own.some(({ kind }) => kind === 'active');
    const unmet = placement ?? (cooldown ? `Ready again in ${plural(cooldown.rounds ?? 0, 'round')}.` : drained ? `No ${definition?.kind === 'charges' ? 'charges' : 'rounds'} left` : undefined);
    return [{
      id, entryKey: entry.key, ...(ref.propertyId ? { propertyId: ref.propertyId } : {}), power: activation.id,
      itemName: ref.ownerName, name: activation.name, action: actionText(activation.action), rules: activation.rules,
      durations: [...new Set(activation.outcomes.flatMap(({ effects }) => effects.map(({ duration }) => durationText(duration, casting?.casterLevel))))],
      ...(casting ? { casting } : {}),
      ...(definition && balance !== undefined && !drained ? { resource: resourceText(definition, balance, resourceId) } : {}),
      ...(unmet ? { unmet } : {}),
      ...(activation.trigger ? { trigger: activation.trigger } : {}),
      outcomes: activation.outcomes.map((outcome) => {
        const dice = outcome.effects.map(({ duration }) => duration).find((duration) => duration.kind === 'dice');
        const targets = outcome.effects.filter(({ target }) => target === 'target').length;
        return { id: outcome.id, name: outcome.name ?? activation.name, rules: outcome.rules, targets,
          ...(dice?.kind === 'dice' ? { roll: { ...diceBounds(dice), label: diceText(dice) } } : {}) };
      }),
      records: own.filter(({ kind }) => kind !== 'cooldown'),
      active: own.some(({ kind }) => kind === 'active'),
      ...(recovery ? { recovery } : {}),
      ...(gain ? { gain } : {}),
    }];
  });
  for (const entry of choices.inventory?.entries ?? []) {
    if (entry.location !== 'equipped' || entry.worn) continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (!item || (item.type !== 'gear' && item.type !== 'weapon') || !item.weaponForms) continue;
    const current = item.weaponForms.find(({ id }) => id === entry.form);
    const forms: NonNullable<ActivationRow['forms']> = item.weaponForms
      .filter(({ id }) => id !== current?.id)
      .map((form) => ({ id: form.id, label: `Change to ${form.name}`, action: actionText(form.action) }));
    if (current) forms.push({ label: 'Change back', action: actionText({ kind: current.action.revert ?? current.action.kind }) });
    const formName = current?.name ?? item.name;
    const first = rows.find((row) => row.entryKey === entry.key);
    if (first) Object.assign(first, { forms, formName });
    else rows.push({ id: `${entry.key}:forms`, entryKey: entry.key, power: '', itemName: item.name, name: '', action: '',
      rules: '', durations: [], outcomes: [], records: [], active: false, forms, formName });
  }
  for (const entry of choices.inventory?.entries ?? []) {
    if (entry.location !== 'equipped') continue;
    const item = catalog.items.find(({ id }) => id === entry.itemId);
    if (!item || (item.type !== 'armor' && item.type !== 'shield') || !item.modes) continue;
    const current = currentMode(item, entry);
    const modes = item.modes.filter(({ id }) => id !== current.id).map((mode) => ({ id: mode.id, label: mode.name, action: actionText(mode.action) }));
    const first = rows.find((row) => row.entryKey === entry.key);
    if (first) Object.assign(first, { modes, modeName: current.name });
    else rows.push({ id: `${entry.key}:modes`, entryKey: entry.key, power: '', itemName: customName(catalog, entry), name: 'Mode',
      action: actionText(current.action), rules: '', durations: [], outcomes: [], records: [], active: false, modes, modeName: current.name });
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------------
// Starting a power
// ---------------------------------------------------------------------------------------------------------------------

export interface ActivateRequest {
  entryKey: string;
  casterLevel?: number;
  propertyId?: string;
  power: string;
  /** Required when the power has more than one outcome. */
  outcome?: string;
  /** The reported result for a rolled duration. */
  roll?: number;
  /** Names for the target effects, in order. */
  targets?: string[];
  /** Assigned when the form opens, so one confirmation counts once. */
  eventKey: string;
}

const eventKeyOf = (entryKey: string, propertyId: string | undefined, power: string) => powerId(entryKey, propertyId, power);

function recordFor(ref: PowerRef, outcome: ActivationOutcome, effect: ActivationEffect, session: TableSession, key: string,
  extra: { roll?: number; name?: string; casterLevel?: number; chargesLeft?: number; enhancement?: number }): ActivationRecord | undefined {
  const { entry, propertyId, activation } = ref;
  const { duration } = effect;
  const base = {
    key, kind: 'active' as const, itemId: entry.itemId, entryKey: entry.key, ...(propertyId ? { propertyId } : {}), power: activation.id, outcome: outcome.id,
    label: effect.label ?? `${ref.ownerName}: ${activation.name}`, ...(effect.condition ? { condition: effect.condition } : {}),
    ...(effect.sheet ? { sheet: effect.sheet.map((entry) => withEnhancement(entry, extra.enhancement ?? 0) as CharacterEffect) } : {}), ...(effect.suspends ? { suspends: effect.suspends } : {}), ...(effect.target === 'target' ? { target: { key, name: extra.name ?? effect.label ?? 'Target' } } : {}),
    clock: effect.clock, expiry: effect.expiry, duration,
  };
  switch (duration.kind) {
    case 'rounds': return { ...base, rounds: duration.rounds };
    case 'per-level': return { ...base, rounds: perLevelRounds(duration, extra.casterLevel) };
    case 'dice': return { ...base, rounds: extra.roll!, rolled: extra.roll! };
    case 'turn-boundary': return { ...base, boundary: duration.boundary, after: session.activationTurn?.turn ?? 0 };
    case 'concentration': {
      const { max, tail } = concentrationRounds(duration, extra.casterLevel);
      return { ...base, concentrating: true, ...(max ? { rounds: max } : {}), ...(tail ? { tail } : {}) };
    }
    case 'round-pool': return { ...base, pool: resourceKey(propertyId, duration.resource) };
    case 'charges-left': return extra.chargesLeft ? { ...base, rounds: extra.chargesLeft } : undefined;
    case 'until-dismissed': return base;
  }
}

/**
 * Starts a power or records a trigger: validates everything first, then spends, consumes and creates the records
 * together. A refusal leaves the character exactly as it was.
 */
export function activate(catalog: Catalog, choices: CharacterChoices, request: ActivateRequest, ids: Ids): ActivationResult {
  const inventory = choices.inventory;
  const ref = findPower(catalog, choices, request.entryKey, request.propertyId, request.power);
  if (!inventory || !ref) return refuse('That item is no longer in your inventory.');
  const { activation, entry, item } = ref;
  const problem = placementProblem(ref);
  if (problem) return refuse(problem);
  const session = sessionOf(choices);
  const events = eventKeyOf(entry.key, request.propertyId, activation.id);
  if (session.activationEvents?.[events]?.includes(request.eventKey)) return refuse('That was already recorded.');
  const allRecords = session.itemActivations ?? [];
  const mine = allRecords.filter((record) => record.entryKey === entry.key && record.propertyId === request.propertyId && record.power === activation.id);
  const cooldown = mine.find(({ kind }) => kind === 'cooldown');
  if (cooldown) return refuse(`${activation.name} is ready again in ${plural(cooldown.rounds ?? 0, 'round')}.`);

  const outcome = activation.outcomes.length === 1 ? activation.outcomes[0]! : activation.outcomes.find(({ id }) => id === request.outcome);
  if (!outcome) return refuse('Choose what happened.');
  const sustained = outcome.effects.some(({ duration }) => duration.kind === 'round-pool' || duration.kind === 'concentration' || duration.kind === 'until-dismissed');
  if (sustained && mine.some(({ kind, outcome: other }) => kind === 'active' && other === outcome.id)) return refuse(`${activation.name} is already active.`);

  // Another outcome of the same power that lasts until dismissed ends first.
  const records = allRecords.filter((record) => !(mine.includes(record) && record.kind === 'active' && record.duration.kind === 'until-dismissed' && record.outcome !== outcome.id));
  const dice = outcome.effects.map(({ duration }) => duration).find((duration) => duration.kind === 'dice');
  let roll: number | undefined;
  if (dice?.kind === 'dice') {
    const { min, max } = diceBounds(dice);
    roll = request.roll;
    if (roll === undefined || !Number.isInteger(roll) || roll < min || roll > max) return refuse(`Enter a result from ${min} to ${max}.`);
  }
  const spend = outcome.spend ?? activation.spend;
  const needs = new Map<string, number>();
  if (spend && spend.amount > 0) needs.set(spend.resource, spend.amount);
  for (const { duration } of outcome.effects) {
    if (duration.kind === 'round-pool') needs.set(duration.resource, (needs.get(duration.resource) ?? 0) + 1);
  }
  for (const [resource, amount] of needs) {
    const left = balanceOf(entry, request.propertyId, ref.resources, resource);
    const unit = resourceUnit(ref.resources[resource]!, resource);
    if (left < amount) return refuse(`${item.name} has ${plural(left, unit)} left.`);
  }

  // Everything is valid: change the character in one update.
  let next: Inventory = inventory;
  const consumed = outcome.consume === true;
  if (consumed && ref.resources.charges?.kind === 'charges') {
    const removed = removeEntry(next, entry.key, ref.ownerName, ids.at, ids.id);
    const log = removed.log.slice();
    log[log.length - 1] = {
      ...log[log.length - 1]!, kind: 'use', label: `Used ${ref.ownerName}`, itemId: item.id, quantity: 1, tableEffect: true,
    };
    next = { ...removed, log };
  } else if (consumed) {
    // A power that destroys its item, such as a weapon's sacrifice, spends one unit even when the item isn't a consumable.
    const used = use(next, catalog, entry.key, ids, { anyUnit: true });
    if (!used.ok) return refuse(used.message);
    const log = used.inventory.log.slice();
    log[log.length - 1] = { ...log[log.length - 1]!, tableEffect: true };
    next = { ...used.inventory, log };
  }
  for (const [resource, amount] of needs) {
    const key = resourceKey(request.propertyId, resource);
    const left = balanceOf(entry, request.propertyId, ref.resources, resource);
    if (next.entries.some(({ key: entryKey }) => entryKey === entry.key)) next = withBalance(next, entry.key, key, left - amount);
  }
  const names = request.targets ?? [];
  let targetIndex = 0;
  const created = outcome.effects.map((effect, index) => {
    const name = effect.target === 'target' ? names[targetIndex++]?.trim().slice(0, 40) || undefined : undefined;
    const resource = effect.duration.kind === 'charges-left' ? effect.duration.resource : undefined;
    const chargesLeft = resource ? balanceOf(entry, request.propertyId, ref.resources, resource) - (needs.get(resource) ?? 0) : undefined;
    return recordFor(ref, outcome, effect, session, `${ids.key}:${index}`, {
      roll, name, chargesLeft, casterLevel: request.casterLevel, enhancement: propertyEnd(catalog, entry, request.propertyId, choicesWielder(choices))?.enhancement,
    });
  }).filter((record) => record !== undefined);
  const cooldownRecord: ActivationRecord[] = activation.cooldown ? [{
    key: `${ids.key}:cooldown`, kind: 'cooldown', itemId: entry.itemId, entryKey: entry.key, ...(request.propertyId ? { propertyId: request.propertyId } : {}),
    power: activation.id, outcome: outcome.id, label: `${activation.name} cooldown`, clock: 'reported', expiry: [],
    duration: { kind: 'rounds', rounds: activation.cooldown.rounds }, rounds: activation.cooldown.rounds,
  }] : [];
  const seen = [...session.activationEvents?.[events] ?? [], request.eventKey];
  const nextSession: TableSession = {
    ...session, itemActivations: [...records, ...created, ...cooldownRecord],
    activationEvents: { ...session.activationEvents, [events]: session.encounter ? seen : [request.eventKey] },
  };
  const parts = [`${ref.ownerName}: ${outcome.name ?? activation.name}`];
  if (roll !== undefined) parts.push(`${roll} rounds`);
  const left = spend && spend.amount > 0 ? balanceOf(entry, request.propertyId, ref.resources, spend.resource) - spend.amount : undefined;
  const pooled = outcome.effects.find(({ duration }) => duration.kind === 'round-pool');
  if (pooled?.duration.kind === 'round-pool') {
    parts.push(`${balanceOf(entry, request.propertyId, ref.resources, pooled.duration.resource) - (needs.get(pooled.duration.resource) ?? 0)} rounds left`);
  } else if (left !== undefined) parts.push(`${left} left`);
  return { ok: true, choices: { ...choices, inventory: next, session: nextSession }, note: parts.join(' · ') };
}

// ---------------------------------------------------------------------------------------------------------------------
// Ending, advancing and renaming
// ---------------------------------------------------------------------------------------------------------------------

function replaceRecords(choices: CharacterChoices, itemActivations: ActivationRecord[]): CharacterChoices {
  const session = sessionOf(choices);
  const { itemActivations: _old, ...rest } = session;
  return { ...choices, session: itemActivations.length ? { ...rest, itemActivations } : rest };
}
const recordsOf = (choices: CharacterChoices) => choices.session?.itemActivations ?? [];

/** Changes the form of a held entry without changing its charges or identity. */
export function switchForm(catalog: Catalog, choices: CharacterChoices, entryKey: string, formId?: string): ActivationResult {
  const inventory = choices.inventory;
  const entry = inventory?.entries.find(({ key }) => key === entryKey);
  const item = entry && catalog.items.find(({ id }) => id === entry.itemId);
  if (!inventory || !entry || entry.location !== 'equipped' || entry.worn || !item
    || (item.type !== 'gear' && item.type !== 'weapon') || !item.weaponForms) {
    return refuse('Hold an item that can change form first.');
  }
  if (entry.form === formId) return refuse('That form is already active.');
  const form = item.weaponForms.find(({ id }) => id === formId);
  if (formId && !form) return refuse('That weapon form is unavailable.');
  const weapon = form ? catalog.items.find(({ id }) => id === form.weapon) : item;
  if (form && weapon?.type !== 'weapon') return refuse('That weapon form is unavailable.');
  const taken = handsTaken(inventory, catalog, entry.key);
  const allowed = weapon?.type === 'weapon' ? allowedGrips(weapon) : [];
  const grip = form && entry.grip && allowed.includes(entry.grip) ? entry.grip
    : taken.main && !taken.off && allowed.includes('off') ? 'off' : allowed[0];
  if (grip && (grip === 'two-handed' ? taken.main || taken.off : taken[grip])) return refuse('Free your other hand first.');
  const { form: _form, grip: _grip, ...fields } = entry;
  const updated: InventoryEntry = { ...fields, ...(form ? { form: form.id } : {}), ...(grip ? { grip } : {}) };
  return {
    ok: true, note: `${item.name} · ${form?.name ?? item.name}`,
    choices: { ...choices, inventory: { ...inventory, entries: inventory.entries.map((other) => other === entry ? updated : other) } },
  };
}

const currentMode = (item: Armor | Shield, entry: InventoryEntry) => item.modes!.find(({ id }) => id === entry.mode) ?? item.modes![0]!;

/** Changes the mode of worn armor or a shield, such as Invincible armor's form. The first mode applies when none is set. */
export function switchMode(catalog: Catalog, choices: CharacterChoices, entryKey: string, modeId: string): ActivationResult {
  const inventory = choices.inventory;
  const entry = inventory?.entries.find(({ key }) => key === entryKey);
  const item = entry && catalog.items.find(({ id }) => id === entry.itemId);
  if (!inventory || !entry || !item || (item.type !== 'armor' && item.type !== 'shield') || !item.modes) return refuse('That item has no modes.');
  if (entry.location !== 'equipped') return refuse(`Wear ${item.name} first.`);
  const mode = item.modes.find(({ id }) => id === modeId);
  if (!mode) return refuse('That mode is unavailable.');
  if (currentMode(item, entry).id === mode.id) return refuse('That mode is already active.');
  const updated: InventoryEntry = { ...entry, mode: mode.id };
  return {
    ok: true, note: `${item.name} · ${mode.name}`,
    choices: { ...choices, inventory: { ...inventory, entries: inventory.entries.map((other) => other === entry ? updated : other) } },
  };
}

/** Ends a combat-sustained effect or a reminder early. Unused rounds stay in the pool. */
export function deactivate(choices: CharacterChoices, key: string): ActivationResult {
  const record = recordsOf(choices).find((entry) => entry.key === key);
  if (!record) return refuse('That effect already ended.');
  if (record.concentrating && record.tail) return endConcentration(choices, key);
  return { ok: true, choices: replaceRecords(choices, recordsOf(choices).filter((entry) => entry.key !== key)), note: `${record.label} ended` };
}

/** Ends concentration. A source tail keeps the effect for its rounds. */
export function endConcentration(choices: CharacterChoices, key: string): ActivationResult {
  const record = recordsOf(choices).find((entry) => entry.key === key && entry.concentrating);
  if (!record) return refuse('That effect already ended.');
  const { concentrating: _c, tail, ...rest } = record;
  const records = recordsOf(choices).flatMap((entry): ActivationRecord[] => entry.key !== key ? [entry]
    : tail ? [{ ...rest, rounds: tail, label: `${record.label} (fading)` }] : []);
  return { ok: true, choices: replaceRecords(choices, records), note: tail ? `${record.label} ended · ${plural(tail, 'round')} left` : `${record.label} ended` };
}

/** The manual Advance 1 round control: one round of a fixed or reported timer, or the named turn boundary. */
export function advanceRound(choices: CharacterChoices, key: string): ActivationResult {
  const record = recordsOf(choices).find((entry) => entry.key === key);
  if (!record) return refuse('That effect already ended.');
  if (record.clock !== 'reported' && tracked(choices)) return refuse('Start my turn advances this one.');
  if (record.pool) return refuse('Use Spend 1 round for this one.');
  const left = record.rounds === undefined ? 0 : record.rounds - 1;
  const done = record.boundary !== undefined || (record.rounds !== undefined && left < 1);
  if (done && record.concentrating && record.tail) return endConcentration(choices, key);
  const records = recordsOf(choices).flatMap((entry): ActivationRecord[] => entry.key !== key ? [entry] : done ? [] : [{ ...entry, rounds: left }]);
  return { ok: true, choices: replaceRecords(choices, records), note: done ? `${record.label} ended` : `${record.label} · ${plural(left, 'round')} left` };
}

/** Spend 1 round: pays one pool round outside a tracked encounter. The effect ends when the pool is empty. */
export function spendRound(catalog: Catalog, choices: CharacterChoices, key: string): ActivationResult {
  const record = recordsOf(choices).find((entry) => entry.key === key && entry.pool);
  const entry = record && choices.inventory?.entries.find(({ key: entryKey }) => entryKey === record.entryKey);
  if (!record || !entry || !choices.inventory) return refuse('That effect already ended.');
  if (tracked(choices)) return refuse('Start my turn pays for rounds during an encounter.');
  const left = entry.activationState?.balances?.[record.pool!] ?? poolCapacity(catalog, entry, record, choicesWielder(choices));
  if (left < 1) {
    return { ok: true, choices: replaceRecords(choices, recordsOf(choices).filter(({ key: other }) => other !== key)), note: `${record.label} ended · no rounds left` };
  }
  const inventory = withBalance(choices.inventory, entry.key, record.pool!, left - 1);
  return { ok: true, choices: { ...choices, inventory }, note: `${record.label} · ${left - 1} rounds left` };
}
function poolCapacity(catalog: Catalog, entry: InventoryEntry, record: ActivationRecord, wielder: Wielder): number {
  const ref = powersOf(catalog, entry, wielder).find(({ propertyId, activation }) => propertyId === record.propertyId && activation.id === record.power);
  const resource = record.pool!.split('/').at(-1)!;
  return ref?.resources[resource]?.capacity ?? 0;
}

export function renameTarget(choices: CharacterChoices, key: string, name: string): CharacterChoices {
  const text = name.trim().slice(0, 40);
  if (!text) return choices;
  return replaceRecords(choices, recordsOf(choices).map((record) => record.key === key && record.target ? { ...record, target: { ...record.target, name: text } } : record));
}

/**
 * A printed recovery that happens at the table, such as sundown or a week passing: restores the resource. With `amount`,
 * the resource's `gain` event gives back that many units, up to its capacity.
 */
export function restore(catalog: Catalog, choices: CharacterChoices, entryKey: string, propertyId: string | undefined, resource: string, amount?: number): ActivationResult {
  const ref = choices.inventory && (powersOf(catalog, choices.inventory.entries.find(({ key }) => key === entryKey) ?? ({} as InventoryEntry), choicesWielder(choices)))
    .find((power) => power.propertyId === propertyId && power.resources[resource]);
  const definition = ref?.resources[resource];
  if (!ref || !definition || !choices.inventory) return refuse('That item is no longer in your inventory.');
  if (amount !== undefined) {
    if (definition.kind === 'round-pool' || !definition.gain) return refuse(`${ref.ownerName} doesn't recover that way.`);
    const left = balanceOf(ref.entry, propertyId, ref.resources, resource);
    if (left >= definition.capacity) return refuse(`${ref.ownerName} is already full.`);
    const next = Math.min(definition.capacity, left + amount);
    const inventory = withBalance(choices.inventory, entryKey, resourceKey(propertyId, resource), next);
    return { ok: true, choices: { ...choices, inventory }, note: `${ref.ownerName} · ${definition.gain} · ${next} of ${definition.capacity} left` };
  }
  if (definition.reset !== 'event') return refuse(`${ref.ownerName} doesn't recover that way.`);
  const inventory = withBalance(choices.inventory, entryKey, resourceKey(propertyId, resource), definition.capacity);
  return { ok: true, choices: { ...choices, inventory }, note: `${ref.ownerName} recovered ${definition.event ?? 'its allowance'}` };
}

/** Recharges a staff by one charge, at most once for the staff and once for the caster each day. The caller confirms the spell or slot spent. */
export function recharge(catalog: Catalog, choices: CharacterChoices, entryKey: string, propertyId: string | undefined, resource: string): ActivationResult {
  const entry = choices.inventory?.entries.find(({ key }) => key === entryKey);
  const ref = entry && powersOf(catalog, entry, choicesWielder(choices)).find((power) => power.propertyId === propertyId && power.resources[resource]);
  const definition = ref?.resources[resource];
  if (!entry || !ref || !definition || !choices.inventory || definition.kind !== 'charges' || definition.reset !== 'recharge') return refuse('That item has no recharge.');
  if (entry.activationState?.recharged) return refuse(`${ref.ownerName} already took a charge today.`);
  const session = sessionOf(choices);
  if (session.rechargedToday) return refuse('You already recharged a staff today.');
  const left = balanceOf(entry, propertyId, ref.resources, resource);
  if (left >= Math.min(10, definition.capacity)) return refuse(`${ref.ownerName} holds at most ${Math.min(10, definition.capacity)} charges.`);
  let inventory = withBalance(choices.inventory, entryKey, resourceKey(propertyId, resource), left + 1);
  inventory = { ...inventory, entries: inventory.entries.map((candidate) => candidate.key === entryKey ? { ...candidate, activationState: { ...candidate.activationState, recharged: true } } : candidate) };
  return { ok: true, choices: { ...choices, inventory, session: { ...session, rechargedToday: true } }, note: `${ref.ownerName} · ${left + 1} charges` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Turns, encounters, rest and changes to the inventory
// ---------------------------------------------------------------------------------------------------------------------

/** Takes `rounds` from a record; returns undefined when it ends. */
const tick = (record: ActivationRecord): ActivationRecord | undefined => {
  if (record.rounds === undefined) return record;
  if (record.rounds > 1) return { ...record, rounds: record.rounds - 1 };
  if (record.concentrating && record.tail) {
    const { concentrating: _c, tail, ...rest } = record;
    return { ...rest, rounds: tail, label: `${record.label} (fading)` };
  }
  return undefined;
};

/**
 * Called by Start my turn. The first turn only opens turn 1; later turns also count a round: owner pools pay one
 * round, fixed timers count down.
 */
export function startTurnActivations(catalog: Catalog, choices: CharacterChoices, roundAdvanced: boolean): { choices: CharacterChoices; notes: string[] } {
  const session = sessionOf(choices);
  if (!session.encounter) return { choices, notes: [] };
  // Only characters with activated items keep turn ordinals.
  const relevant = session.itemActivations?.length || (choices.inventory?.entries ?? []).some((entry) => powersOf(catalog, entry, choicesWielder(choices)).length);
  if (!relevant) return { choices, notes: [] };
  const notes: string[] = [];
  let next = choices;
  // A turn still open closes first.
  if (session.activationTurn?.open) next = endTurnActivations(catalog, next).choices;
  const ordinal = (next.session!.activationTurn?.turn ?? 0) + 1;
  next = { ...next, session: { ...next.session!, activationTurn: { turn: ordinal, open: true } } };
  let inventory = next.inventory;
  const kept: ActivationRecord[] = [];
  for (const record of recordsOf(next)) {
    if (record.kind === 'cooldown' || record.clock === 'reported') { kept.push(record); continue; }
    if (record.boundary === 'start' && (record.after ?? 0) < ordinal) { notes.push(`${record.label} ended`); continue; }
    if (record.clock !== 'owner-round' || !roundAdvanced) { kept.push(record); continue; }
    if (record.pool) {
      const entry = inventory?.entries.find(({ key }) => key === record.entryKey);
      const left = entry ? entry.activationState?.balances?.[record.pool] ?? poolCapacity(catalog, entry, record, choicesWielder(choices)) : 0;
      if (!entry || !inventory || left < 1) { notes.push(`${record.label} ended · no rounds left`); continue; }
      inventory = withBalance(inventory, entry.key, record.pool, left - 1);
      notes.push(`${record.label} · ${left - 1} rounds left`);
      kept.push(record);
      continue;
    }
    const after = tick(record);
    if (!after) notes.push(`${record.label} ended`);
    else {
      if (after.label !== record.label) notes.push(`${record.label} ended · ${plural(after.rounds ?? 0, 'round')} left`);
      kept.push(after);
    }
  }
  return { choices: { ...replaceRecords(next, kept), ...(inventory ? { inventory } : {}) }, notes };
}

/** End my turn: effects that last until the end of the next turn end. */
export function endTurnActivations(_catalog: Catalog, choices: CharacterChoices): { choices: CharacterChoices; notes: string[] } {
  const session = sessionOf(choices);
  const turn = session.activationTurn;
  if (!turn?.open) return { choices, notes: [] };
  const ordinal = turn.turn;
  const notes: string[] = [];
  const kept = recordsOf(choices).filter((record) => {
    if (record.boundary === 'end' && (record.after ?? 0) < ordinal) { notes.push(`${record.label} ended`); return false; }
    return true;
  });
  const next = replaceRecords({ ...choices, session: { ...session, activationTurn: { turn: ordinal } } }, kept);
  return { choices: next, notes };
}

/** Whether an open turn has an end-of-turn effect waiting, so the table shows End my turn. */
export const endTurnRelevant = (session: TableSession | undefined) =>
  Boolean(session?.activationTurn?.open && session.itemActivations?.some(({ boundary, after }) => boundary === 'end' && (after ?? 0) < session.activationTurn!.turn + 1));

/** Ending the encounter or turning tracking off: combat-sustained effects end, fixed timers and cooldowns stay. */
export function endEncounterActivations(choices: CharacterChoices): CharacterChoices {
  const session = sessionOf(choices);
  const kept = recordsOf(choices).filter((record) => !record.expiry.includes('end-encounter')).map((record) =>
    record.boundary ? { ...record, after: 0 } : record);
  const events = Object.fromEntries(Object.entries(session.activationEvents ?? {}).map(([key, list]) => [key, list.slice(-1)]));
  const next = replaceRecords(choices, kept);
  const { activationTurn: _turn, activationEvents: _old, ...rest } = next.session!;
  return { ...next, session: { ...rest, ...(Object.keys(events).length ? { activationEvents: events } : {}) } };
}

/** Starting an encounter: owner clocks begin again from turn 0. */
export function rebaseActivations(session: TableSession): TableSession {
  const { activationTurn: _turn, ...rest } = session;
  if (!rest.itemActivations?.length) return rest;
  return { ...rest, itemActivations: rest.itemActivations.map((record) => record.boundary ? { ...record, after: 0 } : record) };
}

/** A rest: self-sustained effects end, daily resources renew, and timers and cooldowns pass the elapsed rounds. */
export function restActivations(catalog: Catalog, choices: CharacterChoices, restHours: number): CharacterChoices {
  const elapsed = Math.max(0, restHours * 600);
  const kept = recordsOf(choices).flatMap((record): ActivationRecord[] => {
    if (record.pool || record.concentrating || record.boundary || record.duration.kind === 'until-dismissed') return [];
    if (record.rounds === undefined) return [record];
    const left = record.rounds - elapsed;
    return left > 0 ? [{ ...record, rounds: left }] : [];
  });
  const next = replaceRecords(choices, kept);
  const { rechargedToday: _recharged, activationEvents: _events, ...session } = next.session ?? emptySession();
  const wielder = choicesWielder(choices);
  const inventory = choices.inventory && {
    ...choices.inventory,
    entries: choices.inventory.entries.map((entry): InventoryEntry => {
      if (!entry.activationState) return entry;
      const resets = new Set(powersOf(catalog, entry, wielder).flatMap(({ propertyId, resources }) =>
        Object.entries(resources).filter(([, definition]) => (definition.kind !== 'charges' && definition.reset === 'rest')).map(([id]) => resourceKey(propertyId, id))));
      const balances = Object.fromEntries(Object.entries(entry.activationState.balances ?? {}).filter(([key]) => !resets.has(key)));
      const { recharged: _r, ...state } = entry.activationState;
      const activationState = Object.keys(balances).length ? { ...state, balances } : undefined;
      const { activationState: _state, ...rest } = entry;
      return activationState ? { ...rest, activationState } : rest;
    }),
  };
  return { ...next, session, ...(inventory ? { inventory } : {}) };
}

/**
 * Drops what no longer holds after the inventory or the catalog changed: effects bound to a placement the item left,
 * and records of items whose source is off. Balances and cooldowns stay.
 */
export function reconcileActivations(catalog: Catalog, choices: CharacterChoices): CharacterChoices {
  const records = recordsOf(choices);
  if (!records.length) return choices;
  const kept = records.filter((record) => {
    if (record.kind === 'cooldown') return true;
    const item = catalog.items.find(({ id }) => id === record.itemId);
    if (!item) return false;
    if (record.propertyId && !abilitySource(catalog, item).itemAbilities.some(({ id }) => id === record.propertyId)) return false;
    if (!record.expiry.includes('lose-placement')) return true;
    const entry = choices.inventory?.entries.find(({ key }) => key === record.entryKey);
    if (!entry) return false;
    const ref = powersOf(catalog, entry, choicesWielder(choices)).find(({ propertyId, activation }) => propertyId === record.propertyId && activation.id === record.power);
    return ref !== undefined && placementProblem(ref) === undefined;
  });
  return kept.length === records.length ? choices : replaceRecords(choices, kept);
}

// ---------------------------------------------------------------------------------------------------------------------
// Sheet
// ---------------------------------------------------------------------------------------------------------------------

/** The conditions and sheet effects the active records add; each condition applies once however many sources give it. */
export function activationSheet(catalog: Catalog, session: TableSession): { conditions: { id: string; source: string }[]; sheet: { effect: CharacterEffect; source: string }[] } {
  const conditions: { id: string; source: string }[] = [];
  const sheet: { effect: CharacterEffect; source: string }[] = [];
  for (const record of session.itemActivations ?? []) {
    if (record.kind !== 'active') continue;
    if (record.condition && catalog.conditions.some(({ id }) => id === record.condition)) conditions.push({ id: record.condition, source: record.label });
    for (const effect of record.sheet ?? []) sheet.push({ effect, source: record.label });
  }
  return { conditions, sheet };
}

/** Conditions an active item masks, and the ones whose rounds it also freezes. */
export function activationSuspended(session: TableSession): { masked: Set<string>; paused: Set<string> } {
  const masked = new Set<string>();
  const paused = new Set<string>();
  for (const { kind, suspends } of session.itemActivations ?? []) {
    if (kind !== 'active' || !suspends) continue;
    for (const id of suspends.conditions) {
      masked.add(id);
      if (suspends.pause) paused.add(id);
    }
  }
  return { masked, paused };
}
