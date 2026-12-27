import { describe, expect, it } from 'vitest';
import { clientKey, createRateLimiter, creationLimits, requestLimits, type Limit } from '../src/server/rate-limit';

function limiter(limits: Limit[], maxKeys?: number) {
  const clock = { time: 0 };
  return { clock, ...createRateLimiter(limits, { now: () => clock.time, maxKeys }) };
}
const key = '203.0.113.7';

describe('rate limiter', () => {
  it('lets 120 requests through at once, then asks to wait a second', () => {
    const { clock, take } = limiter(requestLimits);
    expect(Array.from({ length: 125 }, () => take(key))).toEqual([...Array(120).fill(0), ...Array(5).fill(1)]);
    clock.time += 1_001;
    expect([take(key), take(key), take(key)]).toEqual([0, 0, 1]);
  });

  it('limits one request every 100 ms over a day', () => {
    const { clock, take } = limiter(requestLimits);
    let allowed = 0;
    for (; clock.time < 24 * 3_600_000; clock.time += 100) if (take(key) === 0) allowed++;
    expect(allowed).toBe(31_799);
  });

  it('lets 30 characters be created, then one every six minutes', () => {
    const { clock, take } = limiter(creationLimits);
    expect(Array.from({ length: 31 }, () => take(key))).toEqual([...Array(30).fill(0), 360]);
    clock.time += 360_001;
    expect(take(key)).toBe(0);
    expect(take(key)).toBeGreaterThan(0);
  });

  it('counts each address on its own', () => {
    const { take } = limiter([{ capacity: 1, perMinute: 1 }]);
    expect(take(key)).toBe(0);
    expect(take(key)).toBe(60);
    expect(take('203.0.113.8')).toBe(0);
  });

  it('forgets the address that was used longest ago', () => {
    const { take } = limiter([{ capacity: 1, perMinute: 1 }], 3);
    for (const address of ['a', 'b', 'c']) take(address);
    take('a');
    take('d');
    expect(take('a')).toBe(60);
    expect(take('c')).toBe(60);
    expect(take('b')).toBe(0);
  });
});

describe('client key', () => {
  it('takes the last forwarded address', () => {
    expect(clientKey('203.0.113.7', '10.0.0.1')).toBe('203.0.113.7');
    expect(clientKey('198.51.100.1, 203.0.113.7', '10.0.0.1')).toBe('203.0.113.7');
  });

  it('falls back to the connection address', () => {
    expect(clientKey(null, '::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(clientKey('junk', '10.0.0.1')).toBe('10.0.0.1');
  });

  it('counts an IPv6 /64 network as one', () => {
    expect(clientKey('2001:db8:1:2:3:4:5:6', 'x')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:0db8:1:2::9', 'x')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:db8::1', 'x')).toBe('2001:db8:0:0::/64');
  });
});
