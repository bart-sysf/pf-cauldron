import type { Catalog, Weapon } from '../catalog/types';
import { emptySession, type CharacterChoices, type InventoryEntry, type TableSession } from './character';
import { formatCoins } from './coins';
import { customName, unitPrice, weaponCustom } from './customization';
import { acquire, setBroken, type Ids } from './inventory';
import type { characterProgression } from './progression';
import { removeOngoing, toggleEffect } from './session';

export function gritPool(gunslinger: boolean, amateur: boolean, wisdom: number | null, extraGrit: number,
  saved?: TableSession['grit']) {
  if (!gunslinger && !amateur) return undefined;
  const maximum = Math.max(1, wisdom ?? 0) + 2 * extraGrit;
  const daily = gunslinger ? maximum : 1 + 2 * extraGrit;
  return { maximum, daily, points: Math.min(maximum, saved?.points ?? daily) };
}

type Progression = ReturnType<typeof characterProgression>;
type Grit = NonNullable<TableSession['grit']>;
type Target = 'arms' | 'head' | 'legs' | 'torso' | 'wings';

type DeedChoice =
  | { deedId: 'deadeye'; weaponKey: string; increment: number }
  | { deedId: 'gunslingers-dodge'; mode: 'move' | 'prone' }
  | { deedId: 'quick-clear'; weaponKey: string; mode: 'standard' | 'move' }
  | { deedId: 'pistol-whip' | 'expert-loading'; weaponKey: string }
  | { deedId: 'utility-shot'; bleedId: string }
  | { deedId: 'targeting'; target: Target }
  | { deedId: 'bleeding-wound'; bleed: 'damage' | 'Strength' | 'Dexterity' | 'Constitution' }
  | { deedId: 'slingers-luck'; reroll: 'skill' | 'save' }
  | { deedId: 'secret-stash'; ammoId: string; inCombat?: boolean }
  | { deedId: 'dead-shot' | 'menacing-shot' | 'cheat-death' | 'deaths-shot' | 'stunning-shot' | 'leaping-shot' | 'no-name' };
type DeedAction = DeedChoice & { signature?: boolean };
export type GunslingerAction = DeedAction
  | { deedId: 'recover'; event: 'critical' | 'killing-blow'; eligible: boolean; deathsShot?: boolean }
  | { deedId: 'new-round' }
  | { deedId: 'no-name-time'; rounds: number | 'end' };
export type GunslingerOutcome = { ok: true; choices: CharacterChoices; message: string } | { ok: false; message: string };

const classDeeds = [
  'deadeye', 'gunslingers-dodge', 'quick-clear', 'gunslinger-initiative', 'pistol-whip', 'utility-shot',
  'dead-shot', 'startling-shot', 'targeting', 'bleeding-wound', 'expert-loading', 'lightning-reload',
  'evasive', 'menacing-shot', 'slingers-luck', 'cheat-death', 'deaths-shot', 'stunning-shot',
] as const;
const featDeeds = {
  'deft-shootist': 'deft-shootist-deed', 'leaping-shot': 'leaping-shot-deed', 'no-name': 'no-name',
  'ricochet-shot': 'ricochet-shot-deed', 'secret-stash': 'secret-stash-deed',
} as const;
type DeedId = typeof classDeeds[number] | keyof typeof featDeeds;
const passiveDeeds: readonly DeedId[] = ['gunslinger-initiative', 'startling-shot', 'lightning-reload', 'evasive', 'deft-shootist', 'ricochet-shot'];
const amateurDeeds: readonly DeedId[] = ['deadeye', 'gunslingers-dodge', 'quick-clear'];

const targets: Record<Target, string> = {
  arms: 'Deal no damage. The target drops one carried item you choose, even if held in two hands. A locked gauntlet holds it in place.',
  head: 'Confused for 1 round. This is mind-affecting.',
  legs: 'Deal normal damage and knock the target prone. Four or more legs or immunity to trip prevents the fall.',
  torso: 'Threaten a critical on 19–20.',
  wings: 'Deal normal damage. The target makes a DC 20 Fly check or falls 20 feet.',
};

