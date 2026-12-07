import { matchCount, matchText } from '@/shared/testModel';
import type { StepExecResult, TestStep, TestTarget } from '@/shared/types';
import { setFieldValue } from './forms';
import { setBoxes } from './overlay';
import { t } from '@/shared/i18n/core';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();

export function isVisible(el: Element): boolean {
  try { if ((el as any).checkVisibility && !(el as any).checkVisibility()) return false; } catch { /* old browser */ }
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.visibility !== 'collapse';
}

const brief = (el: Element) => `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${el.classList[0]}` : ''}>`;

/** Looks for the element by the main selector, then the fallbacks, then by text. */
export function findTarget(tg: TestTarget): { el: Element; used: string } | null {
  for (const sel of [tg.selector, ...tg.alternatives]) {
    let found: Element[] = [];
    try { found = Array.from(document.querySelectorAll(sel)); } catch { continue; }
    if (found.length) return { el: found.find(isVisible) ?? found[0], used: sel };
  }
  if (tg.text) {
    const byText = Array.from(document.querySelectorAll(tg.tag)).filter((e) => clean(e.textContent) === tg.text);
    if (byText.length) return { el: byText.find(isVisible) ?? byText[0], used: t('text "{text}"', { text: tg.text }) };
  }
  return null;
}

/** Repeats a check until it returns a result or the time runs out. */
async function poll<T>(fn: () => T | null | undefined | false, timeout: number, onFail: () => string): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() >= end) throw new Error(onFail());
    await sleep(50);
  }
}

const notFound = (tg: TestTarget) => `${t('element not found')}: ${tg.selector}${tg.alternatives.length ? ` ${t('(and {n} fallbacks)', { n: tg.alternatives.length })}` : ''}`;

async function locate(t: TestTarget, timeout: number) {
  return poll(() => findTarget(t), timeout, () => notFound(t));
}

/** As in Playwright: visible, enabled, not moving and not covered by another element. */
async function waitActionable(el: Element, timeout: number, needEnabled = true) {
  const end = Date.now() + timeout;
  let last: DOMRect | null = null;
  for (;;) {
    let reason = '';
    if (!el.isConnected) throw new Error(t('the element disappeared from the page'));
    if (!isVisible(el)) reason = t('the element is not visible');
    else if (needEnabled && (el as HTMLInputElement).disabled) reason = t('the element is disabled');
    else {
      (el as HTMLElement).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' as ScrollBehavior });
      const r = el.getBoundingClientRect();
      if (!last || Math.abs(r.x - last.x) > 1 || Math.abs(r.y - last.y) > 1) reason = t('waiting for the element to stop moving');
      else {
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (top && top !== el && !el.contains(top) && (top as HTMLLabelElement).control !== el) reason = t('covered by the element {el}', { el: brief(top) });
      }
      last = r;
    }
    if (!reason) return;
    if (Date.now() >= end) throw new Error(reason);
    await sleep(50);
  }
}

/** Highlights the element at the moment of the action: handy for watching the playback. */
function flash(el: Element) {
  setBoxes('hover', [el]);
  setTimeout(() => setBoxes('hover', []), 450);
}

/* ---------- input simulation ---------- */

function mouseInit(el: Element, button: number, detail: number): MouseEventInit & { pointerId?: number; pointerType?: string; isPrimary?: boolean } {
  const r = el.getBoundingClientRect();
  return {
    bubbles: true, cancelable: true, composed: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2,
    button, buttons: button === 0 ? 1 : button === 1 ? 4 : 2, detail, pointerId: 1, pointerType: 'mouse', isPrimary: true,
  };
}

function press(el: Element, button: number, detail: number) {
  const init = mouseInit(el, button, detail);
  el.dispatchEvent(new PointerEvent('pointerdown', init));
  el.dispatchEvent(new MouseEvent('mousedown', init));
  (el as HTMLElement).focus?.({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }));
  el.dispatchEvent(new MouseEvent('mouseup', { ...init, buttons: 0 }));
  el.dispatchEvent(new MouseEvent(button === 0 ? 'click' : button === 1 ? 'auxclick' : 'contextmenu', { ...init, buttons: 0 }));
}

function hover(el: Element) {
  const init = mouseInit(el, 0, 0);
  for (const t of ['pointerover', 'pointerenter', 'pointermove']) el.dispatchEvent(new PointerEvent(t, { ...init, buttons: 0 }));
  for (const t of ['mouseover', 'mouseenter', 'mousemove']) el.dispatchEvent(new MouseEvent(t, { ...init, buttons: 0 }));
}

const KEY_CODES: Record<string, string> = { ' ': 'Space', Enter: 'Enter', Escape: 'Escape', Tab: 'Tab', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', Backspace: 'Backspace', Delete: 'Delete' };

function tabbables(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]'))
    .filter((e) => e.tabIndex >= 0 && !(e as HTMLInputElement).disabled && isVisible(e) && (e as HTMLInputElement).type !== 'hidden');
}

/** A key press. The browser performs no default actions for untrusted events, so Enter/Tab/Space are handled separately. */
function pressKey(spec: string, target: Element) {
  const parts = spec.split('+');
  const key = parts.pop() || '+';
  const mods = parts.map((p) => p.toLowerCase());
  const init: KeyboardEventInit = {
    key, code: KEY_CODES[key] ?? (key.length === 1 ? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key),
    bubbles: true, cancelable: true, composed: true,
    ctrlKey: mods.includes('control') || mods.includes('ctrl'), shiftKey: mods.includes('shift'),
    altKey: mods.includes('alt'), metaKey: mods.includes('meta') || mods.includes('cmd'),
  };
  const down = new KeyboardEvent('keydown', init);
  target.dispatchEvent(down);
  if (key.length === 1) target.dispatchEvent(new KeyboardEvent('keypress', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
  if (down.defaultPrevented) return;

  const el = target as HTMLElement;
  if (key === 'Enter') {
    if (el.tagName === 'INPUT' && !/^(button|submit|reset|image|checkbox|radio)$/.test((el as HTMLInputElement).type)) (el as HTMLInputElement).form?.requestSubmit();
    else if (el.tagName === 'BUTTON' || el.tagName === 'A' || (el.tagName === 'INPUT' && /^(button|submit|reset|image)$/.test((el as HTMLInputElement).type))) el.click();
  } else if (key === ' ' && (el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && /^(checkbox|radio|button|submit)$/.test((el as HTMLInputElement).type)))) {
    el.click();
  } else if (key === 'Tab') {
    const list = tabbables();
    const i = list.indexOf(el);
    const next = list[(i + (init.shiftKey ? -1 : 1) + list.length) % list.length];
    next?.focus();
  }
}

/* ---------- steps ---------- */

const textOf = (el: Element) => (el as HTMLElement).innerText ?? el.textContent ?? '';
const valueOf = (el: Element) => ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio' ? String((el as HTMLInputElement).checked) : (el as HTMLInputElement).value ?? '');

async function execute(step: TestStep, timeout: number): Promise<string | undefined> {
  switch (step.type) {
    case 'click': {
      const { el, used } = await locate(step.target, timeout);
      await waitActionable(el, timeout);
      flash(el);
      press(el, step.button === 'right' ? 2 : step.button === 'middle' ? 1 : 0, 1);
      if (step.dbl) { press(el, 0, 2); el.dispatchEvent(new MouseEvent('dblclick', { ...mouseInit(el, 0, 2), buttons: 0 })); }
      return used;
    }
    case 'hover': {
      const { el, used } = await locate(step.target, timeout);
      await waitActionable(el, timeout, false);
      flash(el);
      hover(el);
      return used;
    }
    case 'fill': case 'select': case 'check': {
      const { el, used } = await locate(step.target, timeout);
      await waitActionable(el, timeout);
      flash(el);
      (el as HTMLElement).focus?.({ preventScroll: true });
      const value = step.type === 'check' ? String(step.checked) : step.value;
      const r = setFieldValue(el, value, Math.random);
      if (r.status !== 'filled') throw new Error(r.note ?? t('could not fill {el}', { el: brief(el) }));
      return used;
    }
    case 'press': {
      let el: Element = document.activeElement ?? document.body;
      let used: string | undefined;
      if (step.target) {
        const f = await locate(step.target, timeout);
        await waitActionable(f.el, timeout, false);
        (f.el as HTMLElement).focus?.({ preventScroll: true });
        el = f.el;
        used = f.used;
      }
      pressKey(step.key, el);
      return used;
    }
    case 'scroll':
      window.scrollTo({ left: step.x, top: step.y, behavior: 'instant' as ScrollBehavior });
      return undefined;

    case 'assertVisible': {
      let found = '';
      const used = await poll(() => {
        const f = findTarget(step.target);
        if (!f) { found = notFound(step.target); return false; }
        if (!isVisible(f.el)) { found = t('the element was found ({used}) but is not visible', { used: f.used }); return false; }
        flash(f.el);
        return f.used;
      }, timeout, () => found);
      return used;
    }
    case 'assertHidden': {
      let still = '';
      await poll(() => {
        const f = findTarget(step.target);
        if (!f || !isVisible(f.el)) return true;
        still = t('the element is still visible: {used}', { used: f.used });
        return false;
      }, timeout, () => still);
      return undefined;
    }
    case 'assertText': case 'assertValue': {
      let msg = '';
      const used = await poll(() => {
        const f = findTarget(step.target);
        if (!f) { msg = notFound(step.target); return false; }
        const actual = step.type === 'assertText' ? textOf(f.el) : valueOf(f.el);
        if (matchText(step.op, actual, step.expected)) return f.used;
        msg = t('{what}: expected {op} "{expected}", got "{actual}"', { what: step.type === 'assertText' ? t('text') : t('value'), op: step.op === 'equals' ? '=' : step.op === 'contains' ? t('contains') : 'regex', expected: step.expected, actual: clean(actual).slice(0, 120) });
        return false;
      }, timeout, () => msg);
      return used;
    }
    case 'assertCount': {
      let msg = '';
      await poll(() => {
        let n = 0;
        try { n = document.querySelectorAll(step.selector).length; } catch { throw new Error(`${t('invalid selector')}: ${step.selector}`); }
        if (matchCount(step.op, n, step.expected)) return true;
        msg = t('elements "{selector}": {n}, expected {op} {expected}', { selector: step.selector, n, op: step.op === 'equals' ? '=' : step.op === 'atLeast' ? '≥' : '≤', expected: step.expected });
        return false;
      }, timeout, () => msg);
      return undefined;
    }
    case 'assertUrl': case 'assertTitle': {
      let msg = '';
      await poll(() => {
        const actual = step.type === 'assertUrl' ? location.href : document.title;
        if (matchText(step.op, actual, step.expected)) return true;
        msg = t('{what}: got "{actual}", expected "{expected}"', { what: step.type === 'assertUrl' ? 'URL' : t('title'), actual: actual.slice(0, 160), expected: step.expected });
        return false;
      }, timeout, () => msg);
      return undefined;
    }
    default:
      throw new Error(t('the step "{type}" does not run on the page', { type: step.type }));
  }
}

export async function runStep(step: TestStep, defaultTimeout: number): Promise<StepExecResult> {
  const t0 = performance.now();
  try {
    const used = await execute(step, step.timeout ?? defaultTimeout);
    await new Promise<void>((r) => { setTimeout(r, 30); requestAnimationFrame(() => r()); }); // let the page react
    return { ok: true, used, ms: Math.round(performance.now() - t0) };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e), ms: Math.round(performance.now() - t0) };
  }
}
