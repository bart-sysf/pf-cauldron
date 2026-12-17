import type { SpellText } from '../catalog/spell-texts';
import type { Catalog, Feature, WitchHex } from '../catalog/types';
import type { CharacterChoices, evaluateCharacter, TableSession, WitchHexSession, WitchLearning } from './character';
import { spendUse } from './session';
import { spellbookIds, use, type Ids, type Outcome } from './inventory';

type Result = ReturnType<typeof evaluateCharacter>;
export type WitchAttempt = Pick<WitchLearning, 'spellId' | 'method' | 'checkTotal'> & { scrollKey?: string };

export function witchLearnOptions(catalog: Catalog, choices: CharacterChoices, result: Result) {
  const witch = result.progression.classHistory.find(({ id }) => id === 'witch');
  if (!witch?.casting || !catalog.companions.some(({ type, optionIds }) =>
    type === 'familiar' && optionIds.some((id) => result.progression.ownedFeatureIds.has(id)))) return [];
  const book = spellbookIds(choices, catalog, witch.casting, 'witch');
  const ranks = result.progression.state.ranks.spellcraft ?? 0;
  const log = choices.inventory?.log ?? [];
  return catalog.spells.flatMap((spell) => {
    const level = spell.levels.witch;
    if (level === undefined || book.has(spell.id) || !witch.casting?.slots[level]?.accessible) return [];
    const failure = log.findLast(({ kind, undone, witchLearning }) =>
      kind === 'learn-witch' && !undone && witchLearning?.spellId === spell.id &&
      witchLearning.method === 'familiar' && !witchLearning.learned);
    const retryRank = failure?.witchLearning ? failure.witchLearning.spellcraftRanks + 1 : 0;
    const scrolls = choices.inventory?.entries.filter((entry) =>
      entry.spellId === spell.id && !entry.cursed && entry.location === 'carried' && entry.quantity > 0 &&
      entry.usesTotal === undefined && entry.itemId === 'scroll') ?? [];
    return [{ spell, level, dc: 15 + level, scrolls, retryRank: ranks < retryRank ? retryRank : 0 }];
  }).sort((a, b) => a.level - b.level || a.spell.name.localeCompare(b.spell.name));
}

export function learnWitchSpell(catalog: Catalog, choices: CharacterChoices, result: Result,
  attempt: WitchAttempt, ids: Ids): Outcome {
  if (!Number.isSafeInteger(attempt.checkTotal)) return { ok: false, message: 'Enter a whole Spellcraft check total.' };
  if (attempt.method !== 'scroll' && attempt.method !== 'familiar') return { ok: false, message: 'Choose a learning method.' };
  const option = witchLearnOptions(catalog, choices, result).find(({ spell }) => spell.id === attempt.spellId);
  if (!option) return { ok: false, message: 'This spell cannot be learned by your familiar right now.' };
  if (attempt.method === 'familiar' && option.retryRank) {
    return { ok: false, message: `Reach ${option.retryRank} Spellcraft ranks before trying this spell again through teaching.` };
  }
  const inventory = choices.inventory ?? { coins: 0, entries: [], log: [] };
  if (inventory.log.some(({ id }) => id === ids.id)) return { ok: false, message: 'This attempt was already recorded.' };
  const scroll = attempt.method === 'scroll' ? option.scrolls.find(({ key }) => key === attempt.scrollKey) : undefined;
  if (attempt.method === 'scroll' && !scroll) return { ok: false, message: 'Choose a matching carried, uncursed scroll.' };
  const consumed = scroll ? use(inventory, catalog, scroll.key, ids) : { ok: true as const, inventory };
  if (!consumed.ok) return consumed;
  const learned = attempt.checkTotal >= option.dc;
  return { ok: true, inventory: {
    ...consumed.inventory,
    log: [...inventory.log, {
      id: ids.id, at: ids.at, kind: 'learn-witch', cp: 0,
      label: learned ? `Familiar learned ${option.spell.name}` : `Learning attempt failed for ${option.spell.name}`,
      witchLearning: {
        spellId: attempt.spellId, method: attempt.method, checkTotal: attempt.checkTotal, learned,
        spellcraftRanks: result.progression.state.ranks.spellcraft ?? 0,
      },
      ...(scroll ? { key: scroll.key, quantity: 1, itemId: scroll.itemId, entry: { ...scroll } } : {}),
    }],
  } };
}

interface HexUse { id: string; name: string; maximum: number; unit: string }
export interface WitchHexRow extends Omit<WitchHex, 'cooldown'> {
  id: string;
  name: string;
  source: string;
  summary: string;
  dc?: number;
  cooldown?: WitchHex['cooldown'] | 'spell-hex';
  values: string[];
  touchAttack?: boolean;
  qualifyingSave?: boolean;
  uses: HexUse[];
  /** The class whose level and ability the hex uses. */
  classId: 'witch' | 'shaman';
}

