import { compilePath, parsePattern } from './mockMatch';
import { createResolver } from './template';
import type { Rng } from './generators';
import { isAction } from './testModel';
import type { TestScenario, TestStep, TestTarget, TextOp } from './types';

export interface ExportOptions {
  /** smart: getByTestId/getByLabel/getByRole where the locator is unique; css: always page.locator(). */
  locators: 'smart' | 'css';
  /** Variables for {{…}}: values are substituted at export time. */
  vars: Record<string, string>;
  rng: Rng;
}

/** A JS string in single quotes. */
export const q = (s: string) =>
  `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reOf = (op: TextOp, expected: string) => `new RegExp(${q(op === 'contains' ? escapeRegExp(expected) : expected)})`;

/** Playwright locator for a step target. */
export function locatorFor(t: TestTarget, kind: 'field' | 'any', mode: 'smart' | 'css'): string {
  const css = `page.locator(${q(t.selector)})`;
  if (mode === 'css') return css;
  const u = t.unique ?? {};
  if (t.testId && u.testId) return `page.getByTestId(${q(t.testId)})`;
  if (kind === 'field' && t.label && u.label) return `page.getByLabel(${q(t.label)}, { exact: true })`;
  if (kind === 'field' && t.placeholder && u.placeholder) return `page.getByPlaceholder(${q(t.placeholder)}, { exact: true })`;
  if (t.role && t.name && u.role) return `page.getByRole(${q(t.role)}, { name: ${q(t.name)}, exact: true })`;
  return css;
}

/** A request URL predicate built from our pattern (`/api/users/:id`, `localhost:8081/api/*`). */
function requestPredicate(urlPattern: string, method: string, status?: number): string {
  const p = parsePattern(urlPattern);
  const parts = [`${compilePath(p.path).re.toString()}.test(u.pathname)`];
  if (p.host && !p.host.includes('*')) parts.unshift(`${p.host.includes(':') ? 'u.host' : 'u.hostname'} === ${q(p.host)}`);
  if (p.scheme) parts.unshift(`u.protocol === ${q(`${p.scheme}:`)}`);
  if (method !== 'ANY') parts.push(`r.request().method() === ${q(method.toUpperCase())}`);
  if (status !== undefined) parts.push(`r.status() === ${status}`);
  return `(r) => { const u = new URL(r.url()); return ${parts.join(' && ')}; }`;
}

export function exportPlaywright(scenario: TestScenario, opts: ExportOptions): string {
  const resolver = createResolver({ vars: opts.vars, rng: opts.rng });
  const r = (s: string) => resolver.render(s);
  const steps = scenario.steps.filter((s) => s.enabled);

  // Waiting for the response must start BEFORE the action, so the declaration is hoisted above the last action.
  const hoisted = new Map<number, string[]>();
  const promiseName = new Map<number, string>();
  let counter = 0;
  steps.forEach((s, i) => {
    if (s.type !== 'assertRequest') return;
    let j = -1;
    for (let k = i - 1; k >= 0; k--) if (isAction(steps[k].type) && steps[k].type !== 'goto') { j = k; break; }
    const name = `response${++counter}`;
    promiseName.set(i, name);
    const line = `const ${name} = page.waitForResponse(${requestPredicate(s.url, s.method, s.status)});`;
    const at = Math.max(j, 0);
    hoisted.set(at, [...(hoisted.get(at) ?? []), line]);
  });

  const body: string[] = [];
  const push = (line: string) => body.push(`  ${line}`);
  const templated = (s: TestStep) => JSON.stringify(s).includes('{{');

  steps.forEach((s, i) => {
    for (const line of hoisted.get(i) ?? []) push(line);
    if (s.note) push(`// ${s.note.replace(/\n/g, ' ')}`);
    const L = (t: TestTarget, kind: 'field' | 'any' = 'any') => locatorFor(t, kind, opts.locators);
    switch (s.type) {
      case 'goto': return push(`await page.goto(${q(r(s.url))});`);
      case 'nav': return push(s.action === 'back' ? 'await page.goBack();' : s.action === 'forward' ? 'await page.goForward();' : 'await page.reload();');
      case 'click': {
        const o = s.button && s.button !== 'left' ? `{ button: ${q(s.button)} }` : '';
        return push(`await ${L(s.target)}.${s.dbl ? 'dblclick' : 'click'}(${o});`);
      }
      case 'fill': {
        if (templated(s)) push(`// the value was a template: ${s.value.replace(/\n/g, ' ')}`);
        return push(`await ${L(s.target, 'field')}.fill(${q(r(s.value))});`);
      }
      case 'select': return push(`await ${L(s.target, 'field')}.selectOption(${q(r(s.value))});`);
      case 'check': return push(`await ${L(s.target, 'field')}.${s.checked ? 'check' : 'uncheck'}();`);
      case 'press': return push(s.target ? `await ${L(s.target, 'field')}.press(${q(r(s.key))});` : `await page.keyboard.press(${q(r(s.key))});`);
      case 'scroll': return push(`await page.evaluate(() => window.scrollTo(${s.x}, ${s.y}));`);
      case 'hover': return push(`await ${L(s.target)}.hover();`);
      case 'wait': return push(`await page.waitForTimeout(${s.ms});`);
      case 'assertVisible': return push(`await expect(${L(s.target)}).toBeVisible();`);
      case 'assertHidden': return push(`await expect(${L(s.target)}).toBeHidden();`);
      case 'assertText': {
        const loc = L(s.target);
        const exp = r(s.expected);
        return push(s.op === 'equals' ? `await expect(${loc}).toHaveText(${q(exp)});` : s.op === 'contains' ? `await expect(${loc}).toContainText(${q(exp)});` : `await expect(${loc}).toHaveText(${reOf('regex', exp)});`);
      }
      case 'assertValue': {
        const loc = L(s.target, 'field');
        const exp = r(s.expected);
        return push(s.op === 'equals' ? `await expect(${loc}).toHaveValue(${q(exp)});` : `await expect(${loc}).toHaveValue(${reOf(s.op, exp)});`);
      }
      case 'assertCount': {
        const loc = `page.locator(${q(s.selector)})`;
        return push(s.op === 'equals' ? `await expect(${loc}).toHaveCount(${s.expected});`
          : `expect(await ${loc}.count()).${s.op === 'atLeast' ? 'toBeGreaterThanOrEqual' : 'toBeLessThanOrEqual'}(${s.expected});`);
      }
      case 'assertUrl': {
        const exp = r(s.expected);
        return push(s.op === 'equals' ? `await expect(page).toHaveURL(${q(exp)});` : `await expect(page).toHaveURL(${reOf(s.op, exp)});`);
      }
      case 'assertTitle': {
        const exp = r(s.expected);
        return push(s.op === 'equals' ? `await expect(page).toHaveTitle(${q(exp)});` : `await expect(page).toHaveTitle(${reOf(s.op, exp)});`);
      }
      case 'assertRequest': return push(`await ${promiseName.get(i)};`);
    }
  });

  const head = [
    `// Scenario "${scenario.name.replace(/\n/g, ' ')}", exported from Dev Studio`,
    `import { test, expect } from '@playwright/test';`,
    '',
  ];
  if (scenario.viewport) head.push(`test.use({ viewport: { width: ${scenario.viewport.width}, height: ${scenario.viewport.height} } });`, '');
  return [...head, `test(${q(scenario.name)}, async ({ page }) => {`, ...body, '});', ''].join('\n');
}
