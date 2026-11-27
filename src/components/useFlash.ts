import { readonly, ref, type Ref } from 'vue';

export interface Flash { id: number; message: string; action?: { label: string; run: () => void } }

const maxFlashes = 3;
const flashes = ref<Flash[]>([]);
/** Sheets that are open right now. Flashes stay hidden meanwhile so they never cover a sheet's buttons. */
const openSheets = ref(0);
export const sheetOpened = () => { openSheets.value++; };
export const sheetClosed = () => { openSheets.value = Math.max(0, openSheets.value - 1); };
export const flashesHidden = readonly(openSheets);
const timeouts = new Map<number, number>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;

function stop(id: number) {
  const timer = timers.get(id);
  if (timer !== undefined) clearTimeout(timer);
  timers.delete(id);
}

export function dismiss(id: number) {
  stop(id);
  timeouts.delete(id);
  flashes.value = flashes.value.filter((entry) => entry.id !== id);
}

function start(id: number) {
  stop(id);
  timers.set(id, setTimeout(() => dismiss(id), timeouts.get(id)));
}

/** Shows a short notice at the bottom of the page. Running its action dismisses it. */
export function flash(message: string, action?: Flash['action'], timeout = 6000): number {
  const id = nextId++;
  const entry: Flash = action
    ? { id, message, action: { label: action.label, run: () => { dismiss(id); action.run(); } } }
    : { id, message };
  timeouts.set(id, timeout);
  flashes.value = [...flashes.value, entry];
  while (flashes.value.length > maxFlashes) dismiss(flashes.value[0].id);
  start(id);
  return id;
}

export function useFlash(): { flashes: Readonly<Ref<readonly Flash[]>>; pause(id: number): void; resume(id: number): void } {
  return {
    flashes: readonly(flashes) as Readonly<Ref<readonly Flash[]>>,
    pause: stop,
    resume: (id) => { if (timeouts.has(id)) start(id); },
  };
}

const pendingKey = 'cauldron-flash';
/** Keeps a notice across a page navigation (sessionStorage; best effort). */
export function flashAfterNavigation(message: string) {
  try { sessionStorage.setItem(pendingKey, message); } catch { /* the notice is optional */ }
}
/** Shows and clears a notice saved by flashAfterNavigation. */
export function flashPending() {
  try {
    const message = sessionStorage.getItem(pendingKey);
    if (message) { sessionStorage.removeItem(pendingKey); flash(message); }
  } catch { /* nothing to show */ }
}
