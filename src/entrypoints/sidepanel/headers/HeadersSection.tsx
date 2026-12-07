import { useState } from 'react';
import type { HeaderRule, TabContext } from '@/shared/types';
import { RequestsPanel } from './RequestsPanel';
import { RulesPanel } from './RulesPanel';
import { t } from '@/shared/i18n';

export function HeadersSection({ tab }: { tab: TabContext | null }) {
  const [sub, setSub] = useState<'requests' | 'rules'>('requests');
  const [draft, setDraft] = useState<Partial<HeaderRule> | null>(null);

  if (!tab) return <div className="empty">{t('No active tab')}</div>;

  return (
    <div>
      <div className="subnav">
        <button className={sub === 'requests' ? 'active' : ''} onClick={() => setSub('requests')}>{t('Requests')}</button>
        <button className={sub === 'rules' ? 'active' : ''} onClick={() => setSub('rules')}>{t('Rules')}</button>
      </div>
      {sub === 'requests' && (
        <RequestsPanel tab={tab} onCreateRule={(d) => { setDraft(d); setSub('rules'); }} />
      )}
      {sub === 'rules' && <RulesPanel tab={tab} draft={draft} onDraftConsumed={() => setDraft(null)} />}
    </div>
  );
}
