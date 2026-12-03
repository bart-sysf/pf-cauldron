import type { AnimalSize, AnimalStats, Catalog, Item } from '../catalog/types';
import type { Inventory, InventoryEntry } from './character';
import { customName, effectiveGear, entryWeight } from './customization';
import { carryLimits, type LoadCategory } from './equipment';
import { slowedSpeed } from './features';

export type { AnimalSize };
export interface Limits { light: number; medium: number; heavy: number }

// Carrying capacity multipliers by size (Core, Carrying Capacity).
const quadruped: Record<AnimalSize, number> = { fine: 0.25, diminutive: 0.5, tiny: 0.75, small: 1, medium: 1.5, large: 3, huge: 6 };
const biped: Record<AnimalSize, number> = { fine: 0.125, diminutive: 0.25, tiny: 0.5, small: 0.75, medium: 1, large: 2, huge: 4 };

/** Light, medium and heavy load of an animal with `strength` and `size`. */
export function animalLimits(animal: { strength: number; size: AnimalSize; quadruped?: true }): Limits {
  const base = carryLimits(animal.strength, 'medium');
  const factor = (animal.quadruped ? quadruped : biped)[animal.size];
  return { light: Math.floor(base.light * factor), medium: Math.floor(base.medium * factor), heavy: Math.floor(base.heavy * factor) };
}

type Carrying = Required<Pick<AnimalStats, 'strength' | 'size'>> & AnimalStats;
const find = (catalog: Catalog, id: string): Item | undefined => catalog.items.find((item) => item.id === id);
/** The animal block of an item that can carry a load. */
export function carryingAnimal(item: Item | undefined): Carrying | undefined {
  const animal = item?.type === 'gear' ? item.animal : undefined;
  return animal?.strength && animal.size ? animal as Carrying : undefined;
}
export const isCarrier = (item: Item | undefined) => item?.type === 'gear' && Boolean(item.container?.carrier);
const round = (value: number) => Math.round(value * 100) / 100;

function categoryOf(weight: number, limits: Limits): LoadCategory {
  if (weight <= limits.light) return 'light';
  if (weight <= limits.medium) return 'medium';
  return weight <= limits.heavy ? 'heavy' : 'over';
}

/** Pounds held by a carrier entry, and its load category when it is an animal. */
export function carrierLoad(catalog: Catalog, inventory: Inventory | undefined, key: string):
  { weight: number; limits?: Limits; category?: LoadCategory } | undefined {
  const entry = inventory?.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  if (!entry || !isCarrier(item)) return undefined;
  const weight = round(inventory!.entries.filter((candidate) => candidate.container === key)
    .reduce((sum, candidate) => sum + entryWeight(catalog, candidate) * candidate.quantity, 0));
  const animal = carryingAnimal(item);
  if (!animal) return { weight };
  const limits = animalLimits(animal);
  return { weight, limits, category: categoryOf(weight, limits) };
}

/** The effective armor category of a barding entry, after its material. */
function bardingCategory(catalog: Catalog, entry: InventoryEntry) {
  const item = find(catalog, entry.itemId);
  return entry.barding && item?.type === 'armor' ? effectiveGear(catalog, item, entry).category : undefined;
}

export interface MountInfo {
  key: string; name: string;
  /** Land speed after barding and load. */
  speed: number;
  climb?: number; fly?: { speed: number; maneuver?: string };
  /** True when medium or heavy barding grounds a flying mount. */
  grounded: boolean;
  /** Run at ×3: heavy barding or a heavy load. */
  runTriple: boolean;
  combatTrained: boolean; exoticSaddle: boolean;
}

/** The mount for an equipped entry with an `animal` that has `speed`; undefined otherwise. */
export function mountInfo(catalog: Catalog, inventory: Inventory | undefined, key: string): MountInfo | undefined {
  const entry = inventory?.entries.find((candidate) => candidate.key === key);
  const item = entry && find(catalog, entry.itemId);
  const animal = item?.type === 'gear' ? item.animal : undefined;
  if (!entry || entry.location !== 'equipped' || !animal?.speed) return undefined;
  const barding = inventory!.entries.filter((candidate) => candidate.container === key)
    .map((candidate) => bardingCategory(catalog, candidate)).find(Boolean);
  const load = carrierLoad(catalog, inventory, key)?.category ?? 'light';
  const heavyLoad = load === 'heavy' || load === 'over';
  const bardingSlows = barding === 'medium' || barding === 'heavy';
  const slowed = bardingSlows || load !== 'light';
  const { land, climb, fly, flyManeuver } = animal.speed;
  const grounded = Boolean(fly) && bardingSlows;
  return {
    key, name: customName(catalog, entry),
    speed: slowed ? slowedSpeed(land) : land,
    ...(climb ? { climb } : {}),
    ...(fly && !grounded ? { fly: { speed: fly, ...(flyManeuver ? { maneuver: flyManeuver } : {}) } } : {}),
    grounded,
    runTriple: barding === 'heavy' || heavyLoad,
    combatTrained: Boolean(animal.combatTrained),
    exoticSaddle: Boolean(animal.exoticSaddle),
  };
}

/** Equipped animals whose `riders` include `size`, in inventory order. */
export function rideableMounts(catalog: Catalog, inventory: Inventory | undefined, size: 'small' | 'medium'): MountInfo[] {
  return (inventory?.entries ?? []).flatMap((entry) => {
    const item = find(catalog, entry.itemId);
    if (entry.location !== 'equipped' || item?.type !== 'gear' || !item.animal?.riders?.includes(size)) return [];
    return mountInfo(catalog, inventory, entry.key) ?? [];
  });
}

export type TravelPath = 'highway' | 'road' | 'trackless';
/** Overland movement multipliers by terrain and path (Core, Overland Movement). */
export const terrains: { id: string; name: string; highway: number; road: number; trackless: number }[] = [
  { id: 'desert', name: 'Desert, sandy', highway: 1, road: 0.5, trackless: 0.5 },
  { id: 'forest', name: 'Forest', highway: 1, road: 1, trackless: 0.5 },
  { id: 'hills', name: 'Hills', highway: 1, road: 0.75, trackless: 0.5 },
  { id: 'jungle', name: 'Jungle', highway: 1, road: 0.75, trackless: 0.25 },
  { id: 'moor', name: 'Moor', highway: 1, road: 1, trackless: 0.75 },
  { id: 'mountains', name: 'Mountains', highway: 0.75, road: 0.75, trackless: 0.5 },
  { id: 'plains', name: 'Plains', highway: 1, road: 1, trackless: 0.75 },
  { id: 'swamp', name: 'Swamp', highway: 1, road: 0.75, trackless: 0.5 },
  { id: 'tundra', name: 'Tundra, frozen', highway: 1, road: 0.75, trackless: 0.75 },
];
export const travelPaths: { id: TravelPath; name: string }[] = [
  { id: 'highway', name: 'Highway' }, { id: 'road', name: 'Road or trail' }, { id: 'trackless', name: 'Trackless' },
];

/** Miles walked in an hour and in an 8-hour day, and hustled in an hour. */
export function travelPace(speed: number, terrainId: string, path: TravelPath): { walkHour: number; walkDay: number; hustleHour: number } {
  const multiplier = terrains.find(({ id }) => id === terrainId)?.[path] ?? 1;
  const hour = speed / 10 * multiplier;
  return { walkHour: round(hour), walkDay: round(hour * 8), hustleHour: round(hour * 2) };
}