export const recoveryRules = 'In combat, confirm a firearm critical hit or use a firearm to bring a creature to 0 HP or below. '
  + 'Helpless or unaware targets, creatures with fewer than half your character level in Hit Dice, and unattended objects do not qualify. '
  + 'Death’s Shot cannot restore grit.';

function deedRule(catalog: Catalog, p: Progression, deedId: string) {
  if (Object.hasOwn(featDeeds, deedId)) {
    const feat = catalog.feats.find(({ id }) => id === featDeeds[deedId as keyof typeof featDeeds]);
    if (feat && p.ownedFeatIds.has(feat.id)) return { name: feat.name, summary: feat.note ?? '' };
    return;
  }
  const featureId = `gunslinger-${deedId}`;
  const feature = catalog.features.find(({ id }) => id === featureId);
  if (!feature) return;
  if (p.ownedFeatureIds.has(featureId)) return { name: feature.name, summary: feature.summary };
  if (!p.ownedFeatureIds.has('gunslinger-grit') && p.ownedFeatIds.has('amateur-gunslinger')
    && amateurDeeds.includes(deedId as DeedId) && p.state.selected.has(`gunslinger-amateur-deed-${deedId}`)) {
    return { name: feature.name, summary: feature.summary };
  }
}

function wielded(catalog: Catalog, choices: CharacterChoices) {
  return (choices.inventory?.entries ?? []).flatMap((entry) => {
    if (entry.location !== 'equipped' || !entry.grip) return [];
    const weapon = catalog.items.find(({ id }) => id === entry.itemId);
    return weapon?.type === 'weapon' && weapon.firearm ? [{ entry, weapon, firearm: weapon.firearm, name: customName(catalog, entry) }] : [];
  });
}

function deadeyeIncrements(weapon: Weapon) {
  const firearm = weapon.firearm!;
  if (!weapon.range) return [];
  const maximum = firearm.kind === 'early' ? 5 : 10;
  const first = firearm.kind === 'advanced' && !firearm.normalAc ? 6 : 2;
  return Array.from({ length: maximum - first + 1 }, (_, index) => first + index);
}

function bleedEffects(session: TableSession) {
  return [
    ...(session.effects.includes('bleed') ? [{ id: 'bleed', label: 'Bleed' }] : []),
    ...(session.ongoing ?? []).filter(({ label }) => /\bbleed(?:ing)?\b/i.test(label))
      .map(({ id, label }) => ({ id: `ongoing:${id}`, label })),
  ];
}

const freeAmmo = ['firearm-bullet', 'black-powder', 'paper-cartridge'];
function stashLoads(catalog: Catalog) {
  const powder = catalog.items.some(({ id }) => id === 'black-powder');
  return catalog.items.flatMap((item) => {
    if (item.type !== 'ammunition' || item.firearm?.kind !== 'early') return [];
    const cartridge = item.firearm.cartridge;
    if (!cartridge && (!powder || !item.id.endsWith('firearm-bullet'))) return [];
    return [{
      id: item.id, name: item.id === 'firearm-bullet' ? 'Bullet and powder' : cartridge ? item.name : `${item.name} and powder`,
      ids: cartridge ? [item.id] : [item.id, 'black-powder'], price: freeAmmo.includes(item.id) ? 0 : unitPrice(item),
    }];
  });
}

function deedCost(p: Progression, session: TableSession, action: DeedAction, base: number, reducible = base > 0) {
  const selected = p.state.selected;
  const trueGrit = p.ownedFeatureIds.has('gunslinger-true-grit') && selected.has(`gunslinger-true-grit-deed-${action.deedId}`);
  const cost = Math.max(0, base - Number(reducible && trueGrit));
  const signature = reducible && cost > 0 && p.ownedFeatIds.has('signature-deed')
    && selected.has(`gunslinger-signature-deed-${action.deedId}`);
  if (action.signature && !signature) return { reason: 'Signature Deed cannot reduce this action.' } as const;
  if (action.signature && session.grit?.signatureUsed) return { reason: 'Signature Deed was already used this round.' } as const;
  const spend = cost - Number(Boolean(action.signature));
  const minimum = Math.max(spend, action.deedId === 'quick-clear' && base === 0 && trueGrit ? 0 : 1);
  return {
    cost: spend,
    canSign: signature,
    reason: (p.grit?.points ?? 0) < minimum ? `Requires ${minimum} grit.` : undefined,
  };
}