const unitNames: Partial<Record<NonNullable<Feature['uses']>['per'], string>> = { rounds: 'rounds', minutes: 'minutes', day: 'uses' };

export function witchHexRows(catalog: Catalog, result: Result, spellTexts?: ReadonlyMap<string, SpellText>): WitchHexRow[] {
  const levelOf = (classId: string) => result.classBreakdown.find(({ id }) => id === classId)?.level ?? 0;
  const witchLevel = levelOf('witch');
  const shamanLevel = levelOf('shaman');
  if (!witchLevel && !shamanLevel) return [];
  const abilities = result.progression.currentAbilities;
  const dcFor = (level: number, modifier: number | null | undefined) => 10 + Math.floor(level / 2) + (modifier ?? 0);
  const owned = result.progression.ownedFeatureIds;
  const selected = result.progression.state.selected;
  const shamanWitchHexes = new Set(catalog.choiceOptions.flatMap(({ id, featuresOf }) =>
    featuresOf && id.startsWith('shaman-witch-hex-') && selected.has(id) ? [featuresOf] : []));
  const rows = catalog.features.flatMap((feature): WitchHexRow[] => {
    if (!feature.witchHex || !owned.has(feature.id)) return [];
    const id = feature.id;
    // A Witch keeps a hex she took herself; a Shaman's Witch Hex pick works at shaman level with Wisdom.
    const classId: 'witch' | 'shaman' | undefined = id.startsWith('shaman-hex-') ? 'shaman'
      : selected.has(id) && witchLevel ? 'witch' : shamanWitchHexes.has(id) && shamanLevel ? 'shaman' : witchLevel ? 'witch' : undefined;
    if (!classId) return [];
    const level = classId === 'witch' ? witchLevel : shamanLevel;
    const modifier = (classId === 'witch' ? abilities.int : abilities.wis).modifier;
    const dc = dcFor(level, modifier);
    const view = result.features.find((entry) => entry.id === id);
    const uses: HexUse[] = [];
    if (id.startsWith('witch-hex-')) {
      const suffix = id.slice('witch-hex-'.length);
      if (['tongues', 'hags-eye', 'beast-eye', 'prehensile-hair'].includes(suffix)) {
        uses.push({ id, name: feature.name, maximum: level, unit: 'minutes' });
      }
      if (suffix === 'disguise') uses.push({ id, name: feature.name, maximum: level, unit: 'hours' });
      if (suffix === 'flight' && level >= 3) uses.push({ id: `${id}-levitate`, name: 'Levitate', maximum: 1, unit: 'uses' });
      if (suffix === 'flight' && level >= 5) uses.push({ id: `${id}-fly`, name: 'Fly', maximum: level, unit: 'minutes' });
      if (['weather-control', 'life-giver', 'natural-disaster'].includes(suffix)) {
        uses.push({ id, name: feature.name, maximum: 1, unit: 'uses' });
      }
      if (suffix === 'speak-in-dreams') uses.push({ id, name: feature.name, maximum: Math.max(0, modifier ?? 0), unit: 'creatures' });
    } else if (view?.usesMax !== undefined && view.usesPer) {
      uses.push({ id, name: feature.name, maximum: view.usesMax, unit: unitNames[view.usesPer] ?? 'uses' });
    }
    const values = view?.values.map(({ label, text }) => `${label} ${text}`) ?? [];
    return [{
      ...feature.witchHex, id, name: feature.name, summary: feature.summary, classId,
      source: catalog.sourceByKind.features[id], dc: feature.witchHex.save ? dc : undefined,
      values: id.startsWith('witch-hex-') && classId === 'shaman' ? ['Shaman: Wisdom and shaman level', ...values] : values, uses,
    }];
  });
  const choices = [...owned].filter((id) => id.startsWith('witch-spell-hex-'));
  const level = witchLevel;
  const dc = dcFor(witchLevel, abilities.int.modifier);
  if (witchLevel && result.progression.ownedFeatIds.has('spell-hex')) for (const id of choices) {
    const spellId = id.slice('witch-spell-hex-'.length);
    const spell = catalog.spells.find(({ id }) => id === spellId);
    const witch = result.progression.classHistory.find(({ id }) => id === 'witch')?.casting;
    if (!spell || (witch?.spellLevels?.[spellId] ?? spell.levels.witch) !== 1) continue;
    const text = spellTexts?.get(spellId);
    const save = text?.save && !/^(none|no)$/i.test(text.save) ? text.save : undefined;
    rows.push({
      id, name: `Spell Hex · ${spell.name}`, tier: 'major', action: text?.castingTime ?? 'See spell casting time',
      range: text?.range, save, dc: save ? dc : undefined, cooldown: 'spell-hex',
      touchAttack: text?.range?.toLowerCase() === 'touch' && !/harmless/i.test(text?.save ?? ''),
      qualifyingSave: !!save && /negates|partial|half|disbelief/i.test(save) && !/harmless/i.test(save),
      source: catalog.sourceByKind.feats['spell-hex'], values: [`Caster level ${level}`],
      summary: text?.description.join(' ') ?? 'Resolve this spell-like ability at the table.',
      uses: [{ id, name: spell.name, maximum: 3, unit: 'uses' }], classId: 'witch',
    });
  }
  return rows;
}

