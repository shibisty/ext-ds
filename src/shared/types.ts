/** Tab context that the background gives to the side panel/popup. */
export interface TabContext {
  tabId: number;
  windowId: number;
  url: string;
  title: string;
  origin: string | null;
  hostname: string | null;
  /** false for chrome://, about:, web stores and the like: content scripts do not run there. */
  injectable: boolean;
}

/** Accessibility options of the extension's own pages (side panel, popup, settings). */
export interface A11ySettings {
  /** UI scale: 1, 1.15, 1.3 or 1.5. */
  textSize: number;
  /** Stronger colors and borders on top of the current theme. */
  contrast: boolean;
  /** No animations or transitions. */
  reduceMotion: boolean;
  /** Thick, always visible keyboard focus outline. */
  focusRing: boolean;
  /** Larger line height and letter/word spacing (WCAG 1.4.12). */
  spacing: boolean;
}

/** First-run state: the welcome page is shown once, the side panel tour starts once. */
export interface Onboarding {
  welcomed: boolean;
  tour: 'pending' | 'done';
}

export interface Settings {
  /** UI language; "auto" follows the browser. */
  lang: 'auto' | 'en' | 'ru' | 'uk';
  a11y: A11ySettings;
  theme: 'auto' | 'light' | 'dark';
  /** Do not clear the request log when navigating to a new page. */
  preserveLog: boolean;
  /** Color format used when copying. */
  colorFormat: 'hex' | 'rgb' | 'hsl';
  /** Copy the color picked with the eyedropper to the clipboard automatically. */
  autoCopyColor: boolean;
}

/** Everything bound to a domain. */
export interface DomainProfile {
  notes: string;
  // reserved for per-domain data
}

/* ---------- Storage Inspector ---------- */

export type WebStorageArea = 'local' | 'session';
export interface WebStorageEntry { key: string; value: string }

export interface IdbDatabaseInfo { name: string; version: number }
export interface IdbIndexInfo { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }
export interface IdbStoreInfo {
  name: string;
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  indexes: IdbIndexInfo[];
  count: number;
}
/** key/value are already JSON-safe (see shared/idbCodec.ts). */
export interface IdbRecord { key: unknown; value: unknown }
export interface IdbPage { total: number; records: IdbRecord[] }

/* ---------- Headers ---------- */

export interface HeaderKV { name: string; value: string }

export interface RequestSummary {
  id: string;
  tabId: number;
  method: string;
  url: string;
  type: string;
  startTime: number;
  status?: number;
  error?: string;
  durationMs?: number;
  fromCache?: boolean;
  redirectUrl?: string;
}
export interface RequestDetail extends RequestSummary {
  requestId: string;
  statusLine?: string;
  initiator?: string;
  ip?: string;
  requestHeaders?: HeaderKV[];
  responseHeaders?: HeaderKV[];
}

export type HeaderOp = 'set' | 'append' | 'remove';
export interface HeaderRule {
  id: string;
  enabled: boolean;
  name: string;
  /** tab: only the tab tabId (gone when it is closed); global: all tabs. */
  scope: 'tab' | 'global';
  tabId?: number;
  /** URL pattern (declarativeNetRequest urlFilter syntax: `*`, `||`, `|`) or a regex. Empty = any URL. */
  urlFilter: string;
  isRegex: boolean;
  /** Empty = all resource types. */
  resourceTypes: string[];
  kind: 'request' | 'response';
  op: HeaderOp;
  header: string;
  value: string;
}
export interface HeadersState { enabled: boolean; rules: HeaderRule[] }

/* ---------- Redirects ---------- */

/** contains: substring/DNR urlFilter; exact: the whole URL; regex: RE2 with \1, \2… substitution in target. */
export type MatchMode = 'contains' | 'exact' | 'regex';
export interface RedirectRule {
  id: string;
  enabled: boolean;
  name: string;
  scope: 'tab' | 'global';
  tabId?: number;
  mode: MatchMode;
  pattern: string;
  target: string;
  /** Empty = all resource types. */
  resourceTypes: string[];
}
export interface RedirectsState { enabled: boolean; rules: RedirectRule[] }

/* ---------- Styles ---------- */

export interface StyleProp { name: string; value: string; important: boolean }

/** A user override: selector (+ @media/@supports/@container wrappers) and a set of properties. */
export interface StyleOverride {
  selector: string;
  context: string[];
  enabled: boolean;
  props: StyleProp[];
}
export interface OverridesState {
  enabled: boolean;
  /** Apply properties with !important so that they always beat the page styles. */
  forceImportant: boolean;
  rules: StyleOverride[];
}

