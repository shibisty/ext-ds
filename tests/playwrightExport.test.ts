import { describe, expect, it } from 'vitest';
import { exportPlaywright, locatorFor, q } from '../src/shared/playwrightExport';
import { newStep } from '../src/shared/testModel';
import { seededRng } from '../src/shared/template';
import type { TestScenario, TestStep, TestTarget } from '../src/shared/types';

const t = (p: Partial<TestTarget> = {}): TestTarget => ({ selector: '#a', alternatives: [], tag: 'button', ...p });
const opts = (p: object = {}) => ({ locators: 'smart' as const, vars: {}, rng: seededRng(1), ...p });
const scn = (steps: TestStep[], extra: Partial<TestScenario> = {}): TestScenario => ({ id: 's', name: "Вход 'админа'", startUrl: 'http://x', createdAt: 0, steps, ...extra });

describe('q', () => {
  it('escapes quotes, slashes and line breaks', () => {
    expect(q("it's")).toBe("'it\\'s'");
    expect(q('a\\b')).toBe("'a\\\\b'");
    expect(q('a\nb')).toBe("'a\\nb'");
  });
});

describe('locatorFor', () => {
  const smart = t({ testId: 'go', label: 'Email', placeholder: 'you@x.io', role: 'button', name: 'Войти', unique: { testId: true, label: true, placeholder: true, role: true } });
  it('priority: testId → label → placeholder → role → css', () => {
    expect(locatorFor(smart, 'field', 'smart')).toBe("page.getByTestId('go')");
    expect(locatorFor({ ...smart, testId: undefined }, 'field', 'smart')).toBe("page.getByLabel('Email', { exact: true })");
    expect(locatorFor({ ...smart, testId: undefined, label: undefined }, 'field', 'smart')).toBe("page.getByPlaceholder('you@x.io', { exact: true })");
    expect(locatorFor({ ...smart, testId: undefined, label: undefined, placeholder: undefined }, 'any', 'smart')).toBe("page.getByRole('button', { name: 'Войти', exact: true })");
    expect(locatorFor(t(), 'any', 'smart')).toBe("page.locator('#a')");
  });
  it('ambiguous "smart" locators are not used; css mode is always css', () => {
    expect(locatorFor({ ...smart, unique: {} }, 'field', 'smart')).toBe("page.locator('#a')");
    expect(locatorFor(smart, 'field', 'css')).toBe("page.locator('#a')");
    expect(locatorFor({ ...smart, testId: undefined, label: undefined, placeholder: undefined }, 'field', 'smart')).toContain('getByRole');
  });
});

describe('exportPlaywright', () => {
  const steps = [
    newStep({ type: 'goto', url: 'http://localhost:3000/login' }),
    newStep({ type: 'fill', target: t({ selector: 'input[name="email"]', label: 'Email', unique: { label: true } }), value: '{{email}}' }),
    newStep({ type: 'fill', target: t({ selector: '#pw' }), value: 'se"cret' }),
    newStep({ type: 'check', target: t({ selector: '#remember' }), checked: true }),
    newStep({ type: 'select', target: t({ selector: 'select[name="c"]' }), value: 'de' }),
    newStep({ type: 'click', target: t({ selector: '[data-testid="go"]', testId: 'go', unique: { testId: true } }), button: 'right' }),
    newStep({ type: 'assertRequest', method: 'POST', url: '/api/login', status: 200 }),
    newStep({ type: 'press', key: 'Enter' }),
    newStep({ type: 'scroll', x: 0, y: 400 }),
    newStep({ type: 'assertText', target: t({ selector: 'h1' }), op: 'contains', expected: "Привет, Анна" }),
    newStep({ type: 'assertValue', target: t({ selector: '#pw' }), op: 'regex', expected: '^\\d+$' }),
    newStep({ type: 'assertCount', selector: 'li', op: 'atLeast', expected: 3 }),
    newStep({ type: 'assertUrl', op: 'contains', expected: '/dashboard' }),
    newStep({ type: 'assertTitle', op: 'equals', expected: 'Панель' }),
    newStep({ type: 'assertVisible', target: t({ selector: '.toast' }) }),
    newStep({ type: 'assertHidden', target: t({ selector: '.spinner' }) }),
    newStep({ type: 'wait', ms: 500 }),
    newStep({ type: 'nav', action: 'reload' }),
  ];
  const code = exportPlaywright(scn(steps, { viewport: { width: 1280, height: 720 } }), opts({ vars: { email: 'ann@example.com' } }));

  it('main steps', () => {
    expect(code).toContain("import { test, expect } from '@playwright/test';");
    expect(code).toContain("test.use({ viewport: { width: 1280, height: 720 } });");
    expect(code).toContain("test('Вход \\'админа\\'', async ({ page }) => {");
    expect(code).toContain("await page.goto('http://localhost:3000/login');");
    expect(code).toContain("await page.getByLabel('Email', { exact: true }).fill('ann@example.com');");
    expect(code).toContain("// the value was a template: {{email}}");
    expect(code).toContain("await page.locator('#pw').fill('se\"cret');");
    expect(code).toContain("await page.locator('#remember').check();");
    expect(code).toContain("await page.locator('select[name=\"c\"]').selectOption('de');");
    expect(code).toContain("await page.getByTestId('go').click({ button: 'right' });");
    expect(code).toContain("await page.keyboard.press('Enter');");
    expect(code).toContain('await page.evaluate(() => window.scrollTo(0, 400));');
    expect(code).toContain("await page.waitForTimeout(500);");
    expect(code).toContain('await page.reload();');
  });

  it('assertions', () => {
    expect(code).toContain("await expect(page.locator('h1')).toContainText('Привет, Анна');");
    expect(code).toContain("await expect(page.locator('#pw')).toHaveValue(new RegExp('^\\\\d+$'));");
    expect(code).toContain("expect(await page.locator('li').count()).toBeGreaterThanOrEqual(3);");
    expect(code).toContain("await expect(page).toHaveURL(new RegExp('/dashboard'));");
    expect(code).toContain("await expect(page).toHaveTitle('Панель');");
    expect(code).toContain("await expect(page.locator('.toast')).toBeVisible();");
    expect(code).toContain("await expect(page.locator('.spinner')).toBeHidden();");
  });

  it('waiting for the response is declared BEFORE the action and awaited at the assertion', () => {
    const decl = code.indexOf('const response1 = page.waitForResponse(');
    const click = code.indexOf(".click({ button: 'right' })");
    const wait = code.indexOf('await response1;');
    expect(decl).toBeGreaterThan(-1);
    expect(decl).toBeLessThan(click);
    expect(wait).toBeGreaterThan(click);
    expect(code).toMatch(/r\.request\(\)\.method\(\) === 'POST' && r\.status\(\) === 200/);
    expect(code).toContain('.test(u.pathname)');
  });

  it('css mode and disabled steps', () => {
    const css = exportPlaywright(scn([newStep({ type: 'click', target: t({ testId: 'go', unique: { testId: true } }) }), newStep({ type: 'click', target: t({ selector: '#off' }) }, { enabled: false })]), opts({ locators: 'css' }));
    expect(css).toContain("page.locator('#a').click();");
    expect(css).not.toContain('#off');
  });

  it('the result is syntactically valid JavaScript (checked by the Node parser)', async () => {
    const fs = await import('node:fs');
    const cp = await import('node:child_process');
    const file = `${process.env.TMPDIR ?? '/tmp'}/ds-export-${Date.now()}.mjs`;
    fs.writeFileSync(file, code);
    try { cp.execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); } finally { fs.rmSync(file, { force: true }); }
  });
});
