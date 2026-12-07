import { matchUrl } from './mockMatch';
import type { CountOp, RequestSummary, StepType, TestScenario, TestStep, TestTarget, TextOp } from './types';
import { t } from './i18n/core';

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type StepBody = DistributiveOmit<TestStep, 'id' | 'enabled'>;

export const STEP_TYPES: StepType[] = [
  'goto', 'nav', 'click', 'fill', 'select', 'check', 'press', 'scroll', 'hover', 'wait',
  'assertVisible', 'assertHidden', 'assertText', 'assertValue', 'assertCount', 'assertUrl', 'assertTitle', 'assertRequest',
];

export const STEP_LABEL: Record<StepType, string> = {
  goto: 'Go to URL', nav: 'Back / forward / reload', click: 'Click', fill: 'Type text', select: 'Select option',
  check: 'Checkbox / radio', press: 'Press a key', scroll: 'Scroll', hover: 'Hover', wait: 'Pause',
  assertVisible: 'Assert: visible', assertHidden: 'Assert: hidden / absent', assertText: 'Assert: text', assertValue: 'Assert: field value',
  assertCount: 'Assert: element count', assertUrl: 'Assert: URL', assertTitle: 'Assert: title', assertRequest: 'Assert: request sent',
};

export const newStep = (body: StepBody, extra: Partial<Pick<TestStep, 'enabled' | 'note' | 'timeout'>> = {}): TestStep =>
  ({ id: crypto.randomUUID(), enabled: true, ...extra, ...body }) as TestStep;

/** Steps that do something to the page ("request sent after the action" is counted from them). */
export const isAction = (t: StepType) => ['goto', 'nav', 'click', 'fill', 'select', 'check', 'press', 'hover'].includes(t);
export const isAssert = (t: StepType) => t.startsWith('assert');

export const stepTarget = (s: TestStep): TestTarget | undefined => ('target' in s ? s.target : undefined);

/* ---------- description ---------- */

export function describeTarget(t: TestTarget): string {
  if (t.text) return `«${t.text.length > 40 ? `${t.text.slice(0, 39)}…` : t.text}» <${t.tag}>`;
  const name = t.label || t.placeholder || t.name;
  return name ? `«${name}» <${t.tag}>` : `${t.selector}`;
}

const op = (o: TextOp): string => ({ equals: '=', contains: t('contains'), regex: t('matches') })[o];
const COUNT_OP: Record<CountOp, string> = { equals: '=', atLeast: '≥', atMost: '≤' };

export function describeStep(s: TestStep): string {
  switch (s.type) {
    case 'goto': return t('Go to: {url}', { url: s.url });
    case 'nav': return { back: t('Back'), forward: t('Forward'), reload: t('Reload the page') }[s.action];
    case 'click': return `${s.dbl ? t('Double click') : s.button === 'right' ? t('Right click') : s.button === 'middle' ? t('Middle click') : t('Click')}: ${describeTarget(s.target)}`;
    case 'fill': return t('Type "{value}" → {target}', { value: s.value, target: describeTarget(s.target) });
    case 'select': return t('Select "{value}" → {target}', { value: s.value, target: describeTarget(s.target) });
    case 'check': return `${s.checked ? t('Check') : t('Uncheck')}: ${describeTarget(s.target)}`;
    case 'press': return `${t('Press {key}', { key: s.key })}${s.target ? ` → ${describeTarget(s.target)}` : ''}`;
    case 'scroll': return t('Scroll to ({x}, {y})', { x: s.x, y: s.y });
    case 'hover': return `${t('Hover')}: ${describeTarget(s.target)}`;
    case 'wait': return t('Pause {ms} ms', { ms: s.ms });
    case 'assertVisible': return `${t('Visible')}: ${describeTarget(s.target)}`;
    case 'assertHidden': return `${t('Hidden or absent')}: ${describeTarget(s.target)}`;
    case 'assertText': return t('Text of {target} {op} "{expected}"', { target: describeTarget(s.target), op: op(s.op), expected: s.expected });
    case 'assertValue': return t('Value of {target} {op} "{expected}"', { target: describeTarget(s.target), op: op(s.op), expected: s.expected });
    case 'assertCount': return t('Count of "{selector}" {op} {expected}', { selector: s.selector, op: COUNT_OP[s.op], expected: s.expected });
    case 'assertUrl': return `URL ${op(s.op)} «${s.expected}»`;
    case 'assertTitle': return t('Title {op} "{expected}"', { op: op(s.op), expected: s.expected });
    case 'assertRequest': return `${t('Request')} ${s.method} ${s.url}${s.status ? ` → ${s.status}` : ''}`;
  }
}

/* ---------- recording: merging steps ---------- */

/** Consecutive typing into one field and consecutive scrolling collapse into a single step. */
export function mergeRecordedStep(steps: TestStep[], incoming: TestStep): TestStep[] {
  // dblclick arrives after two ordinary clicks on the same element: replace them with one step.
  if (incoming.type === 'click' && incoming.dbl) {
    let n = steps.length;
    while (n > 0 && steps.length - n < 2) {
      const prev = steps[n - 1];
      if (prev.type === 'click' && !prev.dbl && prev.target.selector === incoming.target.selector) n--; else break;
    }
    return [...steps.slice(0, n), incoming];
  }
  const last = steps[steps.length - 1];
  if (last && last.type === 'fill' && incoming.type === 'fill' && last.target.selector === incoming.target.selector) {
    return [...steps.slice(0, -1), { ...last, value: incoming.value }];
  }
  if (last && last.type === 'scroll' && incoming.type === 'scroll') {
    return [...steps.slice(0, -1), { ...last, x: incoming.x, y: incoming.y }];
  }
  return [...steps, incoming];
}

