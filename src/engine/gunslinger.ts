import type { TableSession } from './character';

export function gritPool(gunslinger: boolean, amateur: boolean, wisdom: number | null, extraGrit: number,
  saved?: TableSession['grit']) {
  if (!gunslinger && !amateur) return undefined;
  const maximum = Math.max(1, wisdom ?? 0) + 2 * extraGrit;
  const daily = gunslinger ? maximum : 1 + 2 * extraGrit;
  return { maximum, daily, points: Math.min(maximum, saved?.points ?? daily) };
}