export const witchHexState = (session: TableSession): WitchHexSession => session.witchHexes ?? { minute: 0, cooldowns: [] };
const labelKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();
export const remainingHexMinutes = (session: TableSession, hexId: string, label: string) => {
  const { minute, cooldowns } = witchHexState(session);
  const row = cooldowns.find((row) => row.hexId === hexId && labelKey(row.label) === labelKey(label));
  return Math.max(0, (row?.untilMinute ?? minute) - minute);
};

type HexResult = { ok: true; session: TableSession } | { ok: false; message: string };
type HexAction =
  | { kind: 'advance'; minutes: number }
  | { kind: 'remove'; id: string; label: string }
  | { kind: 'use'; id: string; useId?: string; label?: string; outcome?: 'benefit' | 'save-succeeded' | 'save-failed' | 'missed-touch' | 'new' | 'repeat' };
const hexRefuse = (message: string): HexResult => ({ ok: false, message });

export function changeWitchHexes(catalog: Catalog, result: Result, session: TableSession, action: HexAction,
  spellTexts?: ReadonlyMap<string, SpellText>): HexResult {
  const state = witchHexState(session);
  const rows = witchHexRows(catalog, result, spellTexts);
  if (!rows.length) return hexRefuse('No hex is available.');
  const update = (witchHexes: WitchHexSession, current = session): HexResult =>
    ({ ok: true, session: { ...current, witchHexes } });
  if (action.kind === 'advance') {
    const minute = state.minute + action.minutes;
    if (!Number.isInteger(action.minutes) || action.minutes < 1 || action.minutes > 1440 || !Number.isSafeInteger(minute)) {
      return hexRefuse('Enter 1–1,440 whole minutes.');
    }
    return update({ ...state, minute, cooldowns: state.cooldowns.filter(({ untilMinute }) => untilMinute > minute) });
  }
  const row = rows.find(({ id }) => id === action.id);
  if (!row) return hexRefuse('That hex is unavailable.');
  const label = action.label?.trim() ?? '';
  if (label.length > 60) return hexRefuse('Enter at most 60 characters for the target.');
  if (action.kind === 'remove') return update({
    ...state, cooldowns: state.cooldowns.filter((entry) => entry.hexId !== row.id || labelKey(entry.label) !== labelKey(label)),
  });
  if (label && remainingHexMinutes(session, row.id, label)) return hexRefuse('This creature is still on cooldown.');
  if (row.cooldown === 'spell-hex' && ((action.outcome === 'missed-touch' && !row.touchAttack)
    || (action.outcome === 'save-succeeded' && !row.qualifyingSave))) {
    return hexRefuse('That outcome does not apply to this spell.');
  }
  const use = row.uses.find(({ id }) => id === (action.useId ?? action.id));
  if (action.useId && !use) return hexRefuse('That resource is unavailable.');
  let next = session;
  if (use?.id === 'witch-hex-speak-in-dreams') {
    const targets = state.dreamTargets ?? [];
    if (label ? targets.some((target) => labelKey(target) === labelKey(label)) : action.outcome === 'repeat') return { ok: true, session };
    if (!label && action.outcome !== 'new') return hexRefuse('Choose whether you have already contacted this creature.');
    if ((session.spentUses[use.id] ?? 0) >= use.maximum) return hexRefuse('No new creature contacts left.');
    next = spendUse(session, use.id, 1, use.maximum);
    return label ? update({ ...state, dreamTargets: [...targets, label] }, next) : { ok: true, session: next };
  }
  if (use) {
    if ((session.spentUses[use.id] ?? 0) >= use.maximum) return hexRefuse('No uses left.');
    next = spendUse(session, use.id, 1, use.maximum);
  }
  const track = label && (row.cooldown === 'attempt'
    || (row.cooldown === 'benefit' && action.outcome === 'benefit')
    || (row.cooldown === 'successful-save' && action.outcome === 'save-succeeded')
    || (row.cooldown === 'spell-hex' && ['save-succeeded', 'missed-touch'].includes(action.outcome ?? '')));
  if (!track) return { ok: true, session: next };
  const cooldowns = state.cooldowns.filter(({ untilMinute }) => untilMinute > state.minute);
  if (cooldowns.length >= 256) return hexRefuse('Remove or expire a target before recording another.');
  const untilMinute = state.minute + 1440;
  if (!Number.isSafeInteger(untilMinute)) return hexRefuse('The hex clock is too large.');
  return update({ ...state, cooldowns: [...cooldowns, { hexId: row.id, label, untilMinute }] }, next);
}
