import { describe, expect, it } from 'vitest';
import { linkError, linkMessages } from '../src/sync/link-messages';
import { busyMessage } from '../src/sync/sync-client';

describe('link messages', () => {
  it('names what went wrong when a link is opened', () => {
    expect(linkError({ kind: 'offline' })).toBe(linkMessages.offline);
    const http = (status: number) => linkError({ kind: 'http', status, body: null });
    expect(http(404)).toBe(linkMessages.gone);
    expect(http(503)).toBe(linkMessages.unavailable);
    expect(http(429)).toBe(busyMessage);
    expect(http(500)).toBe(linkMessages.failed);
  });
});
