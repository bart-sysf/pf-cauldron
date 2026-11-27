import { describe, expect, it } from 'vitest';
import { installMode } from '../src/engine/install-hint';

const base = { standalone: false, coarse: true, dismissed: false, hasPrompt: false, userAgent: 'Mozilla/5.0 (Linux; Android 15)', platform: 'Linux armv81', maxTouchPoints: 5 };

describe('installMode', () => {
  it('hides in an installed app', () => expect(installMode({ ...base, standalone: true, hasPrompt: true })).toBeNull());
  it('hides without touch', () => expect(installMode({ ...base, coarse: false, hasPrompt: true })).toBeNull());
  it('hides once dismissed', () => expect(installMode({ ...base, dismissed: true, hasPrompt: true })).toBeNull());
  it('offers the captured prompt', () => expect(installMode({ ...base, hasPrompt: true })).toBe('prompt'));
  it('explains Add to Home Screen on an iPhone', () => {
    expect(installMode({ ...base, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone' })).toBe('ios');
  });
  it('recognises an iPad that reports MacIntel', () => {
    expect(installMode({ ...base, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios');
  });
  it('does not treat a Mac without touch points as iOS', () => {
    expect(installMode({ ...base, userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBeNull();
  });
  it('shows nothing on Android without a prompt', () => expect(installMode(base)).toBeNull());
  it('prefers the prompt over the iOS text', () => {
    expect(installMode({ ...base, hasPrompt: true, userAgent: 'iPhone', platform: 'iPhone' })).toBe('prompt');
  });
});
