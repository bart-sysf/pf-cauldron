import { loadCatalog } from './load';

// Eager raw imports ensure all catalog errors stop the static build, before shipping data.
export const coreCatalog = loadCatalog(import.meta.glob<string>('../data/pf1e/*/*.yaml', { query: '?raw', import: 'default', eager: true }));