interface PreparedDeed {
  base: number;
  reducible?: boolean;
  reason?: string;
  message?: string;
  detail?: string;
  session?: TableSession;
  repair?: InventoryEntry;
  load?: ReturnType<typeof stashLoads>[number];
}
const blocked = (reason: string): PreparedDeed => ({ base: 0, reason });
const prone = (catalog: Catalog, session: TableSession) => session.effects.includes('prone') ? session : toggleEffect(catalog, session, 'prone');
const requireFirearm = 'Wield a firearm to use this deed.';

function prepareDeed(catalog: Catalog, choices: CharacterChoices, p: Progression, session: TableSession, action: DeedAction): PreparedDeed {
  const held = 'weaponKey' in action ? wielded(catalog, choices).find(({ entry }) => entry.key === action.weaponKey) : undefined;
  const level = p.state.classes.get('gunslinger') ?? 0;
  switch (action.deedId) {
    case 'deadeye':
      if (!held) return blocked(requireFirearm);
      if (!deadeyeIncrements(held.weapon).includes(action.increment)) return blocked('Choose a range increment beyond the firearm’s normal touch AC range.');
      return { base: action.increment - 1, message: `Deadeye · touch AC, −${2 * (action.increment - 1)} to hit` };
    case 'gunslingers-dodge': {
      const { armor, load } = p.equipment;
      if (load.category !== 'light' || (armor?.category !== 'light' && armor?.category !== 'medium')) {
        return blocked('Requires light or medium armor and a light load.');
      }
      if (action.mode === 'prone') return { base: 1, session: prone(catalog, session), message: 'Dropped prone · +4 AC against the triggering ranged attack' };
      return action.mode === 'move' ? { base: 1, message: 'Moved 5 feet · +2 AC against the triggering ranged attack' } : blocked('Choose how to dodge.');
    }
    case 'quick-clear':
      if (!held || held.entry.breakCause !== 'misfire' || !held.entry.broken) return blocked('Wield a firearm marked broken by misfire.');
      if (action.mode !== 'move' && action.mode !== 'standard') return blocked('Choose a standard or move action.');
      return { base: action.mode === 'move' ? 1 : 0, repair: held.entry, message: `Cleared ${held.name}` };
    case 'pistol-whip': {
      if (!held) return blocked(requireFirearm);
      const small = catalog.races.find(({ id }) => id === choices.raceId)?.size === 'small';
      const two = held.weapon.hands === 2;
      const dice = two ? small ? '1d8' : '1d10' : small ? '1d4' : '1d6';
      const enhancement = weaponCustom(catalog, held.weapon, held.entry).enhancement[0] ?? 0;
      const detail = `${dice}${enhancement ? `+${enhancement}` : ''} damage · 20/×2 · trip on a hit`;
      return { base: 1, detail, message: `Pistol-Whip with ${held.name} · ${detail}` };
    }
    case 'utility-shot':
      if (!wielded(catalog, choices).length) return blocked(requireFirearm);
      if (!bleedEffects(session).some(({ id }) => id === action.bleedId)) return blocked('Choose a current bleed effect.');
      return { base: 0, message: 'Stopped one bleed effect', session: action.bleedId === 'bleed'
        ? toggleEffect(catalog, session, 'bleed') : removeOngoing(session, action.bleedId.slice('ongoing:'.length)) };
    case 'dead-shot':
      return wielded(catalog, choices).length ? { base: 1 } : blocked(requireFirearm);
    case 'targeting':
      if (!wielded(catalog, choices).length) return blocked(requireFirearm);
      return Object.hasOwn(targets, action.target) ? { base: 1, message: `Targeting ${action.target} · ${targets[action.target]}` } : blocked('Choose a body part.');
    case 'bleeding-wound':
      if (!wielded(catalog, choices).length) return blocked(requireFirearm);
      if (action.bleed === 'damage') return { base: 1, message: `Bleeding Wound · ${p.currentAbilities.dex.modifier ?? 0} bleed damage` };
      return ['Strength', 'Dexterity', 'Constitution'].includes(action.bleed)
        ? { base: 2, message: `Bleeding Wound · 1 ${action.bleed} bleed` } : blocked('Choose a type of bleed.');
    case 'expert-loading':
      return held && (held.entry.broken || held.firearm.alwaysBroken)
        ? { base: 1, message: `Prevented ${held.name} from exploding` } : blocked('Choose an already broken, wielded firearm.');
    case 'menacing-shot':
    case 'deaths-shot':
    case 'stunning-shot': {
      if (!wielded(catalog, choices).length) return blocked(requireFirearm);
      const dexterity = action.deedId === 'deaths-shot';
      const dc = 10 + Math.floor(level / 2) + (p.currentAbilities[dexterity ? 'dex' : 'wis'].modifier ?? 0);
      const save = action.deedId === 'menacing-shot' ? 'Will' : 'Fortitude';
      const detail = `${save} DC ${dc}${dexterity ? ' · this shot cannot restore grit' : ''}`;
      return { base: action.deedId === 'stunning-shot' ? 2 : 1, detail, message: `${deedRule(catalog, p, action.deedId)?.name} · ${detail}` };
    }
    case 'slingers-luck':
      return action.reroll === 'skill' || action.reroll === 'save'
        ? { base: action.reroll === 'skill' ? 1 : 2, reducible: false, message: 'Reroll and use the second result' } : blocked('Choose a reroll.');
    case 'cheat-death':
      if (p.stats.hp === null || p.stats.hp < 1 || session.damage < p.stats.hp) return blocked('Record the triggering damage that took you to 0 HP or below.');
      return { base: p.grit?.points ?? 0, reducible: false, session: { ...session, damage: p.stats.hp - 1 }, message: 'Cheated death · 1 HP' };
    case 'leaping-shot':
      return wielded(catalog, choices).length ? { base: 1, session: prone(catalog, session), message: 'Finished Leaping Shot · prone' } : blocked(requireFirearm);
    case 'no-name': {
      const detail = `+10 Disguise for ${10 * Math.max(1, level)} minutes`;
      return { base: 1, detail, message: `No Name · ${detail}` };
    }
    case 'secret-stash': {
      const load = stashLoads(catalog).find(({ id }) => id === action.ammoId);
      if (!load) return blocked('Choose an available bullet or alchemical cartridge.');
      const inventory = choices.inventory;
      if (!inventory) return blocked('Enter starting gold in Inventory first.');
      if (choices.trackTurns !== false && !session.encounter) return blocked('Start an encounter to use Secret Stash.');
      if (load.price > inventory.coins && !inventory.allowDebt) {
        return blocked(`Costs ${formatCoins(load.price)}; you have ${formatCoins(inventory.coins)}.`);
      }
      return { base: 1, reducible: false, load, message: `Secret Stash · retrieved ${load.name.toLowerCase()}` };
    }
    default:
      return blocked('This deed has no recorded action.');
  }
}

