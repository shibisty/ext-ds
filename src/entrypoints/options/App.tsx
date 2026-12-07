import { useEffect, useRef, useState } from 'react';
import { browser } from '#imports';
import { LANGS, t } from '@/shared/i18n';
import { DEFAULT_A11Y, DEFAULT_SETTINGS, normalizeSettings, onboardingItem, settingsItem, updateSettings } from '@/shared/storage';
import type { A11ySettings, Settings } from '@/shared/types';
import { systemA11y, TEXT_SIZES } from '@/ui/appearance';
import { openSidePanel } from '@/ui/panel';

const isWelcome = () => new URLSearchParams(location.search).has('welcome');

/**
 * Settings page. Opened with `?welcome` right after the installation it doubles as the first-run screen:
 * language and accessibility come first, then the user goes on to the side panel tour.
 */
export function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [welcome] = useState(isWelcome);
  const [note, setNote] = useState<string | null>(null);
  // The window id is fetched in advance: sidePanel.open() must run synchronously inside the click handler.
  const windowIdRef = useRef<number>();

  useEffect(() => {
    settingsItem.getValue().then((v) => setSettings(normalizeSettings(v)), () => {});
    browser.windows.getCurrent().then((w) => { windowIdRef.current = w.id; }, () => {});
    return settingsItem.watch((v) => setSettings(normalizeSettings(v)));
  }, []);

  // First run only: preselect what the operating system already asks for (high contrast, reduced motion).
  useEffect(() => {
    if (!welcome) return;
    (async () => {
      const o = await onboardingItem.getValue();
      if (o.welcomed) return;
      await onboardingItem.setValue({ ...o, welcomed: true });
      const sys = systemA11y();
      if (sys.contrast || sys.reduceMotion) await updateSettings({ a11y: sys });
    })().catch(() => {});
  }, [welcome]);

  const update = (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    updateSettings(patch).catch(() => {});
  };
  const a11y = settings.a11y;
  const setA11y = (patch: Partial<A11ySettings>) => update({ a11y: { ...a11y, ...patch } });

  const startTour = () => {
    setNote(null);
    // Synchronous part first (user gesture), storage afterwards. An open panel reacts to the storage change itself.
    openSidePanel(windowIdRef.current).catch(() => setNote(t('Open the side panel from the extension icon: the tour will start there.')));
    onboardingItem.setValue({ welcomed: true, tour: 'pending' }).catch(() => {});
  };
  const skipTour = () => {
    onboardingItem.setValue({ welcomed: true, tour: 'done' }).catch(() => {});
    setNote(t('The tour can be started later with the ? button in the side panel.'));
  };

  const check = (key: keyof Omit<A11ySettings, 'textSize'>, label: string, hint: string) => (
    <label className="check">
      <input type="checkbox" checked={a11y[key]} onChange={(e) => setA11y({ [key]: e.target.checked })} />
      <span>{label}<small>{hint}</small></span>
    </label>
  );

  return (
    <main className="page">
      <h1>{welcome ? t('Welcome to Dev Studio') : t('Dev Studio settings')}</h1>
      {welcome && (
        <section className="card welcome" aria-label={t('Welcome to Dev Studio')}>
          <div>{t('Cookies, storage, headers, redirects, styles, colors, form filling, API mocks and recorded tests live in one side panel.')}</div>
          <div>{t('First make the interface comfortable for you: choose the language and the accessibility options below. Everything is applied at once and can be changed later.')}</div>
        </section>
      )}

      <section className="card" aria-labelledby="h-lang">
        <h2 id="h-lang">{t('Language and theme')}</h2>
        <label className="opt">
          <span>{t('Language')}</span>
          <select value={settings.lang} onChange={(e) => update({ lang: e.target.value as Settings['lang'] })}>
            <option value="auto">{t('As in the browser')}</option>
            {LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="opt">
          <span>{t('Theme')}</span>
          <select value={settings.theme} onChange={(e) => update({ theme: e.target.value as Settings['theme'] })}>
            <option value="auto">{t('System')}</option>
            <option value="light">{t('Light')}</option>
            <option value="dark">{t('Dark')}</option>
          </select>
        </label>
      </section>

      <section className="card" aria-labelledby="h-a11y">
        <h2 id="h-a11y">{t('Accessibility')}</h2>
        <div className="opt" role="radiogroup" aria-labelledby="l-size">
          <span id="l-size">{t('Text size')}</span>
          <span className="sizes">
            {TEXT_SIZES.map((z) => (
              <label key={z}>
                <input type="radio" name="textSize" checked={a11y.textSize === z} onChange={() => setA11y({ textSize: z })} />
                {Math.round(z * 100)}%
              </label>
            ))}
          </span>
        </div>
        {check('contrast', t('High contrast'), t('Black-and-white palette with strong borders, on top of the light or dark theme.'))}
        {check('focusRing', t('Strong focus outline'), t('A thick outline around the element that has the keyboard focus.'))}
        {check('spacing', t('Larger text spacing'), t('More space between lines, letters and words.'))}
        {check('reduceMotion', t('Reduce motion'), t('No animations or smooth transitions.'))}
        <div className="sample" aria-hidden="true">
          <strong>{t('Sample')}</strong> · <span className="muted">{t('this is how secondary text looks')}</span>{' '}
          <span className="badge ok">ok</span> <span className="badge warn">warn</span>{' '}
          <button>{t('Button')}</button> <button className="primary">{t('Primary')}</button>
        </div>
        <div className="row">
          <button onClick={() => setA11y(DEFAULT_A11Y)}>{t('Reset accessibility')}</button>
        </div>
      </section>

      <section className="card" aria-labelledby="h-colors">
        <h2 id="h-colors">{t('Colors')}</h2>
        <label className="opt">
          <span>{t('Color format when copying')}</span>
          <select value={settings.colorFormat} onChange={(e) => update({ colorFormat: e.target.value as Settings['colorFormat'] })}>
            <option value="hex">HEX</option><option value="rgb">RGB</option><option value="hsl">HSL</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.autoCopyColor} onChange={(e) => update({ autoCopyColor: e.target.checked })} />
          <span>{t('Copy the color to the clipboard right after picking it with the eyedropper')}</span>
        </label>
      </section>

      <section className="card" aria-labelledby="h-keys">
        <h2 id="h-keys">{t('Keyboard')}</h2>
        <div><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> — {t('eyedropper on the page')}</div>
        <div><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> — {t('fill the forms on the page')}</div>
        <div><kbd>←</kbd> <kbd>→</kbd> <kbd>Home</kbd> <kbd>End</kbd> — {t('switch tools in the side panel')}</div>
        <div className="muted">{t('The shortcuts are changed in the browser extension settings.')}</div>
      </section>

      <section className="card" aria-labelledby="h-tour">
        <h2 id="h-tour">{t('Tour of the side panel')}</h2>
        <div>{t('A short walk through the side panel: what each tool does and where the settings are. Keys: → next, ← back, Esc to leave.')}</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="primary" onClick={startTour}>{t('Open the side panel and take the tour')}</button>
          {welcome && <button onClick={skipTour}>{t('Skip the tour')}</button>}
        </div>
        {note && <div className="muted" role="status">{note}</div>}
      </section>
    </main>
  );
}
