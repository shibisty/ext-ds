import type { MockRule, MockServerConfig, MocksState } from './types';

export const defaultMocksState = (): MocksState => ({ enabled: true, recording: false, rules: [] });

export function newMockRule(partial: Partial<MockRule> = {}): MockRule {
  return {
    id: crypto.randomUUID(), enabled: true, name: '', sites: [], method: 'ANY', url: '', isRegex: false, conditions: [],
    action: 'respond', status: 200, headers: [], body: '{\n  "ok": true\n}', delayMs: 0, jitterMs: 0, ...partial,
  };
}

/** Ready-made response templates. Labels are English i18n keys: the UI shows t(label). */
export const MOCK_PRESETS: Array<{ label: string; status: number; body: string; headers?: Array<{ name: string; value: string }> }> = [
  { label: '200 OK · JSON', status: 200, body: '{\n  "ok": true\n}' },
  { label: '200 · list (3 records)', status: 200, body: '[\n  { "id": "{{random.uuid}}", "name": "{{random.fullName}}", "email": "{{random.email}}" },\n  { "id": "{{random.uuid}}", "name": "{{random.fullName}}", "email": "{{random.email}}" },\n  { "id": "{{random.uuid}}", "name": "{{random.fullName}}", "email": "{{random.email}}" }\n]' },
  { label: '200 · request echo', status: 200, body: '{\n  "method": "{{req.method}}",\n  "path": "{{req.path}}",\n  "id": "{{req.params.id}}",\n  "q": "{{req.query.q|json}}",\n  "received": {{req.body}}\n}' },
  { label: '201 Created', status: 201, body: '{\n  "id": "{{random.uuid}}",\n  "createdAt": "{{now}}"\n}' },
  { label: '204 No Content', status: 204, body: '' },
  { label: '400 Bad Request', status: 400, body: '{\n  "error": "bad_request",\n  "message": "Invalid request"\n}' },
  { label: '401 Unauthorized', status: 401, body: '{\n  "error": "unauthorized"\n}' },
  { label: '403 Forbidden', status: 403, body: '{\n  "error": "forbidden"\n}' },
  { label: '404 Not Found', status: 404, body: '{\n  "error": "not_found"\n}' },
  { label: '422 Validation', status: 422, body: '{\n  "error": "validation_failed",\n  "fields": { "email": "Invalid email" }\n}' },
  { label: '429 Too Many Requests', status: 429, body: '{\n  "error": "rate_limited"\n}', headers: [{ name: 'Retry-After', value: '30' }] },
  { label: '500 Server Error', status: 500, body: '{\n  "error": "internal_error"\n}' },
  { label: '503 Unavailable', status: 503, body: '{\n  "error": "service_unavailable"\n}' },
];

/** State from storage/import → a complete MocksState (old records without newer fields do not break anything). */
export function normalizeMocks(v: Partial<MocksState> | null | undefined): MocksState {
  const base = defaultMocksState();
  const rules = Array.isArray(v?.rules) ? v!.rules.filter((r) => r && typeof r.url === 'string').map((r) => ({ ...newMockRule(), ...r })) : [];
  return { enabled: v?.enabled ?? base.enabled, recording: v?.recording ?? base.recording, rules };
}

export const defaultServerConfig = (): MockServerConfig => ({ port: 8081, host: '127.0.0.1', cors: true, proxyTarget: '', autoStart: false });

export function normalizeServerConfig(v: Partial<MockServerConfig> | null | undefined): MockServerConfig {
  const d = defaultServerConfig();
  const port = Number(v?.port);
  return {
    port: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : d.port,
    host: typeof v?.host === 'string' && v.host.trim() ? v.host.trim() : d.host,
    cors: v?.cors ?? d.cors,
    proxyTarget: typeof v?.proxyTarget === 'string' ? v.proxyTarget.trim() : d.proxyTarget,
    autoStart: v?.autoStart ?? d.autoStart,
  };
}
