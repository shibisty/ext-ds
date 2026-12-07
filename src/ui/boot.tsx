import React from 'react';
import ReactDOM from 'react-dom/client';
import { initI18n } from '@/shared/i18n';
import { DEFAULT_SETTINGS, getSettings, normalizeSettings, settingsItem } from '@/shared/storage';
import { applyAppearance } from './appearance';
import './styles.css';

/**
 * Common start of every extension page: language and appearance are applied BEFORE the app module is loaded.
 * That is why `load` is a dynamic import: UI modules may call t() at module level (label tables and the like)
 * and always see the right language. A language change simply reloads the page.
 */
export async function bootUi(load: () => Promise<React.ComponentType>): Promise<void> {
  let settings = await getSettings().catch(() => DEFAULT_SETTINGS);
  document.documentElement.lang = await initI18n(() => location.reload());
  applyAppearance(settings);
  settingsItem.watch((v) => { settings = normalizeSettings(v); applyAppearance(settings); });
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyAppearance(settings));
  } catch { /* no matchMedia: the theme simply does not follow the system */ }

  const App = await load();
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
}
