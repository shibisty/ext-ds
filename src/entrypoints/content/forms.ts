import { isTruthy, normalizeForType, pickOption, type OptionLike } from '@/shared/formFill';
import { DEFAULT_TEMPLATES, guessVariable } from '@/shared/formGuess';
import type { Rng } from '@/shared/generators';
import { getForms } from '@/shared/storage';
import { createResolver } from '@/shared/template';
import type { FieldInfo, FillDetail, FillResult } from '@/shared/types';
import { cssPath } from './selector';
import { toast } from './toast';
import { t } from '@/shared/i18n/core';

const SKIP_TYPES = new Set(['submit', 'button', 'image', 'reset', 'file', 'hidden']);
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const esc = (s: string) => CSS.escape(s);

let lastContextTarget: Element | null = null;
/** Remember which element was right-clicked (for "insert value" from the context menu). */
export function trackContextTarget() {
  window.addEventListener('contextmenu', (e) => { lastContextTarget = e.target as Element; }, true);
}

/** The form field matching the element under the cursor (including through a <label>). */
export function closestField(el: Element): Element | null {
  const direct = el.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])');
  const field = direct ?? (el.closest('label') as HTMLLabelElement | null)?.control ?? null;
  if (!field) return null;
  if (field.tagName === 'INPUT' && SKIP_TYPES.has((field as HTMLInputElement).type)) return null;
  return field;
}

export function labelOf(el: Element): string {
  const id = el.getAttribute('id');
  if (id) {
    const l = document.querySelector(`label[for="${esc(id)}"]`);
    if (l && clean(l.textContent)) return clean(l.textContent);
  }
  const wrap = el.closest('label');
  if (wrap) {
    const copy = wrap.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('input,select,textarea').forEach((n) => n.remove());
    if (clean(copy.textContent)) return clean(copy.textContent);
  }
  const aria = el.getAttribute('aria-label');
  if (aria) return clean(aria);
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = clean(by.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
    if (t) return t;
  }
  return '';
}

function hints(el: Element): Omit<FieldInfo, 'selector' | 'options'> {
  const tag = el.tagName.toLowerCase();
  const input = el as HTMLInputElement;
  const type = tag === 'input' ? input.type || 'text' : tag === 'select' ? 'select' : tag === 'textarea' ? 'textarea' : 'contenteditable';
  return {
    tag, type,
    name: el.getAttribute('name') ?? '',
    id: el.getAttribute('id') ?? '',
    label: labelOf(el),
    placeholder: el.getAttribute('placeholder') ?? '',
    autocomplete: el.getAttribute('autocomplete') ?? '',
  };
}

export function describeField(el: Element): FieldInfo {
  const h = hints(el);
  let selector = cssPath(el);
  let options: string[] | undefined;
  if (h.tag === 'select') options = Array.from((el as HTMLSelectElement).options).slice(0, 30).map((o) => clean(o.text));
  if (h.type === 'radio' && h.name) {
    selector = `input[type="radio"][name="${h.name.replace(/["\\]/g, '\\$&')}"]`; // the whole group
    options = Array.from(document.querySelectorAll<HTMLInputElement>(selector)).slice(0, 30).map((r) => labelOf(r) || r.value);
  }
  return { selector, ...h, options };
}

const visible = (el: Element) => el.getClientRects().length > 0;
const fire = (el: Element, ...types: string[]) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

type SetResult = { status: 'filled' | 'unsupported' | 'error'; note?: string };

/** Writes a value into a field so that the page's handlers fire (React/Vue/Angular listen to input/change). */
export function setFieldValue(el: Element, value: string, rng: Rng): SetResult {
  const tag = el.tagName;
  if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) return { status: 'unsupported', note: t('the field is disabled or read-only') };

  if (tag === 'SELECT') {
    const sel = el as HTMLSelectElement;
    const opts: OptionLike[] = Array.from(sel.options).map((o) => ({ value: o.value, text: o.text, disabled: o.disabled }));
    const i = pickOption(opts, value, rng);
    if (i < 0) return { status: 'error', note: t('no option "{value}"', { value }) };
    sel.selectedIndex = i;
    fire(sel, 'input', 'change');
    return { status: 'filled' };
  }

  if (tag === 'TEXTAREA') {
    (el as HTMLTextAreaElement).value = value;
    fire(el, 'input', 'change');
    return { status: 'filled' };
  }

  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    const type = input.type;
    if (SKIP_TYPES.has(type)) return { status: 'unsupported', note: t('the type {type} cannot be filled', { type }) };
    if (type === 'checkbox') {
      if (input.checked !== isTruthy(value)) input.click();
      return { status: 'filled' };
    }
    if (type === 'radio') {
      if (isTruthy(value) && !input.checked) input.click();
      return { status: 'filled' };
    }
    const v = normalizeForType(type, value);
    if (v === '' && value.trim() !== '') return { status: 'error', note: t('the value does not fit a field of type {type}', { type }) };
    input.value = v;
    fire(input, 'input', 'change');
    return input.value === v ? { status: 'filled' } : { status: 'error', note: t('the browser rejected the value') };
  }

  if ((el as HTMLElement).isContentEditable) {
    el.textContent = value;
    fire(el, 'input');
    return { status: 'filled' };
  }
  return { status: 'unsupported', note: t('the element <{tag}> is not a form field', { tag: tag.toLowerCase() }) };
}