/* ---------- selector stability ---------- */

/** Does the id look framework-generated (such ids change from load to load)? */
export function isDynamicId(id: string): boolean {
  return (
    !id ||
    /^\d/.test(id) ||
    /[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ||
    /\d{4,}/.test(id) ||
    /:/.test(id) ||
    /^(ember|react-|rc[-_]|radix-|headlessui-|mui-|ext-gen|yui_|__|ng-|v-|svelte-|:r)/i.test(id) ||
    /[_-][0-9a-z]{5,}$/i.test(id) && /\d/.test(id.slice(-6)) && /[a-z]/i.test(id.slice(-6))
  );
}

/** A rough selector "reliability" score 0–100: the higher, the less likely it breaks when the markup changes. */
export function selectorStability(sel: string): number {
  let score = 50;
  if (/^\[data-(testid|test|cy|qa)=/.test(sel)) score = 100;
  else if (/^#[^\s>:.[]+$/.test(sel)) score = 90;
  else if (/^[a-z]*\[name=/.test(sel)) score = 80;
  else if (/^\[aria-label=/.test(sel)) score = 70;
  else if (/\[placeholder=/.test(sel)) score = 65;
  else if (/^a\[href=/.test(sel)) score = 60;
  const nth = (sel.match(/:nth-(?:child|of-type)\(/g) ?? []).length;
  const depth = (sel.match(/>/g) ?? []).length;
  return Math.max(0, score - nth * 25 - depth * 5);
}

/** ARIA role of the element (as Playwright computes it for getByRole), for the typical cases. */
export function inferRole(tag: string, type: string | undefined, roleAttr: string | null | undefined, hasHref = false): string | undefined {
  if (roleAttr) return roleAttr.split(/\s+/)[0];
  const t = tag.toLowerCase();
  if (t === 'a') return hasHref ? 'link' : undefined;
  if (t === 'button') return 'button';
  if (t === 'select') return 'combobox';
  if (t === 'textarea') return 'textbox';
  if (/^h[1-6]$/.test(t)) return 'heading';
  if (t === 'img') return 'img';
  if (t === 'nav') return 'navigation';
  if (t === 'ul' || t === 'ol') return 'list';
  if (t === 'li') return 'listitem';
  if (t === 'table') return 'table';
  if (t === 'input') {
    const ty = (type ?? 'text').toLowerCase();
    if (['button', 'submit', 'reset', 'image'].includes(ty)) return 'button';
    if (ty === 'checkbox') return 'checkbox';
    if (ty === 'radio') return 'radio';
    if (ty === 'range') return 'slider';
    if (ty === 'number') return 'spinbutton';
    if (ty === 'search') return 'searchbox';
    if (['text', 'email', 'tel', 'url'].includes(ty)) return 'textbox';
  }
  return undefined;
}

/* ---------- comparisons ---------- */

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

export function matchText(op: TextOp, actual: string, expected: string): boolean {
  if (op === 'equals') return norm(actual) === norm(expected);
  if (op === 'contains') return norm(actual).includes(norm(expected));
  try { return new RegExp(expected).test(actual); } catch { return false; }
}

export function matchCount(op: CountOp, actual: number, expected: number): boolean {
  return op === 'equals' ? actual === expected : op === 'atLeast' ? actual >= expected : actual <= expected;
}

/** The first matching request from the log that started at or after sinceTs. The status, if given, must already be known. */
export function findRequest(
  requests: RequestSummary[],
  spec: { method: string; url: string; status?: number },
  sinceTs: number,
): RequestSummary | null {
  for (const r of requests) {
    if (r.startTime < sinceTs - 50) continue;
    if (spec.method !== 'ANY' && r.method.toUpperCase() !== spec.method.toUpperCase()) continue;
    if (!matchUrl(spec.url, false, r.url)) continue;
    if (spec.status !== undefined && r.status !== spec.status) continue;
    return r;
  }
  return null;
}

/* ---------- import ---------- */

const hasTarget = (t: any) => t && typeof t.selector === 'string' && t.selector.length > 0;
const NEEDS_TARGET: StepType[] = ['click', 'fill', 'select', 'check', 'hover', 'assertVisible', 'assertHidden', 'assertText', 'assertValue'];

/** Validates and completes a scenario from a file. Invalid steps are dropped and counted. */
export function normalizeScenario(raw: unknown): { scenario: TestScenario; skipped: number } | null {
  const r = raw as any;
  if (!r || typeof r !== 'object' || !Array.isArray(r.steps)) return null;
  let skipped = 0;
  const steps: TestStep[] = [];
  for (const s of r.steps) {
    if (!s || !STEP_TYPES.includes(s.type) || (NEEDS_TARGET.includes(s.type) && !hasTarget(s.target))) { skipped++; continue; }
    const target = s.target ? { alternatives: [], tag: 'div', ...s.target } : undefined;
    steps.push({ ...s, ...(target ? { target } : {}), id: typeof s.id === 'string' ? s.id : crypto.randomUUID(), enabled: s.enabled !== false } as TestStep);
  }
  return {
    skipped,
    scenario: {
      id: crypto.randomUUID(),
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : t('Imported test'),
      startUrl: typeof r.startUrl === 'string' ? r.startUrl : '',
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
      viewport: r.viewport,
      steps,
    },
  };
}
