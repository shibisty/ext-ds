import { useState } from 'react';
import type { TabContext } from '@/shared/types';
import { useHostAccess } from '@/ui/useHostAccess';
import { CookiesPanel } from './CookiesPanel';
import { WebStoragePanel } from './WebStoragePanel';
import { IdbPanel } from './IdbPanel';
import { t } from '@/shared/i18n';

const TABS = [
  { id: 'cookies', label: 'Cookies' },
  { id: 'local', label: 'localStorage' },
  { id: 'session', label: 'sessionStorage' },
  { id: 'idb', label: 'IndexedDB' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function StorageSection({ tab }: { tab: TabContext | null }) {
  const [active, setActive] = useState<TabId>('cookies');
  const access = useHostAccess();

  if (!tab) return <div className="empty">{t('No active tab')}</div>;
  if (!tab.injectable) return <div className="empty">{t('Not available on this page ({url})', { url: tab.url || t('empty') })}</div>;
  if (access.ok === false) {
    return (
      <div className="panel">
        <p>{t('Access to sites is required to work with cookies and storage.')}</p>
        <button className="primary" onClick={access.request}>{t('Allow access')}</button>
      </div>
    );
  }

  return (
    <div>
      <div className="subnav">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === active ? 'active' : ''} onClick={() => setActive(t.id)}>{t.label}</button>
        ))}
      </div>
      {/* key: so that the panels' state is reset when the tab/page changes */}
      {active === 'cookies' && <CookiesPanel key={tab.tabId + tab.url} tab={tab} />}
      {(active === 'local' || active === 'session') && (
        <WebStoragePanel key={`${active}${tab.tabId}${tab.url}`} tab={tab} area={active} />
      )}
      {active === 'idb' && <IdbPanel key={tab.tabId + tab.url} tab={tab} />}
    </div>
  );
}
