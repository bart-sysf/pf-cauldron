import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '../src/components/deferred';

describe('deferred write', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('writes the last value once, after a pause', () => {
    const write = vi.fn();
    const later = deferred<string>(write, 500);
    later.push('a');
    vi.advanceTimersByTime(400);
    later.push('ab');
    vi.advanceTimersByTime(400);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(write.mock.calls).toEqual([['ab']]);
  });

  it('writes at once on flush, and only what is waiting', () => {
    const write = vi.fn();
    const later = deferred<string>(write, 500);
    later.flush();
    later.push('a');
    later.flush();
    vi.advanceTimersByTime(1000);
    later.flush();
    expect(write.mock.calls).toEqual([['a']]);
  });
});
