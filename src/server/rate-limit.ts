import { isIP, isIPv6 } from 'node:net';

export interface Limit { capacity: number; perMinute: number }

/** Counts per key in memory. `take` uses one turn and returns 0, or returns the seconds to wait and uses nothing. */
export function createRateLimiter(limits: Limit[], { now = Date.now, maxKeys = 10_000 } = {}) {
  const buckets = new Map<string, { tokens: number[]; at: number }>();
  return {
    take(key: string): number {
      const time = now();
      const known = buckets.get(key);
      const minutes = known ? Math.max(0, time - known.at) / 60_000 : 0;
      const tokens = limits.map((limit, i) => known ? Math.min(limit.capacity, known.tokens[i] + minutes * limit.perMinute) : limit.capacity);
      const wait = Math.max(...tokens.map((have, i) => have >= 1 ? 0 : Math.ceil((1 - have) / limits[i].perMinute * 60)));
      buckets.delete(key);
      if (buckets.size >= maxKeys) buckets.delete(buckets.keys().next().value!);
      buckets.set(key, { tokens: wait ? tokens : tokens.map((have) => have - 1), at: time });
      return wait;
    },
  };
}

/** The visitor's address as the nearest proxy saw it. One IPv6 /64 counts as one visitor. */
export function clientKey(forwardedFor: string | null, socketAddress: string): string {
  const last = forwardedFor?.split(',').at(-1)?.trim();
  const address = last && isIP(last) ? last : socketAddress;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  if (!isIPv6(address)) return address;
  const [head, tail] = address.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

export const requestLimits: Limit[] = [{ capacity: 120, perMinute: 120 }, { capacity: 3_000, perMinute: 20 }];
export const creationLimits: Limit[] = [{ capacity: 30, perMinute: 10 / 60 }];
export const requests = createRateLimiter(requestLimits);
export const creations = createRateLimiter(creationLimits);
