/** Fills the `chosen` placeholders of a rule choice's effect templates. Pure, so the catalog loader can use it. */
import type { Effect, EffectTemplate } from '../catalog/types';

const placeholder = 'chosen';
const textPlaceholder = '{chosen}';

function fill(value: unknown, pick: string, text: string): unknown {
  if (typeof value === 'string') return value === placeholder ? pick : value.replaceAll(textPlaceholder, text);
  if (Array.isArray(value)) return value.map((item) => fill(item, pick, text));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, pick, text)]));
  }
  return value;
}

/** A new effect with `chosen` replaced by the picked value, and `{chosen}` in text replaced by the pick's text. */
export const fillEffect = (effect: EffectTemplate, pick: string, text: string) => fill(effect, pick, text) as Effect;

/** The saved rule choices with one slot changed. Empty values at the end and empty lists are dropped; `undefined` when nothing is left. */
export function setRuleChoice(choices: Record<string, string[]> | undefined, id: string, index: number, value: string): Record<string, string[]> | undefined {
  const values = [...choices?.[id] ?? []];
  while (values.length < index) values.push('');
  values[index] = value;
  while (values.length && values[values.length - 1] === '') values.pop();
  const { [id]: _previous, ...rest } = choices ?? {};
  const next = values.length ? { ...rest, [id]: values } : rest;
  return Object.keys(next).length ? next : undefined;
}
