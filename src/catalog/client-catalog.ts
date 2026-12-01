import type { Catalog } from './types';

export const catalogUrl = `/data/${__APP_VERSION__}/catalog.json`;
let pending: Promise<Catalog> | undefined;
let loaded: Catalog | undefined;

/** Fetches the prebuilt catalog once per page; a failed fetch can be retried. */
export function loadBaseCatalog(): Promise<Catalog> {
  pending ??= fetch(catalogUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`The rules request failed (${response.status}).`);
      return response.json() as Promise<Catalog>;
    })
    .then((catalog) => (loaded = catalog))
    .catch((error) => {
      pending = undefined;
      throw error;
    });
  return pending;
}

/** The loaded catalog; only valid inside CatalogGate's children. */
export function baseCatalog(): Catalog {
  if (!loaded) throw new Error('The rules catalog has not loaded yet.');
  return loaded;
}
