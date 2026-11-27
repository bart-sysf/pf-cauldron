import { describe, expect, it } from 'vitest';
import { hidesLocalSave, relativeTime } from '../src/sync/relative-time';

const now = new Date('2026-11-27T12:00:00.000Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

describe('relativeTime', () => {
  it('reads naturally', () => {
    expect(relativeTime(ago(5), now)).toBe('just now');
    expect(relativeTime(ago(59), now)).toBe('just now');
    expect(relativeTime(ago(300), now)).toBe('5 min ago');
    expect(relativeTime(ago(7200), now)).toBe('2 h ago');
    expect(relativeTime(ago(86400), now)).toBe('1 day ago');
    expect(relativeTime(ago(3 * 86400), now)).toBe('3 days ago');
    expect(relativeTime(ago(-30), now)).toBe('just now');
    expect(relativeTime(null, now)).toBe('earlier');
  });
});

describe('hidesLocalSave', () => {
  it('hides Saved only while sync reads Synced or Syncing', () => {
    expect(hidesLocalSave(undefined, 'ok')).toBe(false);
    expect(hidesLocalSave('synced', 'ok')).toBe(true);
    expect(hidesLocalSave('syncing', 'ok')).toBe(true);
    expect(hidesLocalSave('offline', 'ok')).toBe(false);
    expect(hidesLocalSave('conflict', 'ok')).toBe(false);
    expect(hidesLocalSave('unavailable', 'ok')).toBe(false);
    expect(hidesLocalSave('synced', 'busy')).toBe(false);
    expect(hidesLocalSave('synced', 'error')).toBe(false);
  });
});
