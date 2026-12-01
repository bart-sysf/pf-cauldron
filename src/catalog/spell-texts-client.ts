import type { SpellText } from './spell-texts';

export type { SpellText } from './spell-texts';

let pending: Promise<Map<string, SpellText>> | undefined;

/** Loads the prebuilt spell texts of every source once per page. */
export function loadSpellTexts(): Promise<Map<string, SpellText>> {
  pending ??= fetch(`/data/${__APP_VERSION__}/spell-texts.json`)
    .then((response) => {
      if (!response.ok) throw new Error(`The spell text request failed (${response.status}).`);
      return response.json() as Promise<{ entries: SpellText[] }>;
    })
    .then(({ entries }) => new Map(entries.map((entry) => [entry.id, entry])))
    .catch((error) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
