import { describe, expect, it } from 'vitest';
import { renderStep, runScenario, type RunEnv, type RunOptions } from '../src/shared/testRunner';
import { newStep } from '../src/shared/testModel';
import { seededRng } from '../src/shared/template';
import type { RequestSummary, StepExecResult, TestScenario, TestStep, TestTarget } from '../src/shared/types';

const target = (p: Partial<TestTarget> = {}): TestTarget => ({ selector: '#a', alternatives: [], tag: 'button', ...p });
const scenario = (steps: TestStep[]): TestScenario => ({ id: 's', name: 't', startUrl: 'http://x', createdAt: 0, steps });

/** An environment with a virtual clock: sleep does not really wait, it moves the time. */
function fakeEnv(o: Partial<{
  exec: (s: TestStep, call: number) => StepExecResult | Error;
  requests: () => RequestSummary[];
  nav: () => boolean;
  abortAfter: number;
}> = {}) {
  let t = 1_000_000;
  let calls = 0;
  let navFlag = false;
  const log: string[] = [];
  const execs: TestStep[] = [];
  const env: RunEnv = {
    now: () => t,
    sleep: async (ms) => { t += ms; log.push(`sleep:${ms}`); },
    aborted: () => (o.abortAfter !== undefined && execs.length >= o.abortAfter),
    goto: async (url) => { log.push(`goto:${url}`); },
    nav: async (a) => { log.push(`nav:${a}`); },
    exec: async (s) => {
      execs.push(s);
      t += 10;
      const r = o.exec ? o.exec(s, ++calls) : { ok: true, ms: 10 };
      if (r instanceof Error) { if (o.nav?.()) navFlag = true; throw r; }
      return r;
    },
    waitPageReady: async () => { log.push('ready'); },
    navigationStarted: () => { const f = navFlag; navFlag = false; return f; },
    requests: async () => (o.requests ? o.requests() : []),
    screenshot: async () => 'data:image/jpeg;base64,AAA',
  };
  return { env, log, execs, setNav: () => { navFlag = true; } };
}
const opts = (p: Partial<RunOptions> = {}): RunOptions => ({ vars: {}, rng: seededRng(1), stepDelay: 0, defaultTimeout: 500, stopOnFail: true, ...p });

