import { ref } from 'vue';

export type Theme = 'system' | 'light' | 'dark';
const key = 'cauldron:theme';

function stored(): Theme {
  try {
    const value = localStorage.getItem(key);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

const theme = ref<Theme>('system');
let loaded = false;

/** The Appearance choice. A stored Light or Dark wins; System follows `prefers-color-scheme`. */
export function useTheme() {
  if (!loaded && typeof localStorage !== 'undefined') {
    theme.value = stored();
    loaded = true;
  }
  function setTheme(next: Theme) {
    theme.value = next;
    try {
      if (next === 'system') localStorage.removeItem(key);
      else localStorage.setItem(key, next);
    } catch { /* the choice still applies to this page */ }
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
  }
  return { theme, setTheme };
}
