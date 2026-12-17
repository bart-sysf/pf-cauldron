import { readFileSync, readdirSync } from 'node:fs';
import { loadCatalog } from '../src/catalog/load';
import { coreCatalog } from '../src/catalog/core';
import type { Catalog } from '../src/catalog/types';

// Shared YAML inputs for the catalog test files. Split by describe group so Vitest runs them on parallel workers.
export const yamlFiles = (directory: URL, prefix = '') => Object.fromEntries(
  readdirSync(directory).filter((path) => path.endsWith('.yaml'))
    .map((path) => [prefix + path, readFileSync(new URL(path, directory), 'utf8')]),
);
export const root = new URL('../src/data/pf1e/core/', import.meta.url);
export const files = () => yamlFiles(root);
export const apgRoot = new URL('../src/data/pf1e/apg/', import.meta.url);
export const ueRoot = new URL('../src/data/pf1e/ue/', import.meta.url);
export const ucRoot = new URL('../src/data/pf1e/uc/', import.meta.url);
export const umRoot = new URL('../src/data/pf1e/um/', import.meta.url);
export const uiRoot = new URL('../src/data/pf1e/ui/', import.meta.url);
export const uwRoot = new URL('../src/data/pf1e/uw/', import.meta.url);
export const argRoot = new URL('../src/data/pf1e/arg/', import.meta.url);
export const acgRoot = new URL('../src/data/pf1e/acg/', import.meta.url);
export const carrionCrownRoot = new URL('../src/data/pf1e/carrion-crown/', import.meta.url);
export const bestiaryRoot = new URL('../src/data/pf1e/bestiary/', import.meta.url);
export const bestiary2Root = new URL('../src/data/pf1e/bestiary-2/', import.meta.url);
export const bestiary6Root = new URL('../src/data/pf1e/bestiary-6/', import.meta.url);
export const ucaRoot = new URL('../src/data/pf1e/uca/', import.meta.url);
export const dungeoneersRoot = new URL('../src/data/pf1e/dungeoneers-handbook/', import.meta.url);
export const armoryRoot = new URL('../src/data/pf1e/adventurers-armory/', import.meta.url);
export const armory2Root = new URL('../src/data/pf1e/adventurers-armory-2/', import.meta.url);
export const arcaneAnthologyRoot = new URL('../src/data/pf1e/arcane-anthology/', import.meta.url);
export const divineAnthologyRoot = new URL('../src/data/pf1e/divine-anthology/', import.meta.url);
export const innerSeaGodsRoot = new URL('../src/data/pf1e/inner-sea-gods/', import.meta.url);
const coreBook = 'Pathfinder RPG Core Rulebook';
export const isCore = (kind: 'spells' | 'feats', id: string) => coreCatalog.sourceByKind[kind][id] === coreBook;
/** The Ultimate Intrigue subset. The Shaman's Witch Hex and familiar options need the Advanced Class Guide grants, which it leaves out. */
export const ui = () => {
  const input: Record<string, string> = {
    ...yamlFiles(root, 'core/'), ...yamlFiles(apgRoot, 'apg/'), ...yamlFiles(ueRoot, 'ue/'), ...yamlFiles(ucRoot, 'uc/'),
    ...yamlFiles(umRoot, 'um/'), ...yamlFiles(ucaRoot, 'uca/'), ...yamlFiles(uiRoot, 'ui/'), ...yamlFiles(dungeoneersRoot, 'dungeoneers-handbook/'),
  };
  delete input['apg/class-choice-options-shaman.yaml'];
  delete input['um/class-choice-options-shaman.yaml'];
  return input;
};
export const extension = () => yamlFiles(new URL('./fixtures/catalog/extension/', import.meta.url), 'extension/');

let core: Catalog | undefined;
/** The Core-only catalog, loaded once per worker for tests that only read it. Never mutate the result. */
export const coreOnly = () => core ??= loadCatalog(files());