describe('runScenario', () => {
  it('a successful run: steps in order, goto/wait bypass the page', async () => {
    const { env, log, execs } = fakeEnv();
    const r = await runScenario(scenario([
      newStep({ type: 'goto', url: 'http://x/start' }),
      newStep({ type: 'click', target: target() }),
      newStep({ type: 'wait', ms: 250 }),
      newStep({ type: 'assertUrl', op: 'contains', expected: 'x' }),
    ]), env, opts());
    expect(r.status).toBe('passed');
    expect(r.steps.map((s) => s.status)).toEqual(['passed', 'passed', 'passed', 'passed']);
    expect(execs.map((s) => s.type)).toEqual(['click', 'assertUrl']);
    expect(log).toContain('goto:http://x/start');
    expect(log).toContain('sleep:250');
  });

  it('template values expand identically in every step of a run', async () => {
    const { env, execs } = fakeEnv();
    await runScenario(scenario([
      newStep({ type: 'fill', target: target(), value: '{{email}}' }),
      newStep({ type: 'fill', target: target({ selector: '#b' }), value: '{{email}}' }),
      newStep({ type: 'assertValue', target: target(), op: 'equals', expected: '{{email}}' }),
    ]), env, opts({ vars: { email: '{{random.email}}' } }));
    const values = execs.map((s: any) => s.value ?? s.expected);
    expect(values[0]).toMatch(/@/);
    expect(values[0]).not.toContain('{{');
    expect(values[1]).toBe(values[0]);
    expect(values[2]).toBe(values[0]);
  });

  it('a failure stops the run: the remaining steps are skipped and there is a screenshot', async () => {
    const { env } = fakeEnv({ exec: (s, n) => (n === 2 ? { ok: false, error: 'элемент не найден', ms: 5 } : { ok: true, ms: 5 }) });
    const steps = [newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() })];
    const r = await runScenario(scenario(steps), env, opts());
    expect(r.status).toBe('failed');
    expect(r.steps.map((s) => s.status)).toEqual(['passed', 'failed', 'skipped']);
    expect(r.steps[1].error).toBe('элемент не найден');
    expect(r.failedStepId).toBe(steps[1].id);
    expect(r.screenshot).toMatch(/^data:image/);
  });

  it('without stopOnFail it continues and the result stays failed', async () => {
    const { env } = fakeEnv({ exec: (s, n) => (n === 1 ? { ok: false, error: 'x', ms: 1 } : { ok: true, ms: 1 }) });
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() })]), env, opts({ stopOnFail: false }));
    expect(r.steps.map((s) => s.status)).toEqual(['failed', 'passed']);
    expect(r.status).toBe('failed');
  });

  it('disabled steps are not run and are not in the result', async () => {
    const { env, execs } = fakeEnv();
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() }, { enabled: false })]), env, opts());
    expect(execs).toHaveLength(1);
    expect(r.steps).toHaveLength(1);
  });

  it('a click caused a navigation: the page did not answer, but that is not an error', async () => {
    const { env, log } = fakeEnv({ exec: () => new Error('The message port closed'), nav: () => true });
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() })]), env, opts());
    expect(r.status).toBe('passed');
    expect(log).toContain('ready');
  });

  it('an assertion interrupted by a navigation is run again on the new page (not silently counted)', async () => {
    for (const step of [newStep({ type: 'assertUrl', op: 'contains', expected: '/done' }), newStep({ type: 'fill', target: target(), value: 'x' })]) {
      const { env, execs } = fakeEnv({ exec: (_s, n) => (n === 1 ? new Error('Execution context was destroyed') : { ok: true, ms: 1 }), nav: () => true });
      const r = await runScenario(scenario([step]), env, opts());
      expect(r.status).toBe('passed');
      expect(execs).toHaveLength(2); // the second time on the new page
    }
  });

  it('if the assertion fails after the navigation, the step fails', async () => {
    const { env } = fakeEnv({ exec: (_s, n) => (n === 1 ? new Error('Execution context was destroyed') : { ok: false, error: 'URL не тот', ms: 1 }), nav: () => true });
    const r = await runScenario(scenario([newStep({ type: 'assertUrl', op: 'contains', expected: '/done' })]), env, opts());
    expect(r.status).toBe('failed');
    expect(r.steps[0].error).toBe('URL не тот');
  });

  it('the first attempt failed (the page is still loading), the second one passes', async () => {
    const { env, execs } = fakeEnv({ exec: (s, n) => (n === 1 ? new Error('Receiving end does not exist') : { ok: true, ms: 1 }) });
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() })]), env, opts());
    expect(r.status).toBe('passed');
    expect(execs).toHaveLength(2);
  });

  it('the page never answered: a clear error', async () => {
    const { env } = fakeEnv({ exec: () => new Error('Receiving end does not exist') });
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() })]), env, opts());
    expect(r.status).toBe('failed');
    expect(r.steps[0].error).toContain('The page does not respond');
  });

  it('assertRequest: takes requests after the last action and waits for one to appear', async () => {
    const t0 = 1_000_000;
    let polls = 0;
    const requests = (): RequestSummary[] => {
      polls++;
      const list: RequestSummary[] = [{ id: '0', tabId: 1, method: 'POST', url: 'http://x/api/login', type: 'xhr', startTime: t0 - 5000, status: 200 }]; // an old one, before the action
      if (polls >= 3) list.push({ id: '1', tabId: 1, method: 'POST', url: 'http://x/api/login', type: 'xhr', startTime: t0 + 50, status: 200 });
      return list;
    };
    const { env } = fakeEnv({ requests });
    const r = await runScenario(scenario([
      newStep({ type: 'click', target: target() }),
      newStep({ type: 'assertRequest', method: 'POST', url: '/api/login', status: 200 }),
    ]), env, opts());
    expect(r.status).toBe('passed');
    expect(polls).toBeGreaterThanOrEqual(3);
    expect(r.steps[1].used).toContain('POST');
  });

  it('assertRequest: only an old request → a timeout error', async () => {
    const { env } = fakeEnv({ requests: () => [{ id: '0', tabId: 1, method: 'POST', url: 'http://x/api/login', type: 'xhr', startTime: 1, status: 200 }] });
    const r = await runScenario(scenario([
      newStep({ type: 'click', target: target() }),
      newStep({ type: 'assertRequest', method: 'POST', url: '/api/login' }, { timeout: 300 }),
    ]), env, opts());
    expect(r.status).toBe('failed');
    expect(r.steps[1].error).toMatch(/was not found within 300 ms/);
  });

  it('abort and a pause between steps', async () => {
    const a = fakeEnv({ abortAfter: 1 });
    const r = await runScenario(scenario([newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() })]), a.env, opts());
    expect(r.status).toBe('aborted');
    expect(r.steps.map((s) => s.status)).toEqual(['passed', 'skipped', 'skipped']);

    const b = fakeEnv();
    await runScenario(scenario([newStep({ type: 'click', target: target() }), newStep({ type: 'click', target: target() })]), b.env, opts({ stepDelay: 300 }));
    expect(b.log.filter((l) => l === 'sleep:300')).toHaveLength(1); // between the two steps, not after the last one
  });

  it('progress is reported along the way', async () => {
    const { env } = fakeEnv();
    const seen: string[] = [];
    await runScenario(scenario([newStep({ type: 'click', target: target() })]), env, opts(), (r) => seen.push(r.steps[0].status));
    expect(seen).toContain('running');
    expect(seen[seen.length - 1]).toBe('passed');
  });

  it('renderStep touches only the text value fields', () => {
    const s = renderStep(newStep({ type: 'fill', target: target({ selector: '#{{x}}' }), value: '{{a}}' }), (x) => x.replace('{{a}}', 'A').replace('{{x}}', 'X'));
    expect((s as any).value).toBe('A');
    expect((s as any).target.selector).toBe('#{{x}}');
  });
});
