/**
 * Makes the README screenshots from the real built extension (English UI, demo data).
 *
 *   npm run build && npm run screenshots
 *
 * Needs a Chromium for Playwright (`npx playwright install chromium`) or CHROME_PATH=/path/to/chrome.
 * CI=1 adds --no-sandbox. Output: docs/screenshots/*.png (or the folder given as the first argument).
 * The side panel is opened as a regular tab pinned to the demo page with `sidepanel.html?tab=<id>`.
 * The script doubles as a smoke test: it fails if the welcome page or the tour do not show up.
 */
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXT = join(ROOT, '.output', 'chrome-mv3');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'docs', 'screenshots'));
if (!existsSync(join(EXT, 'manifest.json'))) { console.error('Build the extension first: npm run build'); process.exit(1); }
mkdirSync(OUT, { recursive: true });

/* ---------- demo site ---------- */
const USERS = [{ id: 1, name: 'Ann Lee', email: 'ann.lee@example.com' }, { id: 2, name: 'Bob Stone', email: 'bob.stone@example.com' }];
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Store: sign in</title>
<style>
  body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#1f2937;background:#f8fafc}
  header{background:#4f46e5;color:#fff;padding:14px 24px;font-weight:600}
  main{max-width:520px;margin:28px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:24px}
  .row{margin:10px 0} label{display:block} input:not([type=checkbox]):not([type=radio]),select{width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}
  button.primary{background:#4f46e5;color:#fff;border:0;border-radius:8px;padding:10px 16px;font:inherit;cursor:pointer}
  @media (max-width: 600px){main{margin:12px}}
</style></head><body>
<header>Acme Store</header>
<main>
  <h1>Sign in</h1>
  <form id="f">
    <div class="row"><label>Email <input name="email" type="email" placeholder="you@example.com" autocomplete="email"></label></div>
    <div class="row"><label>Password <input name="password" type="password"></label></div>
    <div class="row"><label>Country <select name="country"><option value="">Choose…</option><option value="ua">Ukraine</option><option value="de">Germany</option><option value="us">United States</option></select></label></div>
    <div class="row"><label><input type="checkbox" name="remember"> Remember me</label></div>
    <div class="row"><button class="primary" type="submit" data-testid="submit-btn">Sign in</button> <button type="button" id="load">Load users</button></div>
  </form>
  <ul id="users"></ul>
</main>
<script>
  document.cookie = 'session=8f2c1d9a; path=/'; document.cookie = 'theme=light; path=/; max-age=86400'; document.cookie = 'cart_items=3; path=/';
  localStorage.setItem('user', JSON.stringify({ id: 42, name: 'Ann Lee', roles: ['admin'] })); localStorage.setItem('onboarding', 'done');
  const open = indexedDB.open('acme', 1);
  open.onupgradeneeded = () => { const s = open.result.createObjectStore('orders', { keyPath: 'id' }); s.put({ id: 1, total: 99.5, at: new Date() }); };
  const load = () => fetch('/api/users').then((r) => r.json()).then((list) => { document.getElementById('users').innerHTML = list.map((u) => '<li>' + u.name + '</li>').join(''); }).catch(() => {});
  document.getElementById('load').onclick = load;
  document.getElementById('f').onsubmit = (e) => { e.preventDefault(); fetch('/api/login', { method: 'POST', body: '{}' }); };
  load();
</script></body></html>`;

const server = createServer((req, res) => {
  if (req.url.startsWith('/api/users')) { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify(USERS)); }
  if (req.url.startsWith('/api/login')) { res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'token=abc; HttpOnly; Path=/' }); return res.end('{"ok":true}'); }
  if (req.url === '/favicon.ico') { res.writeHead(204); return res.end(); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE);
});
await new Promise((r) => server.listen(0, 'localhost', r));
const SITE = `http://localhost:${server.address().port}`;

/* ---------- demo data written straight into the extension storage ---------- */
const now = Date.now();
const target = (selector, extra = {}) => ({ selector, alternatives: [], tag: 'input', ...extra });
const step = (id, body) => ({ id, enabled: true, ...body });
const SEED = {
  headers: { enabled: true, rules: [
    { id: 'h1', enabled: true, name: 'Staging token', scope: 'global', urlFilter: '||api.example.com', isRegex: false, resourceTypes: [], kind: 'request', op: 'set', header: 'Authorization', value: 'Bearer demo-token' },
    { id: 'h2', enabled: true, name: 'Never cache', scope: 'global', urlFilter: '', isRegex: false, resourceTypes: [], kind: 'response', op: 'set', header: 'Cache-Control', value: 'no-store' },
    { id: 'h3', enabled: false, name: 'Drop CSP', scope: 'global', urlFilter: '', isRegex: false, resourceTypes: [], kind: 'response', op: 'remove', header: 'Content-Security-Policy', value: '' },
  ] },
  redirects: { enabled: true, rules: [
    { id: 'r1', enabled: true, name: 'Local bundle', scope: 'global', mode: 'contains', pattern: 'cdn.example.com/app.js', target: 'http://localhost:5173/app.js', resourceTypes: [] },
    { id: 'r2', enabled: true, name: 'API v1 to local mock', scope: 'global', mode: 'regex', pattern: '^https://api\\.example\\.com/v1/(.*)', target: 'http://localhost:8081/\\1', resourceTypes: [] },
    { id: 'r3', enabled: false, name: 'Old logo', scope: 'global', mode: 'exact', pattern: 'https://example.com/logo.png', target: 'https://example.com/logo-2026.png', resourceTypes: [] },
  ] },
  mocks: { enabled: true, recording: true, rules: [
    { id: 'm1', enabled: true, name: 'Users list', sites: [], method: 'GET', url: '/api/users', isRegex: false, conditions: [], action: 'respond', status: 200, headers: [], body: '[\n  { "id": 1, "name": "{{random.fullName}}" },\n  { "id": 2, "name": "{{random.fullName}}" }\n]', delayMs: 150, jitterMs: 0 },
    { id: 'm2', enabled: true, name: 'Create user', sites: [], method: 'POST', url: '/api/users', isRegex: false, conditions: [{ kind: 'body', key: 'email', op: 'exists', value: '' }], action: 'respond', status: 201, headers: [], body: '{ "id": "{{random.uuid}}", "email": "{{req.body.email}}" }', delayMs: 0, jitterMs: 0 },
    { id: 'm3', enabled: true, name: 'Payment is down', sites: [], method: 'ANY', url: '/api/pay/**', isRegex: false, conditions: [], action: 'error', status: 200, headers: [], body: '', delayMs: 800, jitterMs: 200 },
  ] },
  forms: { activeProfileId: 'p1', smartFill: true,
    profiles: [{ id: 'p1', name: 'Test user', variables: [
      { name: 'firstName', value: 'Ann' }, { name: 'lastName', value: 'Lee' },
      { name: 'email', value: '{{firstName|lower}}.{{lastName|lower}}@example.com' }, { name: 'password', value: 'Passw0rd!123' },
    ] }],
    mappings: { localhost: [
      { id: 'f1', enabled: true, selector: 'input[name="email"]', value: '{{email}}', label: 'Email' },
      { id: 'f2', enabled: true, selector: 'input[name="password"]', value: '{{password}}', label: 'Password' },
      { id: 'f3', enabled: true, selector: 'select[name="country"]', value: '@random', label: 'Country' },
    ] } },
  tests: [{ id: 't1', name: 'Sign in', startUrl: `${SITE}/`, createdAt: now - 86_400_000, lastRun: { status: 'passed', at: now - 60_000, durationMs: 2300 }, steps: [
    step('s1', { type: 'goto', url: `${SITE}/` }),
    step('s2', { type: 'fill', target: target('input[name="email"]', { label: 'Email' }), value: '{{email}}' }),
    step('s3', { type: 'fill', target: target('input[name="password"]', { label: 'Password' }), value: '{{password}}' }),
    step('s4', { type: 'check', target: target('input[name="remember"]', { label: 'Remember me' }), checked: true }),
    step('s5', { type: 'click', target: target('[data-testid="submit-btn"]', { tag: 'button', text: 'Sign in' }) }),
    step('s6', { type: 'assertRequest', method: 'POST', url: '/api/login', status: 200 }),
    step('s7', { type: 'assertText', target: target('h1', { tag: 'h1', text: 'Sign in' }), op: 'contains', expected: 'Sign in' }),
  ] }],
  colorHistory: ['#4f46e5', '#16a34a', '#f59e0b', '#dc2626', '#0ea5e9', '#1f2937', '#f8fafc'].map((hex, i) => ({ hex, ts: now - i * 1000 })),
};

/* ---------- browser ---------- */
const profile = mkdtempSync(join(tmpdir(), 'ds-shots-'));
const context = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chromium',
  headless: false, // extensions need the "new" headless mode, which is requested by the flag below
  args: ['--headless=new', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, ...(process.env.CI ? ['--no-sandbox'] : [])],
  locale: 'en-US', colorScheme: 'light', deviceScaleFactor: 2, viewport: { width: 980, height: 900 },
});
const fail = async (msg) => { console.error(`FAILED: ${msg}`); await context.close(); server.close(); process.exit(1); };
const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
const base = `chrome-extension://${new URL(sw.url()).host}`;
const shot = async (page, name, opts = {}) => { await page.waitForTimeout(250); await page.screenshot({ path: join(OUT, `${name}.png`), ...opts }); console.log(`✓ ${name}.png`); };
const setStorage = (data) => sw.evaluate((d) => chrome.storage.local.set(d), data);
const settings = (patch) => setStorage({ settings: { lang: 'en', theme: 'light', preserveLog: true, colorFormat: 'hex', autoCopyColor: false, a11y: { textSize: 1, contrast: false, reduceMotion: false, focusRing: false, spacing: false }, ...patch } });