function actionOptions(catalog: Catalog, choices: CharacterChoices, p: Progression, session: TableSession, id: DeedId) {
  type Option = { label: string; action: DeedAction };
  const guns = () => wielded(catalog, choices);
  switch (id) {
    case 'deadeye': return guns().flatMap(({ entry, name, weapon }) => deadeyeIncrements(weapon).map((increment): Option => ({
      label: `${name}, increment ${increment} (−${2 * (increment - 1)} to hit)`, action: { deedId: id, weaponKey: entry.key, increment },
    })));
    case 'gunslingers-dodge': return [
      { label: 'Move 5 feet (+2 AC)', action: { deedId: id, mode: 'move' } },
      { label: 'Drop prone (+4 AC)', action: { deedId: id, mode: 'prone' } },
    ] satisfies Option[];
    case 'quick-clear': return guns().filter(({ entry }) => entry.breakCause === 'misfire').flatMap(({ entry, name }) => ([
      { label: `${name}, standard action`, action: { deedId: id, weaponKey: entry.key, mode: 'standard' } },
      { label: `${name}, move action`, action: { deedId: id, weaponKey: entry.key, mode: 'move' } },
    ] satisfies Option[]));
    case 'pistol-whip':
    case 'expert-loading': return guns().filter(({ entry, firearm }) => id !== 'expert-loading' || entry.broken || firearm.alwaysBroken)
      .map(({ entry, name }): Option => ({ label: name, action: { deedId: id, weaponKey: entry.key } }));
    case 'utility-shot': return bleedEffects(session).map(({ id: bleedId, label }): Option => ({
      label, action: { deedId: id, bleedId },
    }));
    case 'targeting': return (Object.keys(targets) as Target[]).map((target): Option => ({
      label: `${target[0].toUpperCase() + target.slice(1)} · ${targets[target]}`, action: { deedId: id, target },
    }));
    case 'bleeding-wound': return [
      { label: `${p.currentAbilities.dex.modifier ?? 0} bleed damage`, action: { deedId: id, bleed: 'damage' } },
      ...(['Strength', 'Dexterity', 'Constitution'] as const).map((bleed): Option => ({ label: `1 ${bleed} bleed`, action: { deedId: id, bleed } })),
    ] satisfies Option[];
    case 'slingers-luck': return [
      { label: 'Reroll a skill check', action: { deedId: id, reroll: 'skill' } },
      { label: 'Reroll a save', action: { deedId: id, reroll: 'save' } },
    ] satisfies Option[];
    case 'secret-stash': return stashLoads(catalog).map(({ id: ammoId, name, price }): Option => ({
      label: `${name} · ${price ? formatCoins(price) : 'free'}`, action: { deedId: id, ammoId },
    }));
    case 'dead-shot': return [{ label: 'Record shot', action: { deedId: id } }] satisfies Option[];
    case 'menacing-shot':
    case 'deaths-shot':
    case 'stunning-shot': return [{ label: 'Record shot', action: { deedId: id } }] satisfies Option[];
    case 'cheat-death': return [{ label: 'Stay at 1 HP', action: { deedId: id } }] satisfies Option[];
    case 'leaping-shot': return [{ label: 'Finish Leaping Shot', action: { deedId: id } }] satisfies Option[];
    case 'no-name': return [{ label: 'Use No Name', action: { deedId: id } }] satisfies Option[];
    default: return [];
  }
}

