/** All money is integer copper pieces (cp): 1 sp = 10 cp, 1 gp = 100 cp, 1 pp = 1,000 cp. */
export function formatCoins(cp: number): string {
  const sign = cp < 0 ? '-' : '';
  const value = Math.abs(Math.round(cp));
  const gp = Math.floor(value / 100);
  const sp = Math.floor(value % 100 / 10);
  const copper = value % 10;
  const parts = [
    ...(gp ? [`${gp.toLocaleString('en-US')} gp`] : []),
    ...(sp ? [`${sp} sp`] : []),
    ...(copper ? [`${copper} cp`] : []),
  ];
  return parts.length ? sign + parts.join(' ') : '0 gp';
}

export type CoinParse = { ok: true; cp: number } | { ok: false; message: string };

const unitValues = { pp: 1000, gp: 100, sp: 10, cp: 1 } as const;
const hint = 'Enter an amount, for example 25 or 12 gp 5 sp.';

/** Parses `25`, `-3.5`, `12 gp 5 sp`, `2 pp 3 cp` into signed copper pieces. */
export function parseCoins(text: string): CoinParse {
  const fail = (message = hint): CoinParse => ({ ok: false, message });
  let rest = text.trim().toLowerCase();
  if (!rest) return fail();
  let sign = 1;
  if (rest[0] === '+' || rest[0] === '-' || rest[0] === '−') {
    sign = rest[0] === '+' ? 1 : -1;
    rest = rest.slice(1).trim();
  }
  if (!rest) return fail();
  let total = 0;
  const bare = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(rest);
  if (bare) {
    const whole = Number(bare[1].replaceAll(',', ''));
    const fraction = bare[2] === undefined ? 0 : Number(bare[2].padEnd(2, '0'));
    total = whole * 100 + fraction;
  } else {
    const seen = new Set<string>();
    const groups = rest.split(/(?<=[a-z])\s*(?=\d)|(?<=[a-z])\s+/).filter(Boolean);
    if (!groups.length) return fail();
    for (const group of groups) {
      const match = /^(\d+)\s*(pp|gp|sp|cp)$/.exec(group.trim());
      if (!match) return fail();
      const unit = match[2] as keyof typeof unitValues;
      if (seen.has(unit)) return fail(`Use each coin type once, for example 12 gp 5 sp.`);
      seen.add(unit);
      total += Number(match[1]) * unitValues[unit];
    }
  }
  if (!total) return fail();
  if (!Number.isSafeInteger(total)) return fail('That amount is too large.');
  return { ok: true, cp: sign * total };
}
