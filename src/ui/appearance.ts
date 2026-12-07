import { DEFAULT_A11Y } from '@/shared/storage';
import type { A11ySettings, Settings } from '@/shared/types';

export const TEXT_SIZES = [1, 1.15, 1.3, 1.5] as const;

const media = (q: string): boolean => {
  try { return matchMedia(q).matches; } catch { return false; }
};

/** Applies theme and accessibility options to the current page through attributes on <html> (see ui/styles.css). */
export function applyAppearance(s: Settings, root: HTMLElement = document.documentElement): void {
  const dark = s.theme === 'dark' || (s.theme === 'auto' && media('(prefers-color-scheme: dark)'));
  root.dataset.theme = dark ? 'dark' : 'light';
  const flag = (name: string, on: boolean) => { if (on) root.setAttribute(name, ''); else root.removeAttribute(name); };
  flag('data-contrast', s.a11y.contrast);
  flag('data-rm', s.a11y.reduceMotion);
  flag('data-focus', s.a11y.focusRing);
  flag('data-spacing', s.a11y.spacing);
  root.style.setProperty('--zoom', String(TEXT_SIZES.includes(s.a11y.textSize as (typeof TEXT_SIZES)[number]) ? s.a11y.textSize : 1));
}

/** Accessibility defaults taken from the operating system: offered once, on the welcome page. */
export function systemA11y(): A11ySettings {
  return {
    ...DEFAULT_A11Y,
    contrast: media('(prefers-contrast: more)') || media('(forced-colors: active)'),
    reduceMotion: media('(prefers-reduced-motion: reduce)'),
  };
}