export function gunslingerView(catalog: Catalog, choices: CharacterChoices, p: Progression) {
  if (!p.grit) return undefined;
  const session = choices.session ?? emptySession();
  const deeds = [...classDeeds, ...Object.keys(featDeeds) as (keyof typeof featDeeds)[]].flatMap((id) => {
    const rule = deedRule(catalog, p, id);
    if (!rule) return [];
    const actions = actionOptions(catalog, choices, p, session, id).flatMap(({ label, action }) => {
      const prepared = prepareDeed(catalog, choices, p, session, action);
      const option = (spec: DeedAction) => {
        const quote = deedCost(p, session, spec, prepared.base, prepared.reducible);
        return { action: spec, cost: quote.cost, reason: prepared.reason ?? quote.reason, label, detail: prepared.detail };
      };
      return [option(action), ...(deedCost(p, session, action, prepared.base, prepared.reducible).canSign
        ? [option({ ...action, signature: true })] : [])];
    });
    const reason = actions.length ? undefined
      : passiveDeeds.includes(id) ? p.grit!.points === 0 ? 'Requires 1 grit.' : undefined
        : id === 'quick-clear' ? 'Wield a firearm marked broken by misfire.'
          : id === 'expert-loading' ? 'Wield an already broken firearm.'
            : id === 'utility-shot' ? 'Stop own bleeding becomes available when you have a bleed effect and a wielded firearm.'
              : id === 'secret-stash' ? 'Requires available early firearm ammunition.' : requireFirearm;
    return [{ id, ...rule, actions, reason }];
  });
  return { ...p.grit, deeds, signature: p.ownedFeatIds.has('signature-deed'), signatureUsed: session.grit?.signatureUsed,
    noNameRounds: p.ownedFeatIds.has('no-name') ? session.grit?.noNameRounds : undefined };
}

