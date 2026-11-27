import type { AbilityId, BonusType, Feature, Item, Slot, StatTarget } from '../catalog/types';

export type HomebrewEffect =
  | { kind: 'stat-modifier'; stat: StatTarget; value: number; bonusType: BonusType; vs?: string }
  | { kind: 'skill-modifier'; skill: string; value: number; bonusType: BonusType; vs?: string }
  | { kind: 'ability-bonus'; ability: AbilityId; value: number; bonusType: BonusType }
  | { kind: 'extra-choice'; grant: string; count: number }
  | { kind: 'class-skill'; skill: string }
  | { kind: 'language'; id: string }
  | { kind: 'grant-feat'; id: string }
  | { kind: 'proficiency'; id: string }
  | { kind: 'defense'; defense: 'dr' | 'resist' | 'immunity' | 'sr' | 'sense' | 'movement'; label: string; value?: number };
interface HomebrewBase { id: string; name: string; description: string; effects: HomebrewEffect[] }
export interface HomebrewItem extends HomebrewBase { kind: 'item'; slot: Slot | 'none'; /** cp */ price: number; /** lb */ weight: number }
export interface HomebrewBoon extends HomebrewBase { kind: 'boon'; usesPerDay?: number }
export type HomebrewEntry = HomebrewItem | HomebrewBoon;
export interface HomebrewSource { id: string; name: string; /** ISO timestamp of the last change */ updatedAt: string; entries: HomebrewEntry[] }

/** `hb-` and ten random characters from `a-z0-9`. */
export function homebrewId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `hb-${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')}`;
}

/** The catalog entry a homebrew item becomes. Wondrous items work while worn, gear while carried. */
export function homebrewItem(entry: HomebrewItem): Item {
  const note = entry.description ? { note: entry.description } : {};
  const { id, name, price, weight, effects } = entry;
  return entry.slot === 'none'
    ? { type: 'gear', section: 'adventuring', id, name, price, weight, effects, ...note }
    : { type: 'wondrous', id, name, slot: entry.slot, price, weight, effects, ...note };
}

/** The feature a homebrew boon becomes. It is always active. */
export function homebrewBoon(entry: HomebrewBoon, source: Pick<HomebrewSource, 'id' | 'name'>): Feature {
  return {
    id: entry.id, name: entry.name,
    source: { kind: 'homebrew', sourceId: source.id, sourceName: source.name },
    summary: entry.description || 'Homebrew boon.',
    ...(entry.usesPerDay ? { uses: { amount: entry.usesPerDay, per: 'day' as const } } : {}),
    effects: entry.effects,
  };
}

const content = (source: HomebrewSource) => JSON.stringify({ name: source.name, entries: source.entries });

export type MergeResult = { kind: 'added' | 'replaced' | 'same'; sources: HomebrewSource[]; removed: string[] };

/** Adds `incoming`, or replaces the source with the same id. Names of entries that disappear are in `removed`. */
export function mergeHomebrew(current: readonly HomebrewSource[], incoming: HomebrewSource): MergeResult {
  const existing = current.find(({ id }) => id === incoming.id);
  if (!existing) return { kind: 'added', sources: [...current, incoming], removed: [] };
  if (content(existing) === content(incoming)) return { kind: 'same', sources: [...current], removed: [] };
  const kept = new Set(incoming.entries.map(({ id }) => id));
  return {
    kind: 'replaced',
    sources: current.map((source) => source.id === incoming.id ? incoming : source),
    removed: existing.entries.filter(({ id }) => !kept.has(id)).map(({ name }) => name),
  };
}

export type HomebrewOffer = { kind: 'import' | 'update'; peerId: string; peerName: string; source: HomebrewSource };
export interface HomebrewPeer { id: string; name: string; homebrew: HomebrewSource[] }

/** Offers to copy a source from another character: missing ones to import, changed ones to update. */
export function homebrewOffers(current: readonly HomebrewSource[], peers: readonly HomebrewPeer[]): HomebrewOffer[] {
  const here = new Map(current.map((source) => [source.id, source]));
  const chosen = new Map<string, HomebrewOffer>();
  const ordered = [...peers].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  for (const peer of ordered) {
    for (const source of peer.homebrew) {
      const mine = here.get(source.id);
      if (mine && content(mine) === content(source)) continue;
      const key = `${source.id}:${content(source)}`;
      if (chosen.has(key)) continue;
      chosen.set(key, { kind: mine ? 'update' : 'import', peerId: peer.id, peerName: peer.name, source });
    }
  }
  return [...chosen.values()].sort((a, b) =>
    a.source.name.localeCompare(b.source.name) || a.peerName.localeCompare(b.peerName));
}
