# Dev Studio native host (mode B: a mock server on a real port)

A browser extension cannot listen on a port, so the real server is a small Node process.
The browser itself starts it through **Native Messaging**; the extension sends it the rules and receives the request log.
The same file also works **without a browser** (terminal, CI).

**Node.js 20+** is required (the wrapper remembers the absolute path to `node` found at install time).

## Installation

```bash
npm install
npm run install:host -- --browser chrome --chrome-id <extension ID>   # Chrome
npm run install:host -- --browser firefox                             # Firefox
```

* The Chrome extension ID is shown in the side panel: **Mock → Server** (with the ready command). For Edge/Brave/Chromium use `--browser edge|brave|chromium`.
* Without `--browser` the host is installed for the browsers found on the machine (except on Windows, where the browser must be given).
* No browser restart is needed. To remove: `npm run uninstall:host`.
* What the installer does: copies `host.cjs` to `~/.dev-studio/host/`, creates a wrapper (`dev-studio-host` / `.bat`) and
  writes the manifest into the browser's directory (on Windows: the registry key `HKCU\Software\…\NativeMessagingHosts\dev.studio.mock`).
* The extension's `nativeMessaging` permission is requested on the first press of "Start".

## How it works

```
extension (background) ── connectNative ──▶ dev-studio-host (stdio, 4 bytes of LE length + JSON)
                                                └─ HTTP server :8081  ◀── pages, curl, mobile devices
```

Messages extension → host: `start {config, rules}`, `rules {rules}`, `config {cors, proxyTarget}`, `stop`, `ping`.
Host → extension: `hello`, `status {running, port, host, error, code}`, `call {call}`, `log`, `pong`.
Rules are applied **inside the host** (the same code, `shared/mockMatch.ts`), so a response is fast and does not depend on the extension.
While the Native Messaging port is open the browser does not unload the extension's background. When the port (or the browser) is closed, the host exits.

## Standalone mode

```bash
npm run host:standalone -- --rules mock-rules.json --port 8081 --cors --watch
# or: node native-host/dist/host.cjs --standalone --help
```

`mock-rules.json` is the file from **Mock → Rules → Export**. Flags: `--proxy https://api.real.com` (requests without a rule go to the backend),
`--host 0.0.0.0` (listen on the whole network), `--watch` (re-read the rules file).

## Server features

* The same rules, conditions, response templates (`{{req.params.id}}`, `{{random.uuid}}`, `{{hit}}`), delays and simulated connection resets.
* Automatic CORS: `Origin` echo, `Allow-Credentials`, preflight responses, `Access-Control-Allow-Private-Network` (public page → localhost).
  Headers set in a rule are not overwritten.
* Proxy to the real backend for requests without a rule and for the "pass through" action.
* `GET /__devstudio` checks that the server is alive.
* Rules with a host (`localhost:8081/api/…`) are matched against the request's `Host` header; `127.0.0.1:8081` and `localhost:8081` are different hosts.
  Rules without a host suit the server better: `/api/users/:id`.

## Security

* By default the server listens on `127.0.0.1` only. `0.0.0.0` opens it to the whole network without a password.
* Only the extension listed in `allowed_origins` (Chrome) / `allowed_extensions` (Firefox) of the manifest can start the host.
* While the server is running, **any open page** can call its port. With CORS and the proxy enabled, a foreign page
  can read responses of a backend only you can reach. Stop the server when it is not needed.

## Troubleshooting

| Message | Cause |
|---|---|
| "The native host is not installed" | `install:host` was not run for this browser, or the browser is installed as snap/flatpak (it cannot see `~/.config`) |
| "The extension ID differs from the installed one" | the extension was loaded from another folder and got a new ID: install again with the new `--chrome-id` |
| "The host process exited" | no Node.js 20+ at the path stored in the wrapper; run `~/.dev-studio/host/dev-studio-host` by hand to see the error |
| "Port … is in use" | another process listens on this port: change the port in the settings |