export interface SheetInfo { index: number; href: string | null; label: string; accessible: boolean; ruleCount: number }
export interface RuleSummary { id: string; sheet: number; selector: string; context: string[] }
export interface RuleDetail extends RuleSummary { props: StyleProp[] }

export type Spec = [number, number, number];
export interface MatchedRule {
  id: string;
  selector: string;
  /** The part of the selector list that matched the element. */
  matchedSelector: string;
  context: string[];
  source: string;
  specificity: Spec;
  props: StyleProp[];
}
export interface ElementStyles {
  /** Unique CSS selector of the element; inline style edits are addressed by it too. */
  key: string;
  tag: string;
  id: string | null;
  classes: string[];
  width: number;
  height: number;
  hasParent: boolean;
  hasChild: boolean;
  forceImportant: boolean;
  /** Page rules matching the element: from the highest priority down. */
  rules: MatchedRule[];
  inline: StyleProp[];
  /** Enabled Dev Studio overrides matching the element. */
  overrides: StyleOverride[];
  computed: Array<{ name: string; value: string }>;
}

export type OverrideOp =
  | { type: 'setProp'; selector: string; context: string[]; name: string; value: string; important?: boolean; oldName?: string }
  | { type: 'removeProp'; selector: string; context: string[]; name: string }
  | { type: 'removeRule'; selector: string; context: string[] }
  | { type: 'toggleRule'; selector: string; context: string[]; enabled: boolean }
  | { type: 'setEnabled'; enabled: boolean }
  | { type: 'setForceImportant'; force: boolean }
  | { type: 'replace'; state: OverridesState }
  | { type: 'clear' };

/* ---------- Colors ---------- */

export interface ColorEntry { hex: string; ts: number }

/* ---------- Forms ---------- */

export interface FormVariable { name: string; value: string }
export interface FormProfile { id: string; name: string; variables: FormVariable[] }
export interface FieldMapping {
  id: string;
  enabled: boolean;
  /** CSS selector of the field (may match several elements, e.g. a radio group). */
  selector: string;
  /** Value template: "{{email}}", "Hello, {{firstName|capitalize}}", "@random", "{{random.int(1,10)}}". */
  value: string;
  label: string;
}
export interface FormsState {
  profiles: FormProfile[];
  activeProfileId: string;
  /** hostname -> "selector → value" mappings. */
  mappings: Record<string, FieldMapping[]>;
  /** Also fill empty unmapped fields using heuristics (name, placeholder, autocomplete…). */
  smartFill: boolean;
}

export interface FieldInfo {
  selector: string;
  tag: string;
  type: string;
  name: string;
  id: string;
  label: string;
  placeholder: string;
  autocomplete: string;
  options?: string[];
}

export interface FillDetail {
  mappingId?: string;
  selector: string;
  status: 'filled' | 'missing' | 'unsupported' | 'error';
  matches: number;
  note?: string;
}
export interface FillResult {
  filled: number;
  smartFilled: number;
  missing: number;
  unresolved: string[];
  details: FillDetail[];
}

/* ---------- Mock server ---------- */

export type MockAction = 'respond' | 'error' | 'passthrough';
export interface MockCondition {
  kind: 'query' | 'header' | 'body';
  /** query/header: the name; body: a JSON path ("user.name", "items.0.id"), empty = the whole body as text. */
  key: string;
  op: 'equals' | 'contains' | 'regex' | 'exists';
  value: string;
}
export interface MockRule {
  id: string;
  enabled: boolean;
  name: string;
  /** Pages (hostnames) where the rule works; empty = everywhere. A "*." prefix is allowed. */
  sites: string[];
  /** ANY or a specific method. */
  method: string;
  /** [scheme://][host[:port]]/path with `:param`, `*` (within a segment), `**` (any tail). Or a regex. */
  url: string;
  isRegex: boolean;
  conditions: MockCondition[];
  action: MockAction;
  status: number;
  headers: Array<{ name: string; value: string }>;
  /** Body template: {{req.query.id}}, {{req.params.id}}, {{req.body.name}}, {{hit}}, {{random.uuid}}… */
  body: string;
  delayMs: number;
  jitterMs: number;
}
export interface MocksState { enabled: boolean; recording: boolean; rules: MockRule[] }

