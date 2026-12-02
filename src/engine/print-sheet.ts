import type { Catalog } from '../catalog/types';
import type { SpellText } from '../catalog/spell-texts';
import type { CharacterChoices } from './character';

export interface PrintOptions { spells: boolean; gear: boolean; companion: boolean; spellText: boolean }

export function printSheet(_catalog: Catalog, _choices: CharacterChoices, _options: PrintOptions, _texts?: ReadonlyMap<string, SpellText>): never {
  throw new Error('not implemented');
}
