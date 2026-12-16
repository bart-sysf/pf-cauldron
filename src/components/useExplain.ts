import { computed, inject, ref, shallowRef, watchEffect, type InjectionKey, type Ref } from 'vue';
import { explain, type ExplainInput, type ExplainKey, type ExplainSheet } from '../engine/explain';

const key = 'cauldron:explain';

// The getter runs inside the `try`: reading the global `localStorage` can itself throw when the browser blocks it.
export function readExplain(storage: () => Storage) {
  try {
    return storage().getItem(key) === 'on';
  } catch {
    return false;
  }
}

export function writeExplain(storage: () => Storage, on: boolean) {
  try {
    if (on) storage().setItem(key, 'on');
    else storage().removeItem(key);
  } catch { /* the choice still applies to this page */ }
}

const explaining = ref(false);
let loaded = false;

/** The "Explain numbers" switch, kept per device. */
export function useExplain() {
  if (!loaded && typeof window !== 'undefined') {
    explaining.value = readExplain(() => localStorage);
    loaded = true;
  }
  function setExplaining(on: boolean) {
    explaining.value = on;
    writeExplain(() => localStorage, on);
  }
  return { explaining, setExplaining };
}

/** A sheet other than the character's own, such as the Combat view's. */
export interface ExplainSource { sheet: Ref<ExplainSheet>; combat: boolean }
export interface ExplainHost { open(key: ExplainKey, source?: ExplainSource): void }
export const explainHostKey: InjectionKey<ExplainHost> = Symbol('explain-host');
export const explainSourceKey: InjectionKey<ExplainSource> = Symbol('explain-source');

/** For a number: whether it can be tapped, and how to open its popup. Never active without a host, as on shared sheets. */
export function useExplainTrigger() {
  const host = inject(explainHostKey, null);
  const source = inject(explainSourceKey, null);
  const { explaining } = useExplain();
  return {
    active: computed(() => explaining.value && host !== null),
    open: (number: ExplainKey) => host?.open(number, source ?? undefined),
  };
}

/** The state of the one popup: the open number, and the numbers opened from it. */
export function useExplainHost(input: () => ExplainInput | undefined) {
  const keys = shallowRef<ExplainKey[]>([]);
  const source = shallowRef<ExplainSource>();
  const explanation = computed(() => {
    const number = keys.value.at(-1);
    const base = number && input();
    if (!number || !base) return undefined;
    const own = source.value;
    return explain(own ? { ...base, sheet: own.sheet.value, combat: own.combat } : base, number);
  });
  function open(number: ExplainKey, from?: ExplainSource) {
    source.value = from;
    keys.value = [number];
  }
  const push = (number: ExplainKey) => { keys.value = [...keys.value, number]; };
  const back = () => { keys.value = keys.value.slice(0, -1); };
  function close() {
    keys.value = [];
    source.value = undefined;
  }
  // The number can disappear while it is open: the popup closes with it.
  watchEffect(() => { if (keys.value.length && !explanation.value) close(); });
  return { explanation, nested: computed(() => keys.value.length > 1), open, push, back, close };
}
