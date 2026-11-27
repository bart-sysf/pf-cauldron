import type { Catalog } from '../catalog/types';
import { rulesetVersion } from '../engine/character';
import { createCharacterStorage } from '../storage/character-storage';

/** The storage the app pages use, tied to this build's rules and sources. */
export function createAppStorage(catalog: Catalog, onCommitted?: (id: string, revision: number) => void) {
  return createCharacterStorage({
    rulesetVersion,
    sourceVersions: Object.fromEntries(catalog.manifests.map((manifest) => [manifest.id, manifest.version])),
    onCommitted,
  });
}
