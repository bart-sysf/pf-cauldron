import { describe, expect, it } from 'vitest';
import { formatCoins, parseCoins } from '../src/engine/coins';

describe('formatCoins', () => {
  it.each([
    [8390, '83 gp 9 sp'], [5, '5 cp'], [123456, '1,234 gp 5 sp 6 cp'], [0, '0 gp'], [-30, '-3 sp'], [100, '1 gp'], [1005, '10 gp 5 cp'],
  ])('formats %i as %s', (cp, text) => expect(formatCoins(cp)).toBe(text));
});

describe('parseCoins', () => {
  it.each([
    ['25', 2500], ['+25', 2500], ['-3.5', -350], ['12 gp 5 sp', 1250], ['-40sp', -400], ['2 pp 3 cp', 2003],
    ['1,000', 100000], ['  7 GP ', 700], ['-3 sp', -30], ['2.5', 250], ['5 cp 2 sp', 25],
  ])('accepts %s', (text, cp) => expect(parseCoins(text)).toEqual({ ok: true, cp }));

  it.each(['1,5', '3.555', '5 gp 2 gp', 'abc', '', '0', '+0', '0 gp', '12 gp x', '1,00', '12,34,567'])('rejects %j', (text) => {
    const result = parseCoins(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
  });

  it('explains an empty amount', () => {
    expect(parseCoins('')).toEqual({ ok: false, message: 'Enter an amount, for example 25 or 12 gp 5 sp.' });
  });
});
