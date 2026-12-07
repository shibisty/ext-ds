import { styleOverridesItem } from '@/shared/storage';
import { applyOverrideOp, EMPTY_OVERRIDES, ruleToCss } from '@/shared/styleOverrides';
import type { OverrideOp, OverridesState } from '@/shared/types';

export const STYLE_ID = '__dev_studio_overrides__';
const host = location.hostname;

let state: OverridesState = EMPTY_OVERRIDES;
let lastJson = JSON.stringify(state);
let retryHooked = false;

export const getOverrides = (): OverridesState => state;

/**
 * Our <style> is created empty and rules are added through CSSOM (insertRule): this does not trigger the page's style-src CSP.
 */
function ensureStyleEl(): HTMLStyleElement | null {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (el?.isConnected) return el;
  const parent = document.head ?? document.documentElement;
  if (!parent) {
    if (!retryHooked) {
      retryHooked = true;
      document.addEventListener('DOMContentLoaded', () => apply(), { once: true });
    }
    return null;
  }
  el = document.createElement('style');
  el.id = STYLE_ID;
  parent.appendChild(el);
  return el;
}

function apply() {
  const el = ensureStyleEl();
  const sheet = el?.sheet;
  if (!el || !sheet) return;
  while (sheet.cssRules.length) sheet.deleteRule(0);
  if (!state.enabled) return;
  for (const r of state.rules) {
    if (!r.enabled || !r.props.length) continue;
    try { sheet.insertRule(ruleToCss(r, state.forceImportant), sheet.cssRules.length); } catch { /* invalid selector/value */ }
  }
}

async function persist() {
  const all = { ...(await styleOverridesItem.getValue()) };
  const isDefault = state.rules.length === 0 && state.enabled && state.forceImportant;
  if (isDefault) delete all[host]; else all[host] = state;
  lastJson = JSON.stringify(state);
  await styleOverridesItem.setValue(all);
}

export async function initOverrides() {
  try {
    const all = await styleOverridesItem.getValue();
    state = all[host] ?? EMPTY_OVERRIDES;
    lastJson = JSON.stringify(state);
  } catch { /* storage is unavailable: work with an empty state */ }
  apply();

  // Edits from another tab of this domain, or an import.
  styleOverridesItem.watch((all) => {
    const next = all?.[host] ?? EMPTY_OVERRIDES;
    const json = JSON.stringify(next);
    if (json === lastJson) return;
    state = next;
    lastJson = json;
    apply();
  });

  // The page may have appended its own <style> after ours: move ours to the end.
  window.addEventListener('load', () => {
    const el = document.getElementById(STYLE_ID);
    const parent = el?.parentElement;
    if (el && parent && parent.lastElementChild !== el) { parent.appendChild(el); apply(); }
  });
}

export async function runOverrideOp(op: OverrideOp): Promise<OverridesState> {
  state = applyOverrideOp(state, op);
  apply();
  await persist();
  return state;
}
