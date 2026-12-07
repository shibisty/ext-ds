import { useEffect, useMemo, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import type { TabContext } from '@/shared/types';
import { cssPropertyNames } from '@/ui/cssComplete';
import { AllRulesPanel } from './AllRulesPanel';
import { ElementPanel } from './ElementPanel';
import { OverridesPanel } from './OverridesPanel';
import { useStyleOps } from './useStyleOps';
import { t } from '@/shared/i18n';

type Sub = 'element' | 'rules' | 'overrides';

export function StylesSection({ tab }: { tab: TabContext | null }) {
  if (!tab) return <div className="empty">{t('No active tab')}</div>;
  if (!tab.injectable) return <div className="empty">{t('Not available on this page ({url})', { url: tab.url || t('empty') })}</div>;
  // key: when the tab/page changes the panels' state is reset and the highlight is removed (cleanup)
  return <Inner key={`${tab.tabId}|${tab.url}`} tab={tab} />;
}

function Inner({ tab }: { tab: TabContext }) {
  const [sub, setSub] = useState<Sub>('element');
  const ops = useStyleOps(tab);
  const props = useMemo(() => cssPropertyNames(), []);

  // When leaving the section, remove the highlight and the pick mode on the page.
  useEffect(() => () => {
    const id = tab.tabId;
    sendToTab(id, 'styles:pick', { on: false }).catch(() => {});
    sendToTab(id, 'styles:select', { clear: true }).catch(() => {});
    sendToTab(id, 'styles:highlight', { selector: null }).catch(() => {});
  }, [tab.tabId]);

  const count = ops.state.rules.length;

  return (
    <div>
      <datalist id="css-props">{props.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="subnav">
        <button className={sub === 'element' ? 'active' : ''} onClick={() => setSub('element')}>{t('Element')}</button>
        <button className={sub === 'rules' ? 'active' : ''} onClick={() => setSub('rules')}>{t('All rules')}</button>
        <button className={sub === 'overrides' ? 'active' : ''} onClick={() => setSub('overrides')}>{t('Overrides')}{count ? ` (${count})` : ''}</button>
      </div>

      {!ops.state.enabled && (
        <div className="panel" style={{ marginTop: 0, marginBottom: 8 }}>
          {t('Overrides are turned off for this domain.')}{' '}
          <button onClick={() => ops.apply({ type: 'setEnabled', enabled: true })}>{t('Turn on')}</button>
        </div>
      )}

      {sub === 'element' && <ElementPanel tab={tab} ops={ops} />}
      {sub === 'rules' && <AllRulesPanel tab={tab} ops={ops} />}
      {sub === 'overrides' && <OverridesPanel tab={tab} ops={ops} />}
    </div>
  );
}
