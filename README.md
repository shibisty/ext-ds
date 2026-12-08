# Dev Studio

A developer toolbox in the browser side panel: storage, headers, redirects, live CSS, colors, form filling, API mocks and recorded tests.
One extension for **Chrome and Firefox** (Manifest V3), built with WXT + React + TypeScript.

The interface is available in **English, Russian and Ukrainian** and has built-in **accessibility settings**
that are offered on the first start, together with a short **tour** of the panel.

## Screenshots

| Storage | Headers | Redirects |
|---|---|---|
| ![Cookies of the page](docs/screenshots/storage.png) | ![Requests of the tab with headers](docs/screenshots/headers.png) | ![Redirect rules and the URL tester](docs/screenshots/redirects.png) |
| **Styles** | **Colors** | **Forms** |
| ![CSS of the picked element](docs/screenshots/styles.png) | ![Color formats, history and contrast](docs/screenshots/colors.png) | ![Form mappings of the site](docs/screenshots/forms.png) |
| **Mock** | **Tests** | **Popup** |
| ![Mock rules](docs/screenshots/mock.png) | ![A recorded scenario](docs/screenshots/tests.png) | ![Quick actions](docs/screenshots/popup.png) |
| **Tour** | **High contrast, dark, 130 %** | **Ukrainian** |
| ![A step of the tour](docs/screenshots/tour.png) | ![Accessibility options applied](docs/screenshots/accessibility.png) | ![The Tests section in Ukrainian](docs/screenshots/language.png) |

The welcome page shown once after the installation (it is also the settings page):

![Welcome page: language, theme, accessibility, tour](docs/screenshots/welcome.png)

## Tools

| Tool | What it does |
|---|---|
| **Storage** | Cookies, `localStorage`, `sessionStorage`, IndexedDB: view, edit, filter, import and export |
| **Headers** | Request log of the tab with request/response headers; rules that set, append or remove headers (per tab or global) |
| **Redirects** | URL → URL replacement: exact, substring (`urlFilter`) or regex with groups; URL tester, loop warnings, hit counter |
| **Styles** | Pick an element and edit its CSS as a table; all page rules; overrides saved per domain and applied on every load |
| **Colors** | Eyedropper (native or over a tab screenshot with a magnifier), HEX/RGB/HSL, history, WCAG contrast |
| **Forms** | Profiles with variables, `selector → value` mappings, heuristics for unmapped fields, data generators, context menu |
| **Mock** | In-page `fetch`/XHR mocks with conditions, templates and delays; request recording; a real server on a local port |
| **Tests** | Records clicks/typing/navigation, replays them with auto-waiting and assertions, exports to Playwright |

