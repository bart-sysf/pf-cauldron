import { ref, watch, type WatchSource } from 'vue';

/** The DOM event an anchor target such as `#skill:acrobatics` gets before focus, so a collapsed family opens first. */
export const revealEvent = 'cauldron-reveal';
/** Asks the collapsed section that holds `element`, if any, to open. Call `nextTick` before focusing it. */
export function revealElement(element: Element | null | undefined) {
  element?.dispatchEvent(new CustomEvent(revealEvent, { bubbles: true }));
}

/**
 * Which skill families are expanded. The defaults apply on mount and whenever `character` changes; after that the state
 * lives in the component until the page reloads.
 */
export function useSkillFamilies(character: WatchSource<unknown>, defaults: () => Iterable<string>) {
  const expanded = ref(new Set<string>());
  watch(character, () => { expanded.value = new Set(defaults()); }, { immediate: true });
  const isExpanded = (id: string) => expanded.value.has(id);
  function toggle(id: string) {
    const next = new Set(expanded.value);
    if (!next.delete(id)) next.add(id);
    expanded.value = next;
  }
  function expand(id: string) {
    if (!expanded.value.has(id)) expanded.value = new Set([...expanded.value, id]);
  }
  return { isExpanded, toggle, expand };
}
