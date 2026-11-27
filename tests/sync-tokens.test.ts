import { describe, expect, it } from 'vitest';
import { base64url, editLink, idPattern, newWriteSecret, objectKey, parseLinkFragment, readTokenFor, tokenPattern, viewLink } from '../src/sync/tokens';

const id = '0123456789abcdef0123456789abcdef';
const secret = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const token = '6oZqdX5MOLq_qBJ8vppAnT4fk6AP8UiP9zX8-Rev_9A';

describe('sync tokens', () => {
  it('encodes base64url without padding', () => {
    expect(base64url(Uint8Array.from({ length: 32 }, (_, index) => index))).toBe(secret);
  });

  it('derives the read token and key from the worked example', async () => {
    expect(await readTokenFor(secret)).toBe(token);
    expect(objectKey(id, token)).toBe(`characters/${id}-${token}.json`);
  });

  it('builds the links', () => {
    expect(editLink('https://cauldron.example', id, secret)).toBe(`https://cauldron.example/link/#c=${id}&k=${secret}`);
    expect(viewLink('https://cauldron.example', id, token)).toBe(`https://cauldron.example/view/#c=${id}&r=${token}`);
  });

  it('creates valid random secrets', () => {
    const first = newWriteSecret();
    expect(first).toMatch(tokenPattern);
    expect(newWriteSecret()).not.toBe(first);
    expect(idPattern.test(id)).toBe(true);
    expect(idPattern.test('bad/id')).toBe(false);
  });

  it('parses fragments', () => {
    expect(parseLinkFragment('#c=abc&k=short')).toBeNull();
    expect(parseLinkFragment(`#c=abc&r=${token}`)).toEqual({ id: 'abc', token });
    expect(parseLinkFragment(`#c=abc&k=${secret}`)).toEqual({ id: 'abc', secret });
    expect(parseLinkFragment(`c=abc&k=${secret}`)).toEqual({ id: 'abc', secret });
    expect(parseLinkFragment('')).toBeNull();
    expect(parseLinkFragment(`#c=bad/id&k=${secret}`)).toBeNull();
    expect(parseLinkFragment('#c=abc')).toBeNull();
  });
});
