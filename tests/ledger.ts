import { readFileSync } from 'node:fs';

/** One parsed row of a specific weapon or armor ledger in `tests/fixtures/`. */
export interface LedgerRow {
  name: string;
  id: string;
  /** Pack that owns the record, from the section heading. */
  owner: string;
  price: number;
  weight: number;
  base: string;
  enhancement: number;
  second?: number;
  abilities: string[];
  choices: Record<string, string>;
  material?: string;
  strengthRating?: number;
  overrides: Record<string, number | string | null>;
  spikes: boolean;
  /** Power IDs, written as `` `id` "Name" `` in the last column. */
  powers: string[];
  text: string;
}

const number = (text: string) => Number(text.replaceAll(',', '').replace('−', '-'));

/** Splits `a, bane(x)[y], c` at top-level commas. */
function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '[' || char === '(') depth += 1;
    if (char === ']' || char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** The text between the first `[` and its matching `]`. */
function bracketed(text: string): string | undefined {
  const start = text.indexOf('[');
  if (start < 0) return undefined;
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === '[') depth += 1;
    if (text[index] === ']') depth -= 1;
    if (depth === 0) return text.slice(start + 1, index);
  }
  return undefined;
}

export function readLedger(file: string): LedgerRow[] {
  const text = readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');
  const rows: LedgerRow[] = [];
  let owner = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) owner = /\(`([a-z-]+)`\)$/.exec(line)?.[1] ?? '';
    if (!line.startsWith('| ') || !owner) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 6 || !cells[1]!.startsWith('`')) continue;
    const [rawName, rawId, price, weight, build, powers] = cells as [string, string, string, string, string, string];
    const id = rawId.replaceAll('`', '');
    const inherit = /^as (?:`([a-z0-9-]+)`|([a-z]+))$/.exec(build);
    const powerText = powers.split(/\bModes\b/)[0]!;
    const own = [...powerText.matchAll(/(?<!→ )`([a-z][a-z-]*)` "/g)].map((match) => match[1]!);
    if (inherit) {
      const from = inherit[1] ?? rows.find((row) => row.id.endsWith(`-${inherit[2]}`))?.id;
      const parent = rows.find((row) => row.id === from);
      if (!parent) throw new Error(`Unknown ledger parent for ${id}`);
      rows.push({ ...parent, name: rawName, id, price: number(price) * 100, weight: Number(weight), powers: [...new Set([...parent.powers, ...own])], text: powers });
      continue;
    }
    const [main, wielder] = build.split('; W:');
    const base = /`([a-z0-9-]+)`/.exec(main!)![1]!;
    const enhancementMatch = /\+(\d+)(?:\/\+(\d+))?/.exec(main!);
    const inside = bracketed(main!);
    const abilities: string[] = [];
    const choices: Record<string, string> = {};
    for (const part of inside ? splitTop(inside) : []) {
      const bane = /^([a-z-]+)\(([a-z ]+)\)/.exec(part);
      if (bane) {
        abilities.push(bane[1]!);
        choices[bane[1]!] = bane[2]!;
      } else abilities.push(part);
    }
    const overrides: LedgerRow['overrides'] = {};
    let spikes = false;
    for (const [, group] of main!.matchAll(/\(([^)]*)\)/g)) {
      if (group!.includes('spikes: true')) spikes = true;
      for (const pair of group!.split(',').map((part) => part.trim())) {
        const match = /^(category|maxDex|checkPenalty|spellFailure) (.+)$/.exec(pair);
        if (match) overrides[match[1]!] = match[1] === 'category' ? match[2]! : match[2] === 'null' ? null : number(match[2]!);
      }
    }
    const rating = /strength rating (\d+)/.exec(main!);
    rows.push({
      name: rawName.replace(/ \(existing\)$/, ''), id, owner, price: number(price) * 100, weight: Number(weight), base,
      enhancement: enhancementMatch ? Number(enhancementMatch[1]) : 0,
      ...(enhancementMatch?.[2] ? { second: Number(enhancementMatch[2]) } : {}),
      abilities, choices, ...(/\{([a-z-]+)\}/.exec(main!) ? { material: /\{([a-z-]+)\}/.exec(main!)![1] } : {}),
      ...(rating ? { strengthRating: Number(rating[1]) } : {}),
      overrides, spikes, powers: own, text: `${powers}${wielder ? ` W:${wielder}` : ''}`,
    });
  }
  return rows;
}