const refuse = (message: string): GunslingerOutcome => ({ ok: false, message });

export function resolveGunslinger(catalog: Catalog, choices: CharacterChoices, p: Progression, action: GunslingerAction, ids: Ids): GunslingerOutcome {
  if (!p.grit) return refuse('This character has no active grit pool.');
  let session = choices.session ?? emptySession();
  let grit: Grit = { ...session.grit, points: p.grit.points };
  let inventory = choices.inventory;
  const finish = (message: string): GunslingerOutcome => ({
    ok: true, choices: { ...choices, ...(inventory ? { inventory } : {}), session: { ...session, grit } }, message,
  });
  if (action.deedId === 'recover') {
    if (!['critical', 'killing-blow'].includes(action.event) || !action.eligible || action.deathsShot) return refuse('Confirm an eligible firearm hit before recovering grit.');
    if (grit.points >= p.grit.maximum) return refuse('Grit is already full.');
    grit.points++;
    return finish('Regained 1 grit');
  }
  if (action.deedId === 'new-round') {
    if (choices.trackTurns !== false || !p.ownedFeatIds.has('signature-deed')) return refuse('Use the encounter controls to advance the round.');
    delete grit.signatureUsed;
    return finish('New round · Signature Deed available');
  }
  if (action.deedId === 'no-name-time') {
    if (!p.ownedFeatIds.has('no-name') || !grit.noNameRounds) return refuse('No Name is inactive.');
    if (action.rounds !== 'end' && (!Number.isSafeInteger(action.rounds) || action.rounds < 1)) return refuse('Enter at least one elapsed round.');
    if (action.rounds === 'end' || action.rounds >= grit.noNameRounds) {
      delete grit.noNameRounds;
      return finish('No Name ended');
    }
    grit.noNameRounds -= action.rounds;
    return finish(`No Name · ${grit.noNameRounds} rounds left`);
  }
  const rule = deedRule(catalog, p, action.deedId);
  if (!rule) return refuse('This deed is unavailable.');
  const prepared = prepareDeed(catalog, choices, p, session, action);
  if (prepared.reason) return refuse(prepared.reason);
  const quote = deedCost(p, session, action, prepared.base, prepared.reducible);
  if (quote.reason || quote.cost === undefined) return refuse(quote.reason ?? 'This deed is unavailable.');
  if (prepared.repair) {
    const repaired = setBroken(inventory!, catalog, prepared.repair.key, false, ids);
    if (!repaired.ok) return repaired;
    inventory = repaired.inventory;
  }
  if (action.deedId === 'secret-stash' && prepared.load && inventory) {
    if (!session.encounter && !action.inCombat) return refuse('Confirm you are in combat to use Secret Stash.');
    const size = catalog.races.find(({ id }) => id === choices.raceId)?.size ?? 'medium';
    for (const [index, itemId] of prepared.load.ids.entries()) {
      const bought = acquire(inventory, catalog, { itemId, size, quantity: 1, free: freeAmmo.includes(itemId), tableEffect: true },
        index === 0 ? ids : { ...ids, key: `${ids.key}:powder`, id: `${ids.id}:powder` });
      if (!bought.ok) return bought;
      inventory = bought.inventory;
    }
  }
  session = prepared.session ?? session;
  grit.points -= quote.cost;
  if (action.signature) grit.signatureUsed = true;
  if (action.deedId === 'no-name') grit.noNameRounds = 100 * Math.max(1, p.state.classes.get('gunslinger') ?? 0);
  return finish(prepared.message ?? `Used ${rule.name}`);
}
