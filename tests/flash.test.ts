import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismiss, flash, useFlash } from '../src/components/useFlash';

describe('flash notifications', () => {
  const { flashes, pause, resume } = useFlash();
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    flashes.value.forEach(({ id }) => dismiss(id));
    vi.useRealTimers();
  });

  it('keeps at most three and drops the oldest', () => {
    for (const message of ['a', 'b', 'c', 'd']) flash(message);
    expect(flashes.value.map(({ message }) => message)).toEqual(['b', 'c', 'd']);
  });
  it('dismisses itself after the timeout', () => {
    flash('gone', undefined, 1000);
    vi.advanceTimersByTime(999);
    expect(flashes.value).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(flashes.value).toHaveLength(0);
  });
  it('pauses and restarts with the full timeout', () => {
    const id = flash('held', undefined, 1000);
    vi.advanceTimersByTime(900);
    pause(id);
    vi.advanceTimersByTime(5000);
    expect(flashes.value).toHaveLength(1);
    resume(id);
    vi.advanceTimersByTime(999);
    expect(flashes.value).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(flashes.value).toHaveLength(0);
  });
  it('dismisses when its action runs', () => {
    const run = vi.fn();
    flash('undo me', { label: 'Undo', run });
    flashes.value[0].action!.run();
    expect(run).toHaveBeenCalledOnce();
    expect(flashes.value).toHaveLength(0);
  });
});
