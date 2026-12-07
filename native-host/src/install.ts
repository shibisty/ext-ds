/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BROWSERS, HOST_NAME, browserPaths, buildManifest, isChromeId, isFirefox, manifestFileName, registryKey,
  wrapperContent, wrapperName, type BrowserId, type Platform,
} from './install-lib';

const HELP = `Installs the Dev Studio native host (mock server on a real port)

  npm run install:host -- --browser chrome --chrome-id <extension ID>
  npm run install:host -- --browser firefox
  npm run install:host -- --uninstall

  --browser   chrome | chromium | edge | brave | firefox (several, comma-separated; default: those found on this machine)
  --chrome-id extension ID for Chrome/Edge/Brave/Chromium (shown in the side panel: Mock → Server; several, comma-separated)
  --firefox-id extension ID for Firefox (default: dev-studio@local.dev)
  --uninstall remove the host and its registrations`;

function parse(argv: string[]) {
  const val = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const list = (s?: string) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);
  return {
    help: argv.includes('--help') || argv.includes('-h'),
    uninstall: argv.includes('--uninstall'),
    browsers: list(val('--browser')),
    chromeIds: list(val('--chrome-id')),
    firefoxId: val('--firefox-id') ?? 'dev-studio@local.dev',
  };
}

const fail = (msg: string): never => { console.error(`✗ ${msg}`); process.exit(1); };
const reg = (...a: string[]) => execFileSync('reg', a, { stdio: 'pipe' });

function main() {
  const args = parse(process.argv.slice(2));
  if (args.help) return console.log(HELP);

  const platform = process.platform as Platform;
  if (!['linux', 'darwin', 'win32'].includes(platform)) fail(`The platform ${platform} is not supported`);
  const home = os.homedir();
  const dir = path.join(home, '.dev-studio', 'host');

  const requested = args.browsers.map((b) => (BROWSERS.includes(b as BrowserId) ? (b as BrowserId) : fail(`Unknown browser "${b}". Allowed: ${BROWSERS.join(', ')}`)));
  const detected = platform === 'win32' ? [] : BROWSERS.filter((b) => fs.existsSync(browserPaths(b, platform, home)!.root));

  if (args.uninstall) {
    const targets = requested.length ? requested : platform === 'win32' ? BROWSERS : BROWSERS;
    for (const b of targets) {
      if (platform === 'win32') { try { reg('delete', registryKey(b), '/f'); console.log(`✓ registry: ${registryKey(b)}`); } catch { /* no such key */ } }
      else {
        const f = path.join(browserPaths(b, platform, home)!.manifestDir, `${HOST_NAME}.json`);
        if (fs.existsSync(f)) { fs.rmSync(f); console.log(`✓ removed ${f}`); }
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
    return console.log(`✓ removed ${dir}`);
  }

  const targets = requested.length ? requested : detected;
  if (!targets.length) fail(platform === 'win32' ? 'Specify the browser: --browser chrome|edge|firefox …' : 'No supported browser was found. Pass --browser explicitly.');

  const needsId = targets.some((b) => !isFirefox(b));
  if (needsId && !args.chromeIds.length) fail('Chrome/Edge/Brave/Chromium need --chrome-id <extension ID> (chrome://extensions → ID, or the ready command in the side panel: Mock → Server)');
  for (const id of args.chromeIds) if (!isChromeId(id)) fail(`"${id}" does not look like a Chrome extension ID (32 letters a–p)`);

  const built = path.join(__dirname, 'host.cjs');
  if (!fs.existsSync(built)) fail('host.cjs was not found: run npm run build:host first');

  fs.mkdirSync(dir, { recursive: true });
  const hostJs = path.join(dir, 'host.cjs');
  fs.copyFileSync(built, hostJs);
  const wrapper = path.join(dir, wrapperName(platform));
  fs.writeFileSync(wrapper, wrapperContent(platform, process.execPath, hostJs));
  if (platform !== 'win32') fs.chmodSync(wrapper, 0o755);
  console.log(`✓ host: ${wrapper}\n  (node: ${process.execPath})`);

  for (const b of targets) {
    const manifest = buildManifest(b, wrapper, args.chromeIds, args.firefoxId);
    if (platform === 'win32') {
      const file = path.join(dir, manifestFileName(b));
      fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
      reg('add', registryKey(b), '/ve', '/t', 'REG_SZ', '/d', file, '/f');
      console.log(`✓ ${b}: ${registryKey(b)} → ${file}`);
    } else {
      const mdir = browserPaths(b, platform, home)!.manifestDir;
      fs.mkdirSync(mdir, { recursive: true });
      const file = path.join(mdir, `${HOST_NAME}.json`);
      fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
      console.log(`✓ ${b}: ${file}`);
    }
  }
  console.log('\nDone. No browser restart is needed: open the side panel → Mock → Server → "Start".');
  if (platform === 'linux') console.log('If Chrome/Firefox are installed as snap or flatpak they cannot see ~/.config: use a regular browser installation.');
}

main();
