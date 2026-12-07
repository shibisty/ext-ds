import { describe, expect, it } from 'vitest';
import {
  describeStep, findRequest, inferRole, isAction, isAssert, isDynamicId, matchCount, matchText, mergeRecordedStep,
  newStep, normalizeScenario, selectorStability, STEP_LABEL, STEP_TYPES,
} from '../src/shared/testModel';
import type { RequestSummary, TestStep, TestTarget } from '../src/shared/types';

const target = (p: Partial<TestTarget> = {}): TestTarget => ({ selector: '#a', alternatives: [], tag: 'button', ...p });

describe('isDynamicId', () => {
  it('generated ids', () => {
    for (const id of [':r1:', 'ember123', 'react-select-2-input', '123abc', '3f2504e0-4f89-11d3-9a0c-0305e82c3301', 'input_83921', 'radix-:r5:', 'headlessui-menu-button-7']) {
      expect(isDynamicId(id)).toBe(true);
    }
  });
  it('meaningful ids', () => {
    for (const id of ['email', 'login-form', 'submit', 'user-profile', 'main', 'search']) expect(isDynamicId(id)).toBe(false);
  });
});

describe('selectorStability', () => {
  it('data-testid > id > name > aria-label > a path with nth-child', () => {
    const s = (x: string) => selectorStability(x);
    expect(s('[data-testid="x"]')).toBe(100);
    expect(s('#login')).toBe(90);
    expect(s('input[name="email"]')).toBe(80);
    expect(s('[aria-label="Закрыть"]')).toBe(70);
    expect(s('main > div:nth-child(3) > button:nth-child(2)')).toBeLessThan(s('.btn'));
    expect(s('[data-testid="x"]')).toBeGreaterThan(s('#login'));
    expect(s('#login')).toBeGreaterThan(s('input[name="email"]'));
    expect(s('div > div > div > div > div:nth-child(9)')).toBeGreaterThanOrEqual(0);
  });
});

describe('inferRole', () => {
  it('typical elements', () => {
    expect(inferRole('a', undefined, null, true)).toBe('link');
    expect(inferRole('a', undefined, null, false)).toBeUndefined();
    expect(inferRole('button', undefined, null)).toBe('button');
    expect(inferRole('input', 'submit', null)).toBe('button');
    expect(inferRole('input', 'checkbox', null)).toBe('checkbox');
    expect(inferRole('input', 'email', null)).toBe('textbox');
    expect(inferRole('input', 'password', null)).toBeUndefined();
    expect(inferRole('select', undefined, null)).toBe('combobox');
    expect(inferRole('h2', undefined, null)).toBe('heading');
    expect(inferRole('div', undefined, 'dialog')).toBe('dialog');
    expect(inferRole('div', undefined, null)).toBeUndefined();
  });
});

describe('mergeRecordedStep', () => {
  const fill = (sel: string, v: string) => newStep({ type: 'fill', target: target({ selector: sel }), value: v });
  it('consecutive typing into one field collapses, into another one it does not', () => {
    let steps: TestStep[] = [];
    steps = mergeRecordedStep(steps, fill('#a', 'h'));
    steps = mergeRecordedStep(steps, fill('#a', 'hello'));
    expect(steps).toHaveLength(1);
    expect((steps[0] as any).value).toBe('hello');
    steps = mergeRecordedStep(steps, fill('#b', 'x'));
    expect(steps).toHaveLength(2);
  });
  it('scrolling collapses; a click between steps breaks the series', () => {
    let steps: TestStep[] = [];
    steps = mergeRecordedStep(steps, newStep({ type: 'scroll', x: 0, y: 100 }));
    steps = mergeRecordedStep(steps, newStep({ type: 'scroll', x: 0, y: 500 }));
    expect(steps).toHaveLength(1);
    expect((steps[0] as any).y).toBe(500);
    steps = mergeRecordedStep(steps, newStep({ type: 'click', target: target() }));
    steps = mergeRecordedStep(steps, newStep({ type: 'scroll', x: 0, y: 900 }));
    expect(steps.map((s) => s.type)).toEqual(['scroll', 'click', 'scroll']);
    // double click: two clicks on the same element are replaced with one dbl step
    const c = (sel: string) => newStep({ type: 'click', target: target({ selector: sel }) });
    let d: TestStep[] = [c('#x'), c('#y'), c('#y')];
    d = mergeRecordedStep(d, newStep({ type: 'click', target: target({ selector: '#y' }), dbl: true }));
    expect(d.map((s) => (s as any).target.selector)).toEqual(['#x', '#y']);
    expect((d[1] as any).dbl).toBe(true);
    const only = mergeRecordedStep([c('#a')], newStep({ type: 'click', target: target({ selector: '#b' }), dbl: true }));
    expect(only).toHaveLength(2); // a click on another element is left alone
    const f1 = fill('#a', '1');
    const again = mergeRecordedStep(mergeRecordedStep(mergeRecordedStep([], f1), newStep({ type: 'click', target: target() })), fill('#a', '2'));
    expect(again).toHaveLength(3);
  });
});

