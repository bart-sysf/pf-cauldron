import { ref } from 'vue';
import { turnedOffExpansionSpell } from '../catalog/character-catalog';
import type { Catalog } from '../catalog/types';
import type { CharacterChoices, Inventory } from '../engine/character';
import {
  componentAsk, componentLine, componentNeeds, consumeComponents, materialList, missingList, missingNeeds, type Choice, type Used,
} from '../engine/spell-components';
import { ids } from './useInventory';

export interface CastResult {
  /** The inventory after the materials came out. Undefined when the character has none. */
  inventory?: Inventory;
  used: Used[];
  /** Text to add to the flash: ` · used …`, ` · without …`. */
  suffix: string;
}
interface Pending { spellId: string; classId: string; name: string; finish: (result: CastResult) => void }

/** The component check and the sheet that Combat and At the table share. */
export function useSpellComponents(props: { catalog: Catalog; choices: CharacterChoices }) {
  const pending = ref<Pending>();
  const fullName = (spellId: string) => props.catalog.spells.find(({ id }) => id === spellId)?.name ?? spellId;
  const lineFor = (spellId: string, classId: string) => componentLine(props.catalog, spellId, classId, props.choices.inventory);

  /** Takes what is carried and says what was used and what was missing. */
  function resolve(spellId: string, classId: string, choice: Choice = {}): CastResult {
    const { needs } = componentNeeds(props.catalog, spellId, classId, choice);
    const missing = missingNeeds(props.choices.inventory, needs);
    const taken = consumeComponents(props.choices.inventory, props.catalog, needs, fullName(spellId), ids);
    return {
      inventory: taken.inventory, used: taken.used,
      suffix: (taken.used.length ? ` · used ${materialList(props.catalog, taken.used)}` : '')
        + (missing.length ? ` · without ${missingList(props.catalog, missing)}` : ''),
    };
  }

  /**
   * Starts a cast. Finishes at once when everything is present, or when `anyway` is set and nothing needs asking.
   * Otherwise opens the component sheet.
   */
  function begin(spellId: string, classId: string, options: { name: string; anyway: boolean }, finish: (result: CastResult) => void) {
    if (turnedOffExpansionSpell(props.catalog, spellId)) return;
    const ask = componentAsk(props.catalog, spellId, classId);
    const { needs } = componentNeeds(props.catalog, spellId, classId);
    if (ask || (!options.anyway && missingNeeds(props.choices.inventory, needs).length)) {
      pending.value = { spellId, classId, name: options.name, finish };
      return;
    }
    finish(resolve(spellId, classId));
  }
  function confirm(choice: Choice) {
    const target = pending.value;
    if (!target) return;
    pending.value = undefined;
    if (turnedOffExpansionSpell(props.catalog, target.spellId)) return;
    target.finish(resolve(target.spellId, target.classId, choice));
  }
  return { pending, lineFor, begin, confirm, resolve, fullName };
}
