import type { FeatureValue, PowerCombat } from '../catalog/types';
import type { FeatureView } from './features';

export interface PowerLine { action: string; effect: string; details: string[]; dc?: number }

const placeholder = /\{(dice|amount|text)([23]?)\}|\{dc\}/g;
const token = /^[+−-]?\d+(?:d\d+)?(?:[+−-]\d+)?/;
const missing = '—';

/**
 * Fills `{dice}`, `{amount}`, `{text}` (with an optional `2` or `3` for the record's second and third value) and `{dc}`.
 * A value is found by its label on the view, so a table row that isn't reached yet doesn't shift the others.
 * `used` holds the labels of the values that were filled; `dc` is true when `{dc}` appears.
 */
export function fillPower(text: string, record: { values?: FeatureValue[] }, view: FeatureView): { text: string; used: Set<string>; dc: boolean } {
  const used = new Set<string>();
  let dc = false;
  const filled = text.replace(placeholder, (match, kind: string | undefined, index: string | undefined) => {
    if (!kind) {
      dc = true;
      return view.dc === undefined || view.dc === null ? missing : String(view.dc);
    }
    const label = record.values?.[(index ? Number(index) : 1) - 1]?.label;
    const value = label === undefined ? undefined : view.values.find((entry) => entry.label === label);
    if (!value) return missing;
    if (kind === 'text') { used.add(label!); return value.text; }
    const found = token.exec(value.text)?.[0];
    if (found === undefined) return missing;
    used.add(label!);
    return kind === 'amount' ? found.replace(/^[+−-]/, '') : found;
  });
  return { text: filled, used, dc };
}

/** The line a power shows in Special attacks. `touch` is the signed touch attack bonus for the power's `attack`. */
export function powerLine(record: { combat?: PowerCombat; summary?: string; values?: FeatureValue[] }, view: FeatureView, touch?: string): PowerLine {
  const combat = record.combat;
  const everyValue = () => view.values.map(({ label, text }) => `${label} ${text}`);
  if (!combat) return { action: '', effect: record.summary ?? '', details: everyValue(), dc: view.dc ?? undefined };
  const used = new Set<string>();
  let dc = false;
  const fill = (text: string) => {
    const result = fillPower(text, record, view);
    result.used.forEach((label) => used.add(label));
    dc ||= result.dc;
    return result.text;
  };
  const attack = combat.attack === 'melee-touch' ? 'Melee touch' : combat.attack === 'ranged-touch' ? 'Ranged touch' : '';
  const action = [fill(combat.action), combat.reach ? fill(combat.reach) : '', attack ? `${attack}${touch ? ` ${touch}` : ''}` : '']
    .filter(Boolean).join(' · ');
  const effect = combat.effect ? fill(combat.effect) : record.summary ?? '';
  return {
    action, effect,
    details: view.values.filter(({ label }) => !used.has(label)).map(({ label, text }) => `${label} ${text}`),
    dc: dc || view.dc === null || view.dc === undefined ? undefined : view.dc,
  };
}
