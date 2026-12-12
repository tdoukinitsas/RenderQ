import { onUnmounted, watch } from 'vue';
import { useSettingsStore } from '~/stores/settings';

// Also read by the inline script in nuxt.config.ts, which sets the theme before the first paint
export const THEME_STORAGE_KEY = 'renderq.theme';

/** Applies the Appearance setting (dark, light or the system's) to the page; call once, from the main page */
export function useTheme() {
  const settings = useSettingsStore();
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function apply() {
    const theme = settings.theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : settings.theme;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_STORAGE_KEY, settings.theme); } catch { /* not remembered */ }
  }

  watch(() => settings.theme, apply);
  systemDark.addEventListener('change', apply);
  onUnmounted(() => systemDark.removeEventListener('change', apply));
  return { apply };
}
