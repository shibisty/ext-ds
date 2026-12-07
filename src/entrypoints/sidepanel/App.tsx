import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { browser } from '#imports';
import { t } from '@/shared/i18n';
import { sendToTab } from '@/shared/messaging';
import { onboardingItem } from '@/shared/storage';
import { Tour } from '@/ui/Tour';
import { useActiveTab } from '@/ui/useActiveTab';
import { SECTIONS, type SectionId } from './sections';
import { buildTourSteps } from './tourSteps';
import { StorageSection } from './storage/StorageSection';
import { HeadersSection } from './headers/HeadersSection';
import { RedirectsSection } from './redirects/RedirectsSection';
import { StylesSection } from './styles/StylesSection';
import { ColorSection } from './colors/ColorSection';
import { FormsSection } from './forms/FormsSection';
import { MockSection } from './mock/MockSection';
import { TestsSection } from './tests/TestsSection';

type ContentState = 'unknown' | 'ok' | 'none';

export function App() {
  const { tab, loading } = useActiveTab();
  const [section, setSection] = useState<SectionId>('storage');
  const [content, setContent] = useState<ContentState>('unknown');
  const [tour, setTour] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  // Connection check: side panel → content script of the selected tab.
  useEffect(() => {
    setContent('unknown');
    if (!tab?.injectable) return;
    let stale = false;
    sendToTab(tab.tabId, 'content:ping')
      .then(() => !stale && setContent('ok'))
      .catch(() => !stale && setContent('none'));
    return () => {
      stale = true;
    };
  }, [tab?.tabId, tab?.url]);

  // First run: the tour starts once, right away or when the welcome page asks for it while the panel is open.
  useEffect(() => {
    const check = (o: { tour: string } | null) => { if (o?.tour === 'pending') setTour(true); };
    onboardingItem.getValue().then(check, () => {});
    return onboardingItem.watch(check);
  }, []);

  const closeTour = useCallback(() => {
    setTour(false);
    setSection('storage');
    onboardingItem.setValue({ welcomed: true, tour: 'done' }).catch(() => {});
  }, []);
  const tourSteps = useMemo(() => buildTourSteps(setSection), []);

  // WAI-ARIA tabs: arrow keys move between the tools, Home/End jump to the ends.
  const onNavKey = (e: React.KeyboardEvent) => {
    const i = SECTIONS.findIndex((s) => s.id === section);
    const n = SECTIONS.length;
    const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setSection(SECTIONS[next].id);
    navRef.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };

  const contentLabel = content === 'ok' ? t('connected') : content === 'none' ? t('no connection') : '…';

  return (
    <div className="app">
      <header className="header">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>Dev Studio</strong>
          <span className="row" style={{ gap: 6 }}>
            <span className="row" data-tour="tab" style={{ gap: 6 }}>
              {tab && <span className="badge">{t('tab #{id}', { id: tab.tabId })}</span>}
              {tab && <span className={`badge ${content === 'ok' ? 'ok' : 'warn'}`} role="status">{t('page:')} {contentLabel}</span>}
            </span>
            <span className="row" data-tour="tools" style={{ gap: 4 }}>
              <button className="icon-btn" title={t('Settings: language, theme, accessibility')} aria-label={t('Settings: language, theme, accessibility')} onClick={() => browser.runtime.openOptionsPage()}>⚙</button>
              <button className="icon-btn" title={t('Take the tour')} aria-label={t('Take the tour')} onClick={() => setTour(true)}>?</button>
            </span>
          </span>
        </div>
        <div className="url muted" title={tab?.url}>
          {loading ? t('Loading…') : tab ? tab.url || t('(empty tab)') : t('No active tab')}
        </div>
        {tab && !tab.injectable && (
          <div style={{ color: 'var(--warn)' }}>{t('The tools are not available on this page.')}</div>
        )}
      </header>

      <div className="nav" role="tablist" aria-label={t('Tools')} data-tour="nav" ref={navRef} onKeyDown={onNavKey}>
        {SECTIONS.map((s) => (
          <button
            key={s.id} role="tab" id={`tab-${s.id}`} aria-selected={s.id === section} aria-controls="section-panel"
            tabIndex={s.id === section ? 0 : -1} data-tour={`sec-${s.id}`}
            className={s.id === section ? 'active' : ''} onClick={() => setSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <main className="content" id="section-panel" role="tabpanel" aria-labelledby={`tab-${section}`}>
        {section === 'storage' ? (
          <StorageSection tab={tab} />
        ) : section === 'headers' ? (
          <HeadersSection tab={tab} />
        ) : section === 'redirects' ? (
          <RedirectsSection tab={tab} />
        ) : section === 'styles' ? (
          <StylesSection tab={tab} />
        ) : section === 'colors' ? (
          <ColorSection tab={tab} />
        ) : section === 'forms' ? (
          <FormsSection tab={tab} />
        ) : section === 'mock' ? (
          <MockSection tab={tab} />
        ) : (
          <TestsSection tab={tab} />
        )}
      </main>

      {tour && <Tour steps={tourSteps} onClose={closeTour} />}
    </div>
  );
}