describe('comparisons', () => {
  it('matchText', () => {
    expect(matchText('equals', '  Hello \n  world ', 'Hello world')).toBe(true);
    expect(matchText('equals', 'Hello', 'hello')).toBe(false);
    expect(matchText('contains', 'Добро пожаловать, Анна!', 'Анна')).toBe(true);
    expect(matchText('regex', 'Order #123', '^Order #\\d+$')).toBe(true);
    expect(matchText('regex', 'x', '(')).toBe(false);
  });
  it('matchCount', () => {
    expect(matchCount('equals', 3, 3)).toBe(true);
    expect(matchCount('atLeast', 3, 4)).toBe(false);
    expect(matchCount('atMost', 3, 4)).toBe(true);
  });
});

describe('findRequest', () => {
  const req = (p: Partial<RequestSummary>): RequestSummary => ({ id: '1', tabId: 1, method: 'POST', url: 'http://localhost:8081/api/login', type: 'xmlhttprequest', startTime: 1000, status: 200, ...p });
  it('method, URL pattern, status and time', () => {
    const list = [req({}), req({ id: '2', method: 'GET', url: 'http://localhost:8081/api/users/7', startTime: 2000, status: 404 })];
    expect(findRequest(list, { method: 'POST', url: '/api/login' }, 900)?.id).toBe('1');
    expect(findRequest(list, { method: 'GET', url: '/api/users/:id', status: 404 }, 900)?.id).toBe('2');
    expect(findRequest(list, { method: 'GET', url: '/api/users/:id', status: 200 }, 900)).toBeNull();
    expect(findRequest(list, { method: 'ANY', url: 'localhost:8081/api/*' }, 900)?.id).toBe('1');
    expect(findRequest(list, { method: 'POST', url: '/api/login' }, 1500)).toBeNull(); // happened before the action
    expect(findRequest(list, { method: 'DELETE', url: '/api/login' }, 0)).toBeNull();
    expect(findRequest([req({ status: undefined })], { method: 'POST', url: '/api/login', status: 200 }, 0)).toBeNull(); // no response yet
  });
});

describe('normalizeScenario', () => {
  it('drops garbage steps and adds id/enabled', () => {
    const r = normalizeScenario({ name: ' Вход ', startUrl: 'http://x', steps: [
      { type: 'goto', url: 'http://x' },
      { type: 'click', target: { selector: '#go' } },
      { type: 'click', target: {} },
      { type: 'dance' },
      null,
      { type: 'wait', ms: 5, enabled: false, id: 'keep' },
    ] });
    expect(r?.skipped).toBe(3);
    expect(r?.scenario.name).toBe('Вход');
    expect(r?.scenario.steps).toHaveLength(3);
    expect(r?.scenario.steps[1]).toMatchObject({ enabled: true, target: { selector: '#go', alternatives: [], tag: 'div' } });
    expect(r?.scenario.steps[2]).toMatchObject({ id: 'keep', enabled: false });
    expect(typeof r?.scenario.steps[0].id).toBe('string');
  });
  it('not a scenario: null', () => {
    expect(normalizeScenario(null)).toBeNull();
    expect(normalizeScenario({ steps: 'x' })).toBeNull();
    expect(normalizeScenario([])).toBeNull();
  });
});

describe('step descriptions', () => {
  it('every type has a label and a description', () => {
    const t = target({ text: 'Войти' });
    const samples: Record<string, TestStep> = {
      goto: newStep({ type: 'goto', url: 'http://x' }), nav: newStep({ type: 'nav', action: 'back' }),
      click: newStep({ type: 'click', target: t }), fill: newStep({ type: 'fill', target: t, value: 'a' }),
      select: newStep({ type: 'select', target: t, value: 'a' }), check: newStep({ type: 'check', target: t, checked: true }),
      press: newStep({ type: 'press', key: 'Enter' }), scroll: newStep({ type: 'scroll', x: 0, y: 5 }), hover: newStep({ type: 'hover', target: t }),
      wait: newStep({ type: 'wait', ms: 100 }), assertVisible: newStep({ type: 'assertVisible', target: t }), assertHidden: newStep({ type: 'assertHidden', target: t }),
      assertText: newStep({ type: 'assertText', target: t, op: 'equals', expected: 'x' }), assertValue: newStep({ type: 'assertValue', target: t, op: 'contains', expected: 'x' }),
      assertCount: newStep({ type: 'assertCount', selector: 'li', op: 'atLeast', expected: 2 }), assertUrl: newStep({ type: 'assertUrl', op: 'regex', expected: 'x' }),
      assertTitle: newStep({ type: 'assertTitle', op: 'equals', expected: 'x' }), assertRequest: newStep({ type: 'assertRequest', method: 'POST', url: '/a', status: 201 }),
    };
    for (const type of STEP_TYPES) {
      expect(STEP_LABEL[type].length).toBeGreaterThan(0);
      expect(describeStep(samples[type]).length).toBeGreaterThan(0);
    }
    expect(describeStep(samples.click)).toContain('Войти');
    expect(isAction('click')).toBe(true);
    expect(isAction('assertText')).toBe(false);
    expect(isAssert('assertRequest')).toBe(true);
  });
});
