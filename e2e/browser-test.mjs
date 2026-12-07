/*
 * Browser check: the real content script modules (recorder, step executor, target lookup) + the run orchestrator
 * work on a live page in Chromium. Run: npm run test:browser (requires: npx playwright install chromium).
 * Environment variables: CHROME_PATH for your own Chrome/Chromium; CI=1 to run with --no-sandbox.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { INDEX, DASHBOARD, ABOUT } from './page.mjs';
import { newStep, mergeRecordedStep } from '../src/shared/testModel';
import { runScenario } from '../src/shared/testRunner';
import { exportPlaywright } from '../src/shared/playwrightExport';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : '   ← ' + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- server ----------
const hits = [];
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  hits.push(`${req.method} ${url}`);
  if (req.method === 'POST' && url === '/api/login') { req.resume(); req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }); return; }
  const page = { '/': INDEX, '/dashboard': DASHBOARD, '/about': ABOUT }[url];
  if (!page) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const LAUNCH = { executablePath: process.env.CHROME_PATH || undefined, args: process.env.CI ? ['--no-sandbox'] : [] };
const bundle = (await build({
  entryPoints: [path.join(HERE, 'harness.ts')], bundle: true, format: 'iife', write: false, logLevel: 'warning', tsconfigRaw: '{}',
  alias: { '#imports': path.join(HERE, 'stub-imports.ts'), '@': path.join(ROOT, 'src') },
  define: { 'import.meta.env.FIREFOX': 'false' },
})).outputFiles[0].text;

const browser = await chromium.launch(LAUNCH);
const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } });
await ctx.addInitScript({ content: bundle });
const page = await ctx.newPage();
const reported = [];
await page.exposeFunction('__report', (m) => reported.push(m));
const errors = []; page.on('pageerror', (e) => errors.push(e.message));

const fresh = async () => { await page.goto(`${BASE}/`); await page.waitForFunction(() => !!window.__ds); };
const T = (selector, extra = {}) => ({ selector, alternatives: [], tag: 'div', ...extra });
const run = (step, timeout = 1500) => page.evaluate(([s, t]) => window.__ds.runStep(s, t), [step, timeout]);
const evalPage = (fn, arg) => page.evaluate(fn, arg);

// ================= 1. Targets: stable selectors =================
console.log('\n== 1. buildTarget: stable selectors ==');
await fresh();
const tgt = (sel) => page.evaluate((s) => window.__ds.buildTarget(document.querySelector(s)), sel);
const email = await tgt('input[name=email]');
ok('email: the dynamic id ":r1:" is not used, name is taken', email.selector === 'input[name="email"]', email.selector);
ok('email: label, placeholder, role and uniqueness', email.label === 'Email' && email.placeholder === 'you@example.com' && email.role === 'textbox' && email.unique.label === true && email.unique.placeholder === true, JSON.stringify(email));
ok('email: fallback selectors exist and are unique', email.alternatives.length >= 1 && email.alternatives.every((s) => s !== email.selector), JSON.stringify(email.alternatives));
const submit = await tgt('button[type=submit]');
ok('button: data-testid has priority', submit.selector === '[data-testid="submit-btn"]' && submit.testId === 'submit-btn', submit.selector);
ok('button: role button, name "Войти", unique', submit.role === 'button' && submit.name === 'Войти' && submit.unique.role === true && submit.unique.testId === true, JSON.stringify(submit));
const radio = await tgt('input[name=plan][value=pro]');
ok('radio: name + value', radio.selector === 'input[name="plan"][value="pro"]', radio.selector);
const link = await tgt('a');
ok('link: a[href], text, role link', link.selector === 'a[href="/about"]' && link.text === 'О нас' && link.role === 'link', JSON.stringify(link));
const del2 = await page.evaluate(() => window.__ds.buildTarget(document.querySelectorAll('.del')[1]));
const delSel = await page.evaluate((s) => document.querySelectorAll(s).length, del2.selector);
ok('two identical "Удалить" buttons: the selector is still unambiguous', delSel === 1, del2.selector);
ok('...and the "smart" role locator is marked as ambiguous', del2.unique.role === false, JSON.stringify(del2.unique));

// ================= 2. Recorder: real (trusted) events =================
console.log('\n== 2. Recorder ==');
await fresh();
reported.length = 0;
await page.evaluate(() => window.__ds.setRecording(true));
await page.click('input[name=email]');
await page.keyboard.type('ann@example.com');
await page.click('input[name=password]');
await page.keyboard.type('secret123');
await page.click('input[name=remember]');
await page.focus('select[name=country]');
await page.keyboard.press('ArrowDown');
await page.click('input[name=plan][value=pro]');
await page.click('textarea[name=bio]');
await page.keyboard.type('Привет');
await sleep(750);
await page.mouse.wheel(0, 500);
await sleep(700);
await page.click('[data-testid=submit-btn]');
await sleep(900);
const recorded = reported.filter((m) => m.type === 'tests:step').map((m) => m.payload.step);
const steps = recorded.reduce((acc, s) => mergeRecordedStep(acc, s), []);
console.log('   recorded:', steps.map((s) => s.type + (s.target ? '(' + s.target.selector + ')' : '')).join(' → '));
ok('the sequence of steps', steps.map((s) => s.type).join() === 'fill,fill,check,select,check,fill,scroll,click', steps.map((s) => s.type).join());
ok('typing the email is collapsed into one value', steps[0].value === 'ann@example.com', steps[0].value);
ok('the password is NOT recorded, a variable is substituted', steps[1].value === '{{password}}' && !JSON.stringify(steps).includes('secret123'), steps[1].value);
ok('checkbox, list and radio', steps[2].checked === true && steps[3].value === 'us' && steps[4].checked === true && steps[4].target.selector.includes('pro'), JSON.stringify([steps[2].checked, steps[3].value, steps[4].target.selector]));
ok('textarea and scrolling', steps[5].value === 'Привет' && steps[6].y >= 400, `${steps[5].value} / ${steps[6].y}`);
ok('the button click is recorded by data-testid', steps[7].target.selector === '[data-testid="submit-btn"]', steps[7].target.selector);
ok('clicks on fields, checkboxes and labels are not recorded as separate steps', recorded.filter((s) => s.type === 'click').length === 1);
const SAVED = steps;

await fresh();
reported.length = 0;
await page.evaluate(() => window.__ds.setRecording(true));
await page.click('input[name=email]');
await page.keyboard.type('x@y.zz');
await page.keyboard.press('Enter');
await sleep(500);
const enterSteps = reported.filter((m) => m.type === 'tests:step').map((m) => m.payload.step);
console.log('   Enter in a field:', enterSteps.map((s) => s.type + (s.key ? ':' + s.key : '')).join(' → '));
ok('Enter in a field = fill + press Enter, without a duplicate click on the submit button', enterSteps.map((s) => s.type).join() === 'fill,press' && enterSteps[1].key === 'Enter', enterSteps.map((s) => s.type).join());

await fresh();
reported.length = 0;
await page.evaluate(() => window.__ds.setRecording(true));
await page.evaluate(() => window.__ds.setRecording(false));
await page.click('input[name=email]'); await page.keyboard.type('abc'); await sleep(800);
ok('no steps are sent after the recording is stopped', reported.filter((m) => m.type === 'tests:step').length === 0);

// ================= 3. Step executor on a real page =================
console.log('\n== 3. Executor ==');
await fresh();
let r = await run(newStep({ type: 'fill', target: email, value: 'bob@example.com' }));
ok('fill: the value is set and input/change fired', r.ok && (await evalPage(() => document.querySelector('[name=email]').value)) === 'bob@example.com' && (await evalPage(() => window.__log.input)) >= 1, JSON.stringify(r));
r = await run(newStep({ type: 'select', target: T('select[name=country]'), value: 'Germany' }));
ok('select: by the option text', r.ok && (await evalPage(() => document.querySelector('[name=country]').value)) === 'de', JSON.stringify(r));
r = await run(newStep({ type: 'check', target: T('input[name=remember]'), checked: true }));
ok('check: the checkbox is on', r.ok && (await evalPage(() => document.querySelector('[name=remember]').checked)), JSON.stringify(r));
r = await run(newStep({ type: 'check', target: radio, checked: true }));
ok('radio: selected', r.ok && (await evalPage(() => document.querySelector('[value=pro]').checked)), JSON.stringify(r));
r = await run(newStep({ type: 'click', target: T('#covered') }));
ok('click: the real page handler fired', r.ok && (await evalPage(() => document.getElementById('status').textContent)) === 'covered clicked', JSON.stringify(r));
r = await run(newStep({ type: 'hover', target: T('#hoverbox') }));
ok('hover: mouseover reached the page', r.ok && (await evalPage(() => window.__log.hover)) >= 1, JSON.stringify(r));
r = await run(newStep({ type: 'scroll', x: 0, y: 700 }));
ok('scroll', r.ok && Math.abs((await evalPage(() => window.scrollY)) - 700) < 2);
await evalPage(() => window.scrollTo(0, 0));

// waiting
await fresh();
await run(newStep({ type: 'click', target: T('#show-late') }));
let t0 = Date.now();
r = await run(newStep({ type: 'assertVisible', target: T('#late') }), 3000);
ok('assertVisible waits for the element to appear (~400 ms)', r.ok && Date.now() - t0 >= 300, `${JSON.stringify(r)} ${Date.now() - t0}ms`);
await fresh();
r = await run(newStep({ type: 'assertVisible', target: T('#nope') }), 300);
ok('assertVisible: a clear error on timeout', !r.ok && r.error.includes('element not found: #nope'), r.error);

await fresh();
await run(newStep({ type: 'click', target: T('#open-modal') }));
t0 = Date.now();
r = await run(newStep({ type: 'click', target: T('#covered') }), 3000);
const waited = Date.now() - t0;
ok('click waits for the overlay to disappear and only then clicks', r.ok && waited >= 400 && (await evalPage(() => document.getElementById('status').textContent)) === 'covered clicked', `${JSON.stringify(r)} ${waited}мс`);
await fresh();
await run(newStep({ type: 'click', target: T('#open-modal') }));
r = await run(newStep({ type: 'click', target: T('#covered') }), 200);
ok('click: when covered, the error names the covering element', !r.ok && /covered by the element <div#overlay>/.test(r.error), r.error);
r = await run(newStep({ type: 'click', target: T('#later') }), 200);
ok('click on a disabled button: an error', !r.ok && r.error.includes('disabled'), r.error);

// fallback selectors and search by text
await fresh();
r = await run(newStep({ type: 'click', target: T('#сломан', { alternatives: ['#nope', '#covered'] }) }));
ok('a fallback selector is picked up (used tells which one worked)', r.ok && r.used === '#covered', JSON.stringify(r));
r = await run(newStep({ type: 'click', target: T('#сломан', { tag: 'button', text: 'Под модалкой' }) }));
ok('search by visible text when the selectors found nothing', r.ok && r.used.startsWith('text'), JSON.stringify(r));

// assertions
await fresh();
await evalPage(() => { document.getElementById('status').textContent = 'Заказ  №123\n оформлен'; });
const A = async (step, timeout = 300) => run(newStep(step), timeout);
ok('assertText equals (whitespace is normalized)', (await A({ type: 'assertText', target: T('#status'), op: 'equals', expected: 'Заказ №123 оформлен' })).ok);
ok('assertText contains / regex', (await A({ type: 'assertText', target: T('#status'), op: 'contains', expected: '№123' })).ok && (await A({ type: 'assertText', target: T('#status'), op: 'regex', expected: '^Заказ №\\d+' })).ok);
r = await A({ type: 'assertText', target: T('#status'), op: 'equals', expected: 'Другое' });
ok('assertText: the error shows what was actually received', !r.ok && r.error.includes('got "Заказ №123 оформлен"'), r.error);
ok('assertValue', (await A({ type: 'assertValue', target: T('input[name=email]'), op: 'equals', expected: '' })).ok);
ok('assertCount', (await A({ type: 'assertCount', selector: '.del', op: 'equals', expected: 2 })).ok && !(await A({ type: 'assertCount', selector: '.del', op: 'atLeast', expected: 3 })).ok);
ok('assertUrl / assertTitle', (await A({ type: 'assertUrl', op: 'contains', expected: '127.0.0.1' })).ok && (await A({ type: 'assertTitle', op: 'equals', expected: 'Тестовая страница' })).ok);
ok('assertHidden for an absent element', (await A({ type: 'assertHidden', target: T('#не-было') })).ok);
r = await A({ type: 'assertCount', selector: '[[[', op: 'equals', expected: 1 });
ok('assertCount: an invalid selector is an error, not a hang', !r.ok && r.error.includes('invalid selector'), r.error);

// Enter → form submission
await fresh();
await evalPage(() => { window.fetch = async () => ({ ok: false }); }); // so that the form does not navigate to another page
await run(newStep({ type: 'fill', target: email, value: 'e@e.ee' }));
r = await run(newStep({ type: 'press', key: 'Enter', target: email }));
ok('press Enter in a form field submits the form', r.ok && (await evalPage(() => window.__log.submit)) === 1, JSON.stringify(r));

// ================= 4. Full circle: recording → playback through the orchestrator =================
console.log('\n== 4. Recording → playback (runScenario on a live page, with navigation) ==');
const reqs = [];
page.on('request', (rq) => { if (['fetch', 'xhr', 'document'].includes(rq.resourceType())) reqs.push({ id: String(reqs.length), tabId: 1, method: rq.method(), url: rq.url(), type: rq.resourceType(), startTime: Date.now() }); });
page.on('response', (rs) => { const e = reqs.find((q) => q.url === rs.url() && q.status === undefined); if (e) e.status = rs.status(); });
let navFlag = false;
page.on('framenavigated', (f) => { if (f === page.mainFrame()) navFlag = true; });
const env = {
  now: () => Date.now(), sleep, aborted: () => false,
  goto: async (url) => { await page.goto(url); await page.waitForFunction(() => !!window.__ds); navFlag = false; },
  nav: async () => {},
  exec: (step, timeout) => page.evaluate(([s, t]) => window.__ds.runStep(s, t), [step, timeout]),
  waitPageReady: async () => { await page.waitForLoadState('load'); await page.waitForFunction(() => !!window.__ds); },
  navigationStarted: () => { const f = navFlag; navFlag = false; return f; },
  requests: async () => reqs,
  screenshot: async () => 'data:image/png;base64,SHOT',
};
const base = { vars: { password: 'Passw0rd!123' }, rng: Math.random, stepDelay: 0, defaultTimeout: 4000, stopOnFail: true };
const scenario = {
  id: 's1', name: 'Вход', startUrl: `${BASE}/`, createdAt: 0,
  steps: [
    newStep({ type: 'goto', url: `${BASE}/` }),
    ...SAVED,
    newStep({ type: 'assertUrl', op: 'contains', expected: '/dashboard' }),
    newStep({ type: 'assertText', target: T('h1'), op: 'contains', expected: 'Добро пожаловать' }),
    newStep({ type: 'assertTitle', op: 'equals', expected: 'Панель' }),
    newStep({ type: 'assertRequest', method: 'POST', url: '/api/login', status: 200 }),
  ],
};
const res = await runScenario(scenario, env, base);
for (const s of res.steps.filter((x) => x.status !== 'passed')) console.log('   ', s.status, s.error);
ok('the whole recorded scenario passes on a real page', res.status === 'passed' && res.steps.every((s) => s.status === 'passed'), JSON.stringify(res.steps.map((s) => s.status)));
ok('the final page is /dashboard (the form was really submitted and the navigation happened)', page.url().endsWith('/dashboard'), page.url());
ok('the password is substituted from variables on playback', hits.includes('POST /api/login'));

// failure: an expectation did not match → screenshot, the rest is skipped
await fresh(); reqs.length = 0;
const bad = { ...scenario, steps: [newStep({ type: 'goto', url: `${BASE}/` }), newStep({ type: 'assertText', target: T('h1'), op: 'equals', expected: 'Совсем другое' }, { timeout: 300 }), newStep({ type: 'click', target: T('#covered') })] };
const res2 = await runScenario(bad, env, base);
ok('failure: status failed, an error, the rest skipped, a screenshot is present', res2.status === 'failed' && res2.steps.map((s) => s.status).join() === 'passed,failed,skipped' && res2.screenshot === 'data:image/png;base64,SHOT' && res2.steps[1].error.includes('got "Вход"'), JSON.stringify(res2.steps));

// the request was NOT sent → the assertion must fail
await fresh(); reqs.length = 0;
const noReq = { ...scenario, steps: [newStep({ type: 'goto', url: `${BASE}/` }), newStep({ type: 'click', target: T('#covered') }), newStep({ type: 'assertRequest', method: 'POST', url: '/api/login' }, { timeout: 400 })] };
const res3 = await runScenario(noReq, env, base);
ok('assertRequest: if no request followed the action, the step fails', res3.status === 'failed' && /was not found within 400 ms/.test(res3.steps[2].error), JSON.stringify(res3.steps[2]));

ok('no script errors in the page console', errors.length === 0, errors.join('; '));

// ================= 5. Playwright export: run the generated test =================
console.log('\n== 5. Playwright export ==');
const code = exportPlaywright(scenario, { locators: 'smart', vars: { password: 'Passw0rd!123' }, rng: Math.random });
const TMP = path.join(HERE, '.tmp');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.writeFileSync(path.join(TMP, 'exported.spec.ts'), code);
fs.writeFileSync(path.join(TMP, 'playwright.config.cjs'), `module.exports = { testDir: '.', reporter: 'line', timeout: 30000, use: { launchOptions: ${JSON.stringify(LAUNCH)} } };\n`);
console.log(code.split('\n').slice(0, 40).map((l) => '   | ' + l).join('\n'));
const out = await new Promise((resolve) => {
  const cli = path.join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
  const c = spawn(process.execPath, [cli, 'test', '--config', path.join(TMP, 'playwright.config.cjs')], { cwd: TMP, env: process.env });
  let buf = ''; c.stdout.on('data', (d) => (buf += d)); c.stderr.on('data', (d) => (buf += d));
  c.on('exit', (code) => resolve({ code, buf }));
});
console.log(out.buf.split('\n').slice(-14).map((l) => '   ' + l).join('\n'));
ok('the generated Playwright test passes on the same page', out.code === 0, `exit code ${out.code}`);
fs.rmSync(TMP, { recursive: true, force: true });

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nall browser checks passed');
process.exit(failed ? 1 : 0);