/** A page request seen by the interceptor (mocked, or a regular one while recording is on). */
export interface MockCall {
  id: string;
  ts: number;
  method: string;
  url: string;
  status: number;
  mocked: boolean;
  ruleId?: string;
  ruleName?: string;
  action?: MockAction;
  ms: number;
  reqHeaders: Record<string, string>;
  reqBody: string | null;
  resHeaders?: Record<string, string>;
  resBody?: string | null;
  error?: string;
}

/* ---------- Mock server: mode B (a real port) ---------- */

export interface MockServerConfig {
  port: number;
  /** 127.0.0.1: this computer only; 0.0.0.0: the whole local network. */
  host: string;
  cors: boolean;
  /** Where to send requests that match no rule. Empty: answer 404. */
  proxyTarget: string;
  autoStart: boolean;
}
export type ServerState = 'stopped' | 'starting' | 'running' | 'error';
export interface ServerStatus {
  state: ServerState;
  port?: number;
  host?: string;
  version?: string;
  pid?: number;
  error?: string;
  /** Hint on how to fix the problem: decides what the UI shows. */
  hint?: 'install' | 'id' | 'permission' | 'port';
}

/* ---------- Tests: recording and playback ---------- */

export interface TestTarget {
  /** Main CSS selector (the most stable of those unique at recording time). */
  selector: string;
  /** Fallback selectors: tried in order when the main one finds nothing. */
  alternatives: string[];
  tag: string;
  /** Visible text: one more fallback way to find the element. */
  text?: string;
  role?: string;
  /** Accessible name (for role). */
  name?: string;
  testId?: string;
  label?: string;
  placeholder?: string;
  /** Which "smart" locators are unique on the page (checked while recording): used by the Playwright export. */
  unique?: { testId?: boolean; label?: boolean; placeholder?: boolean; role?: boolean };
}
export type TextOp = 'equals' | 'contains' | 'regex';
export type CountOp = 'equals' | 'atLeast' | 'atMost';

interface StepBase {
  id: string;
  enabled: boolean;
  note?: string;
  /** How long to wait for the element/condition, ms (defaults to the run settings). */
  timeout?: number;
}
export type TestStep = StepBase & (
  | { type: 'goto'; url: string }
  | { type: 'nav'; action: 'back' | 'forward' | 'reload' }
  | { type: 'click'; target: TestTarget; button?: 'left' | 'right' | 'middle'; dbl?: boolean }
  | { type: 'fill'; target: TestTarget; value: string }
  | { type: 'select'; target: TestTarget; value: string }
  | { type: 'check'; target: TestTarget; checked: boolean }
  | { type: 'press'; key: string; target?: TestTarget }
  | { type: 'scroll'; x: number; y: number }
  | { type: 'hover'; target: TestTarget }
  | { type: 'wait'; ms: number }
  | { type: 'assertVisible'; target: TestTarget }
  | { type: 'assertHidden'; target: TestTarget }
  | { type: 'assertText'; target: TestTarget; op: TextOp; expected: string }
  | { type: 'assertValue'; target: TestTarget; op: TextOp; expected: string }
  | { type: 'assertCount'; selector: string; op: CountOp; expected: number }
  | { type: 'assertUrl'; op: TextOp; expected: string }
  | { type: 'assertTitle'; op: TextOp; expected: string }
  | { type: 'assertRequest'; method: string; url: string; status?: number }
);
export type StepType = TestStep['type'];

export interface TestScenario {
  id: string;
  name: string;
  startUrl: string;
  createdAt: number;
  viewport?: { width: number; height: number };
  steps: TestStep[];
  lastRun?: { status: 'passed' | 'failed' | 'aborted'; at: number; durationMs: number; failedStep?: string };
}
/** A recording in progress (lives in storage.session until "Stop" is pressed). */
export interface TestDraft { tabId: number; name: string; startUrl: string; startedAt: number; viewport?: { width: number; height: number }; steps: TestStep[] }

export interface StepExecResult { ok: boolean; error?: string; used?: string; ms: number }
export type StepRunStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
export interface StepRun { stepId: string; status: StepRunStatus; ms: number; error?: string; used?: string }
export interface RunResult {
  scenarioId: string;
  status: 'passed' | 'failed' | 'aborted';
  startedAt: number;
  durationMs: number;
  steps: StepRun[];
  failedStepId?: string;
  /** Screenshot at the moment of failure (in memory only, never stored). */
  screenshot?: string | null;
}