/** A value for the set of elements of one selector: a radio group is chosen as a whole, the rest one by one. */
function applyToElements(els: Element[], value: string, rng: Rng): { filled: number; status: FillDetail['status']; note?: string } {
  const radios = els.filter((e) => e.tagName === 'INPUT' && (e as HTMLInputElement).type === 'radio') as HTMLInputElement[];
  if (els.length > 1 && radios.length === els.length) {
    const opts: OptionLike[] = radios.map((r) => ({ value: r.value, text: labelOf(r), disabled: r.disabled }));
    const i = pickOption(opts, value, rng);
    if (i < 0) return { filled: 0, status: 'error', note: t('no option "{value}" (available: {list})', { value, list: opts.map((o) => o.text || o.value).join(', ') }) };
    if (!radios[i].checked) radios[i].click();
    return { filled: 1, status: 'filled' };
  }
  let filled = 0;
  let note: string | undefined;
  let sawError = false;
  for (const el of els) {
    const r = setFieldValue(el, value, rng);
    if (r.status === 'filled') filled++;
    else { sawError ||= r.status === 'error'; note ??= r.note; }
  }
  return filled ? { filled, status: 'filled', note } : { filled: 0, status: sawError ? 'error' : 'unsupported', note };
}

export interface FillRequest { profileId?: string; mappingIds?: string[]; smart?: boolean; notify?: boolean }

export async function runFill(req: FillRequest): Promise<FillResult> {
  const state = await getForms();
  const profile = state.profiles.find((p) => p.id === (req.profileId ?? state.activeProfileId)) ?? state.profiles[0];
  const vars = Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value]));
  const resolver = createResolver({ vars, rng: Math.random });
  const result: FillResult = { filled: 0, smartFilled: 0, missing: 0, unresolved: [], details: [] };
  const touched = new Set<Element>();

  const mappings = (state.mappings[location.hostname] ?? []).filter((m) => m.enabled && (!req.mappingIds || req.mappingIds.includes(m.id)));
  for (const m of mappings) {
    let els: Element[];
    try { els = Array.from(document.querySelectorAll(m.selector)); }
    catch { result.details.push({ mappingId: m.id, selector: m.selector, status: 'error', matches: 0, note: t('invalid selector') }); continue; }
    if (!els.length) {
      result.missing++;
      result.details.push({ mappingId: m.id, selector: m.selector, status: 'missing', matches: 0, note: t('element not found') });
      continue;
    }
    els.forEach((e) => touched.add(e));
    const r = applyToElements(els, resolver.render(m.value), Math.random);
    result.filled += r.filled;
    result.details.push({ mappingId: m.id, selector: m.selector, status: r.status, matches: els.length, note: r.note });
  }

  if ((req.smart ?? state.smartFill) && !req.mappingIds) {
    for (const el of Array.from(document.querySelectorAll('input, textarea, select'))) {
      if (touched.has(el) || !visible(el)) continue;
      const tag = el.tagName;
      const type = tag === 'INPUT' ? (el as HTMLInputElement).type : '';
      if (SKIP_TYPES.has(type) || type === 'checkbox' || type === 'radio') continue;
      const empty = tag === 'SELECT' ? (el as HTMLSelectElement).selectedIndex <= 0 || !(el as HTMLSelectElement).value : !(el as HTMLInputElement).value;
      if (!empty) continue;
      const key = guessVariable({ ...hints(el), tag: tag.toLowerCase() });
      if (!key) continue;
      const r = setFieldValue(el, resolver.render(key in vars ? `{{${key}}}` : DEFAULT_TEMPLATES[key]), Math.random);
      if (r.status === 'filled') {
        result.smartFilled++;
        if (result.details.length < 60) result.details.push({ selector: cssPath(el), status: 'filled', matches: 1, note: t('auto: {key}', { key }) });
      }
    }
  }

  result.unresolved = resolver.unresolved();
  if (req.notify) {
    const parts = [t('Fields filled: {n}', { n: result.filled + result.smartFilled })];
    if (result.missing) parts.push(t('not found: {n}', { n: result.missing }));
    if (result.unresolved.length) parts.push(t('unresolved: {list}', { list: result.unresolved.join(', ') }));
    toast(parts.join(' · '), 3200);
  }
  return result;
}

/** Inserts a template value into the right-clicked field (or the focused one). */
export async function insertIntoTarget(template: string): Promise<boolean> {
  const base = lastContextTarget ?? document.activeElement;
  const el = base ? closestField(base) : null;
  if (!el) { toast(t('Select a form field')); return false; }
  const state = await getForms();
  const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
  const vars = Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value]));
  const resolver = createResolver({ vars, rng: Math.random });
  const r = setFieldValue(el, resolver.render(template), Math.random);
  if (r.status !== 'filled') toast(r.note ?? t('Could not insert the value'));
  return r.status === 'filled';
}

export function checkSelectors(selectors: string[]): number[] {
  return selectors.map((s) => {
    try { return document.querySelectorAll(s).length; } catch { return -1; }
  });
}
