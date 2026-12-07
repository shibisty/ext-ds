import { inferRole, isDynamicId, selectorStability } from '@/shared/testModel';
import type { TestTarget } from '@/shared/types';
import { labelOf } from './forms';
import { cssPath } from './selector';

const TEST_ATTRS = ['data-testid', 'data-test', 'data-cy', 'data-qa'];
const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const attr = (v: string) => v.replace(/["\\]/g, '\\$&');

const isUnique = (sel: string, el: Element) => {
  try { const f = document.querySelectorAll(sel); return f.length === 1 && f[0] === el; } catch { return false; }
};
const count = (sel: string) => { try { return document.querySelectorAll(sel).length; } catch { return 0; } };
const visible = (el: Element) => el.getClientRects().length > 0;

/** Every reasonable way to point at an element (uniqueness is checked separately). */
function candidates(el: Element): string[] {
  const tag = el.tagName.toLowerCase();
  const out: string[] = [];
  for (const a of TEST_ATTRS) { const v = el.getAttribute(a); if (v) out.push(`[${a}="${attr(v)}"]`); }
  if (el.id && !isDynamicId(el.id)) out.push(`#${CSS.escape(el.id)}`);
  const name = el.getAttribute('name');
  if (name && /^(input|select|textarea|button)$/.test(tag)) {
    const base = `${tag}[name="${attr(name)}"]`;
    const v = el.getAttribute('value');
    if (v && /^(radio|checkbox)$/.test((el as HTMLInputElement).type)) out.push(`${base}[value="${attr(v)}"]`);
    out.push(base);
  }
  const aria = el.getAttribute('aria-label');
  if (aria) out.push(`[aria-label="${attr(aria)}"]`, `${tag}[aria-label="${attr(aria)}"]`);
  const ph = el.getAttribute('placeholder');
  if (ph) out.push(`${tag}[placeholder="${attr(ph)}"]`);
  const href = el.getAttribute('href');
  if (tag === 'a' && href && href.length <= 100 && !href.startsWith('javascript:')) out.push(`a[href="${attr(href)}"]`);
  out.push(cssPath(el));
  return [...new Set(out)];
}

const ROLE_SELECTORS: Record<string, string> = {
  link: 'a[href],[role=link]',
  button: 'button,[role=button],input[type=button],input[type=submit],input[type=reset]',
  checkbox: 'input[type=checkbox],[role=checkbox]',
  radio: 'input[type=radio],[role=radio]',
  textbox: 'input:not([type]),input[type=text],input[type=email],input[type=tel],input[type=url],textarea,[role=textbox]',
  combobox: 'select,[role=combobox]',
  heading: 'h1,h2,h3,h4,h5,h6,[role=heading]',
};

const isControl = (el: Element) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);

/** Approximate accessible name of an element (as getByRole will see it). */
function accessibleName(el: Element): string {
  const aria = clean(el.getAttribute('aria-label'));
  if (aria) return aria;
  if (el.tagName === 'INPUT' && /^(button|submit|reset)$/.test((el as HTMLInputElement).type)) return clean((el as HTMLInputElement).value);
  if (isControl(el)) return clean(labelOf(el)) || clean(el.getAttribute('placeholder'));
  return clean(el.textContent);
}

export function buildTarget(el: Element): TestTarget {
  const tag = el.tagName.toLowerCase();
  const uniq = candidates(el).filter((s) => isUnique(s, el)).sort((a, b) => selectorStability(b) - selectorStability(a));
  const selector = uniq[0] ?? cssPath(el);

  const control = isControl(el);
  const testId = TEST_ATTRS.map((a) => el.getAttribute(a)).find(Boolean) ?? undefined;
  const text = control ? undefined : clean(el.textContent).slice(0, 60) || undefined;
  const label = control ? clean(labelOf(el)) || undefined : undefined;
  const placeholder = el.getAttribute('placeholder') || undefined;
  const role = inferRole(tag, (el as HTMLInputElement).type, el.getAttribute('role'), !!el.getAttribute('href'));
  const name = accessibleName(el) || undefined;

  const unique: NonNullable<TestTarget['unique']> = {};
  if (testId) unique.testId = TEST_ATTRS.some((a) => el.getAttribute(a) === testId && count(`[${a}="${attr(testId)}"]`) === 1);
  if (placeholder) unique.placeholder = count(`[placeholder="${attr(placeholder)}"]`) === 1;
  if (label) unique.label = Array.from(document.querySelectorAll('input,select,textarea')).filter((c) => clean(labelOf(c)) === label).length === 1;
  if (role && name) {
    const sel = ROLE_SELECTORS[role] ?? `[role="${role}"]`;
    unique.role = Array.from(document.querySelectorAll(sel)).filter((c) => visible(c) && accessibleName(c) === name).length === 1;
  }

  return { selector, alternatives: uniq.slice(1, 5), tag, text, role, name, testId, label, placeholder, unique };
}

/** Element info for the "add assertion" dialog. */
export function describeForAssert(el: Element) {
  const tag = el.tagName.toLowerCase();
  const value = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)
    ? (el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio' ? String((el as HTMLInputElement).checked) : (el as HTMLInputElement).value
    : null;
  return { tag, text: clean((el as HTMLElement).innerText ?? el.textContent).slice(0, 200), value };
}
