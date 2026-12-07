import { storage } from '#imports';
import { defaultFormsState } from './formsDefaults';
import { defaultMocksState, defaultServerConfig, normalizeMocks, normalizeServerConfig } from './mocksDefaults';
import type { A11ySettings, DomainProfile, FormsState, Onboarding, MockServerConfig, MocksState, OverridesState, Settings, TestScenario } from './types';

export const DEFAULT_A11Y: A11ySettings = { textSize: 1, contrast: false, reduceMotion: false, focusRing: false, spacing: false };
export const DEFAULT_SETTINGS: Settings = {
  lang: 'auto', a11y: DEFAULT_A11Y, theme: 'auto', preserveLog: false, colorFormat: 'hex', autoCopyColor: true,
};

/** Fills in defaults: the storage may hold older records without the newer fields. */
export function normalizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  return { ...DEFAULT_SETTINGS, ...raw, a11y: { ...DEFAULT_A11Y, ...raw?.a11y } };
}
export async function getSettings(): Promise<Settings> {
  return normalizeSettings(await settingsItem.getValue());
}

let settingsQueue: Promise<unknown> = Promise.resolve();
/**
 * Changes only the given fields. Writes are serialized: two quick changes (or two parts of the UI)
 * must not overwrite each other with a stale copy of the whole object.
 */
export function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const run = settingsQueue.then(async () => {
    const next = normalizeSettings({ ...(await settingsItem.getValue()), ...patch });
    await settingsItem.setValue(next);
    return next;
  });
  settingsQueue = run.catch(() => {});
  return run;
}

/** Absent after an update from a version without onboarding: then nothing is shown. */
export const onboardingItem = storage.defineItem<Onboarding>('local:onboarding', { fallback: { welcomed: true, tour: 'done' } });

export const DEFAULT_PROFILE: DomainProfile = { notes: '' };

export const settingsItem = storage.defineItem<Settings>('local:settings', {
  fallback: DEFAULT_SETTINGS,
});

/** All site profiles as one object: hostname -> profile. */
const domainsItem = storage.defineItem<Record<string, DomainProfile>>('local:domains', {
  fallback: {},
});

export async function getDomainProfile(hostname: string): Promise<DomainProfile> {
  const all = await domainsItem.getValue();
  return { ...DEFAULT_PROFILE, ...all[hostname] };
}

export async function updateDomainProfile(
  hostname: string,
  patch: Partial<DomainProfile>,
): Promise<DomainProfile> {
  const all = await domainsItem.getValue();
  const next = { ...DEFAULT_PROFILE, ...all[hostname], ...patch };
  await domainsItem.setValue({ ...all, [hostname]: next });
  return next;
}

export function watchDomainProfiles(cb: (all: Record<string, DomainProfile>) => void) {
  return domainsItem.watch((v) => cb(v ?? {}));
}

/** Style overrides per domain: hostname -> state. Written by the content script, read by the side panel and other tabs. */
export const styleOverridesItem = storage.defineItem<Record<string, OverridesState>>('local:styleOverrides', {
  fallback: {},
});

export const formsItem = storage.defineItem<FormsState>('local:forms', { fallback: defaultFormsState() });

/** Forms state, guaranteed to have a non-empty profile list and an existing active profile. */
export async function getForms(): Promise<FormsState> {
  const base = defaultFormsState();
  const s = { ...base, ...(await formsItem.getValue()) };
  if (!s.profiles.length) s.profiles = base.profiles;
  if (!s.profiles.some((p) => p.id === s.activeProfileId)) s.activeProfileId = s.profiles[0].id;
  return s;
}

/** Mock rules. Written directly by the side panel/popup, read and watched by the content script. */
export const mocksItem = storage.defineItem<MocksState>('local:mocks', { fallback: defaultMocksState() });
export const getMocks = async (): Promise<MocksState> => normalizeMocks(await mocksItem.getValue());
export { normalizeMocks };

/** Settings of the real mock server (mode B). */
export const mockServerItem = storage.defineItem<MockServerConfig>('local:mockServer', { fallback: defaultServerConfig() });
export const getServerConfig = async (): Promise<MockServerConfig> => normalizeServerConfig(await mockServerItem.getValue());

/** Saved test scenarios. */
export const testsItem = storage.defineItem<TestScenario[]>('local:tests', { fallback: [] });