Shortcuts: `Alt+Shift+C` eyedropper, `Alt+Shift+F` fill forms (both can be changed in the browser's extension settings).

## Getting started

```bash
npm install            # also runs `wxt prepare`
npm run dev            # Chrome with hot reload
npm run dev:firefox    # Firefox
npm run build          # .output/chrome-mv3
npm run build:firefox  # .output/firefox-mv3
npm run zip            # store package
```

Load `.output/chrome-mv3` in `chrome://extensions` (Developer mode → "Load unpacked"),
or `.output/firefox-mv3/manifest.json` in `about:debugging` → "This Firefox".

### Checks

```bash
npm run check          # typecheck + lint + unit tests
npm run test:browser   # content-script logic in a real Chromium (recorder, step executor, Playwright export)
npm run screenshots    # rebuilds docs/screenshots from the built extension; also a smoke test of welcome/tour/mocks
```

The two browser commands need a Chromium for Playwright: run `npx playwright install chromium` once, or point
`CHROME_PATH` to a Chrome/Chromium binary. In containers add `CI=1` (starts the browser with `--no-sandbox`).

## First start, accessibility and the tour

* Right after the installation the **welcome page** opens (`options.html?welcome`). Language and accessibility come first;
  high contrast and reduced motion are preselected when the operating system asks for them.
* **Accessibility options** (`settings.a11y`, applied to the side panel, the popup and the settings page):
  text size 100–150 % (the whole UI is scaled), high contrast on top of the light or dark theme, strong focus outline,
  larger text spacing (WCAG 1.4.12), reduced motion.
* The section switcher follows the WAI-ARIA tabs pattern (`←` `→` `Home` `End`), icon-only buttons have accessible names,
  status badges are announced.
* The **tour** (11 steps) starts on the first opening of the side panel and can be repeated with the **?** button.
  Keys: `→` next, `←` back, `Esc` leave; the focus stays inside the card.
* **⚙** in the side panel and in the popup opens the settings.

## Languages

* UI strings use a tiny gettext-style layer: `t('English text', { param })` from `src/shared/i18n`.
  English is the key, so the code reads as plain English; `ru.ts` and `uk.ts` map English text to translations.
* `tests/i18n.test.ts` scans the sources and fails when a string has no Russian or Ukrainian translation or loses a placeholder.
* The language is `auto` (follows the browser) or fixed in the settings; changing it reloads the open extension pages
  and rebuilds the context menu.
* The extension name, description and shortcut labels shown by the browser come from `public/_locales/<lang>/messages.json`.
  They are translated into all 54 locales of the Chrome Web Store; the interface itself has three languages and falls back to English.
* To add a language: add `src/shared/i18n/<lang>.ts`, register it in `core.ts` (`Lang`, `LANGS`, `DICTS`, `resolveLang`),
  in the `lang` type in `shared/types.ts`, in the test, and add a `_locales` folder.

## Architecture

```
src/
  entrypoints/
    background.ts          tab events, request handlers, welcome page on install (keeps no state in memory)
    content/               isolated-world content script: storage, styles, picker, forms, recorder, step executor
    mock-main.content.ts   MAIN-world content script: patches fetch/XHR (see src/mock/mainWorld.ts)
    sidepanel/             the main UI (Chrome side_panel, Firefox sidebar_action), one folder per tool
    popup/                 quick switches and actions
    options/               settings and the welcome page
  bg/                      background services: request log, DNR rule stores, forms menu, colors, recording, mock host client
  shared/                  pure logic with unit tests + the typed message bus, storage items and i18n
  ui/                      shared UI: boot (language + appearance), tour, hooks, styles
native-host/               Node host for the real mock server (see native-host/README.md)
tests/                     unit tests (Vitest)
e2e/                       browser test of the content-script logic
tools/screenshots.mjs      README screenshots
```

Key decisions:

* **Typed message bus** (`shared/messaging.ts`): every request and event is described once in `BackgroundRequests`,
  `ContentRequests` and `Events`; `sendRequest`, `sendToTab`, `broadcast`, `onEvent`, `listenRequests` are typed from them.
* **Service-worker safe background**: listeners are registered synchronously; the request log and a recording in progress
  are mirrored to `storage.session`, so they survive the worker being unloaded.
* **Pure logic lives in `shared/`** and is tested without a browser: cookie rules, DNR rule building, redirect emulation,
  cascade and specificity, colors, templates and generators, mock matching, test model, runner, Playwright export.
* **declarativeNetRequest session rules** for headers (ids 1–9999) and redirects (from 10000), synchronized by `bg/ruleStore.ts`.
* **CSP-proof page UI**: overlays, toasts and style overrides are built with DOM + CSSOM, never with `style="…"` attributes.
* **Mocks in two modes**: A, a MAIN-world interceptor fed through `postMessage`; B, a real HTTP server in the native host.
* **UI pages boot through `ui/boot.tsx`**: settings and language are loaded first, then the app module is imported.
* The side panel can be opened as a regular tab pinned to one tab with `sidepanel.html?tab=<id>` (used by the screenshots).

### Storage keys (`storage.local`)

`settings`, `onboarding`, `headers`, `redirects`, `styleOverrides`, `forms`, `mocks`, `mockServer`, `tests`, `colorHistory`.

## Mock server on a real port

```bash
npm run install:host -- --browser chrome --chrome-id <extension ID>   # the ID is shown in Mock → Server
npm run uninstall:host
npm run host:standalone -- --rules rules.json                         # without a browser
```

Details: [native-host/README.md](native-host/README.md).

## Limitations

* Content scripts run in the top frame of `http(s)` pages only; browser pages and web stores are not accessible.
* Mocks intercept `fetch` and XHR; requests made by page elements (`<script>`, `<img>`, CSS) are handled by Redirects.
  iframes, WebSocket and EventSource are not intercepted.
* Test playback simulates input programmatically: keys without a default action (except Enter, Tab, Space) and drag-and-drop are not supported.
* The Russian and Ukrainian translations were not reviewed by a professional translator.