try {
  // 1. The welcome page opens by itself right after the installation.
  let welcome = context.pages().find((p) => p.url().includes('options.html?welcome'));
  welcome ??= await context.waitForEvent('page', { predicate: (p) => p.url().includes('options.html?welcome'), timeout: 15_000 }).catch(() => null);
  if (!welcome) await fail('the welcome page did not open after the installation');
  await settings({});
  await welcome.waitForSelector('text=Welcome to Dev Studio');
  await shot(welcome, 'welcome', { fullPage: true });

  await setStorage(SEED);
  const site = await context.newPage();
  await site.goto(SITE);
  await site.waitForSelector('#users li');
  const [{ id: tabId }] = await sw.evaluate((url) => chrome.tabs.query({ url }), `${SITE}/*`);

  // 2. The side panel (as a tab pinned to the demo page): the tour starts on the first opening.
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 460, height: 860 });
  await panel.goto(`${base}/sidepanel.html?tab=${tabId}`);
  await panel.waitForSelector('.tour-card', { timeout: 10_000 }).catch(() => fail('the tour did not start on the first opening of the side panel'));
  for (let i = 0; i < 5; i++) await panel.keyboard.press('ArrowRight');
  await panel.waitForSelector('.tour-card[data-tour-step="6"]');
  await shot(panel, 'tour');
  await panel.keyboard.press('Escape');
  if (await panel.locator('.tour-card').count()) await fail('Esc did not close the tour');
  const open = (name) => panel.getByRole('tab', { name, exact: true }).click();

  await open('Storage');
  await panel.waitForSelector('table.grid tbody tr');
  await shot(panel, 'storage');

  await site.reload();
  await site.waitForSelector('#users li');
  await open('Headers');
  await panel.waitForSelector('table.grid tbody tr');
  await panel.locator('table.grid tbody tr').first().click();
  await shot(panel, 'headers');

  await open('Redirects');
  await panel.waitForSelector('.rule');
  await shot(panel, 'redirects');

  await open('Styles');
  await panel.getByPlaceholder('Or a CSS selector', { exact: false }).fill('button.primary');
  await panel.keyboard.press('Enter');
  await panel.waitForSelector('.sblock');
  await shot(panel, 'styles');

  await open('Colors');
  await panel.waitForSelector('.sw');
  await shot(panel, 'colors');

  await open('Forms');
  await panel.waitForSelector('.maprow');
  await shot(panel, 'forms');

  await site.click('#load');
  await open('Mock');
  await panel.waitForSelector('.rule');
  // The click above was answered by the "Users list" mock: the log tab must show it.
  await panel.getByRole('button', { name: /^Log \([1-9]/ }).waitFor({ timeout: 5000 }).catch(() => fail('the mocked request did not reach the log'));
  await shot(panel, 'mock');

  await open('Tests');
  await panel.waitForSelector('.step');
  await shot(panel, 'tests');

  // 3. Popup (also pinned to the demo tab).
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 300, height: 480 });
  await popup.goto(`${base}/popup.html?tab=${tabId}`);
  await popup.waitForSelector('button.primary');
  await popup.waitForTimeout(400);
  await shot(popup, 'popup', { clip: await popup.locator('#root').boundingBox() });
  await popup.close();

  // 4. Accessibility: dark theme + high contrast + 130% text + strong focus outline.
  await settings({ theme: 'dark', a11y: { textSize: 1.3, contrast: true, reduceMotion: true, focusRing: true, spacing: false } });
  await open('Storage');
  await panel.waitForSelector('table.grid tbody tr');
  await panel.getByRole('tab', { name: 'Storage', exact: true }).focus();
  await shot(panel, 'accessibility');

  // 5. Another language: the page reloads itself when the language changes.
  await Promise.all([panel.waitForEvent('load'), settings({ lang: 'uk' })]);
  await open('Tests');
  await panel.waitForSelector('.step');
  await shot(panel, 'language');
} finally {
  await context.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(`Screenshots are in ${OUT}`);
