import type { Rng } from './generators';
import { findRequest, isAction } from './testModel';
import { createResolver } from './template';
import type { RequestSummary, RunResult, StepExecResult, StepRun, TestScenario, TestStep } from './types';
import { t } from './i18n/core';

/** Everything a run needs from its environment: page, tab, request log, clock. */
export interface RunEnv {
  now(): number;
  sleep(ms: number): Promise<void>;
  aborted(): boolean;
  /** Go to a URL and wait for the page to load and the content script to be ready. */
  goto(url: string): Promise<void>;
  nav(action: 'back' | 'forward' | 'reload'): Promise<void>;
  /** Run a step on the page. Throws if the page did not answer (e.g. it navigated away). */
  exec(step: TestStep, timeout: number): Promise<StepExecResult>;
  waitPageReady(): Promise<void>;
  /** Has a navigation started since the last call (the flag is reset)? */
  navigationStarted(): boolean;
  requests(): Promise<RequestSummary[]>;
  screenshot(): Promise<string | null>;
}

export interface RunOptions {
  /** Variables for {{…}} in step values (e.g. the active forms profile). */
  vars: Record<string, string>;
  rng: Rng;
  stepDelay: number;
  defaultTimeout: number;
  stopOnFail: boolean;
}

/** Which step fields have {{…}} templates expanded. */
const RENDER_FIELDS = ['value', 'expected', 'url', 'key'] as const;

export function renderStep(step: TestStep, render: (s: string) => string): TestStep {
  const copy: any = { ...step };
  for (const f of RENDER_FIELDS) if (typeof copy[f] === 'string') copy[f] = render(copy[f]);
  return copy;
}

async function waitForRequest(st: Extract<TestStep, { type: 'assertRequest' }>, env: RunEnv, timeout: number, since: number): Promise<StepExecResult> {
  const start = env.now();
  for (;;) {
    const list = await env.requests();
    const hit = findRequest(list, { method: st.method, url: st.url, status: st.status }, since);
    if (hit) return { ok: true, ms: env.now() - start, used: `${hit.method} ${hit.url} → ${hit.status ?? '…'}` };
    if (env.now() - start >= timeout) {
      return {
        ok: false, ms: env.now() - start,
        error: t('Request {request} was not found within {ms} ms (requests in the log: {count})', { request: `${st.method} ${st.url}${st.status ? ` → ${st.status}` : ''}`, ms: timeout, count: list.length }),
      };
    }
    await env.sleep(100);
  }
}

/**
 * A step on the page. If the page changed while the step was running:
 * - a click / Enter may have caused the navigation itself: the old page will not answer, and that is success;
 * - any other step (assertion, typing, hover…) is run again on the new page,
 * otherwise an assertion interrupted by a navigation would count as passed without checking anything.
 */
async function execInPage(st: TestStep, env: RunEnv, timeout: number): Promise<StepExecResult> {
  const mayNavigate = st.type === 'click' || st.type === 'press';
  env.navigationStarted(); // reset the flag
  let lastError = '';
  let plainFailures = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await env.exec(st, timeout);
      if (env.navigationStarted()) await env.waitPageReady();
      return res;
    } catch (e: any) {
      lastError = String(e?.message ?? e);
      const navigated = env.navigationStarted();
      await env.waitPageReady().catch(() => {});
      if (navigated && mayNavigate) return { ok: true, ms: 0 };
      if (!navigated && ++plainFailures >= 2) break; // the page neither changes nor answers: do not wait forever
    }
  }
  return { ok: false, ms: 0, error: t('The page does not respond: {error}', { error: lastError }) };
}

async function executeStep(st: TestStep, env: RunEnv, timeout: number, since: number): Promise<StepExecResult> {
  const t0 = env.now();
  switch (st.type) {
    case 'wait': await env.sleep(st.ms); return { ok: true, ms: env.now() - t0 };
    case 'goto': await env.goto(st.url); return { ok: true, ms: env.now() - t0 };
    case 'nav': await env.nav(st.action); return { ok: true, ms: env.now() - t0 };
    case 'assertRequest': return waitForRequest(st, env, timeout, since);
    default: return execInPage(st, env, timeout);
  }
}

export async function runScenario(
  scenario: TestScenario,
  env: RunEnv,
  opts: RunOptions,
  onProgress: (r: RunResult) => void = () => {},
): Promise<RunResult> {
  const resolver = createResolver({ vars: opts.vars, rng: opts.rng, now: new Date(env.now()) });
  const steps = scenario.steps.filter((s) => s.enabled);
  const runs: StepRun[] = steps.map((s) => ({ stepId: s.id, status: 'pending', ms: 0 }));
  const result: RunResult = { scenarioId: scenario.id, status: 'passed', startedAt: env.now(), durationMs: 0, steps: runs };
  const emit = () => onProgress({ ...result, steps: runs.map((r) => ({ ...r })) });
  let lastActionStart = result.startedAt;

  for (let i = 0; i < steps.length; i++) {
    if (env.aborted()) {
      runs.slice(i).forEach((r) => { r.status = 'skipped'; });
      result.status = 'aborted';
      break;
    }
    const st = renderStep(steps[i], (x) => resolver.render(x));
    const run = runs[i];
    run.status = 'running';
    emit();

    const t0 = env.now();
    if (isAction(st.type)) lastActionStart = t0; // "request sent" is counted from the last action
    try {
      const res = await executeStep(st, env, st.timeout ?? opts.defaultTimeout, lastActionStart);
      run.used = res.used;
      if (!res.ok) throw new Error(res.error ?? t('The step failed'));
      run.status = 'passed';
    } catch (e: any) {
      run.status = 'failed';
      run.error = String(e?.message ?? e);
    }
    run.ms = env.now() - t0;

    if (run.status === 'failed') {
      result.status = 'failed';
      result.failedStepId ??= st.id;
      result.screenshot ??= await env.screenshot().catch(() => null);
      if (opts.stopOnFail) {
        runs.slice(i + 1).forEach((r) => { r.status = 'skipped'; });
        emit();
        break;
      }
    }
    emit();
    if (opts.stepDelay > 0 && i < steps.length - 1) await env.sleep(opts.stepDelay);
  }

  result.durationMs = env.now() - result.startedAt;
  emit();
  return { ...result, steps: runs.map((r) => ({ ...r })) };
}
