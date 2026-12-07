import { useCallback, useEffect, useRef, useState } from 'react';
import { sendRequest } from '@/shared/messaging';
import type { FormsState, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { FillPanel } from './FillPanel';
import { GeneratorsPanel } from './GeneratorsPanel';
import { ProfilesPanel } from './ProfilesPanel';
import { t } from '@/shared/i18n';

export interface FormsCtl {
  state: FormsState;
  /** Applies a change to the state and saves it (through the background, which also rebuilds the context menu). */
  update: (fn: (s: FormsState) => FormsState) => void;
}

type Sub = 'fill' | 'profiles' | 'generators';

export function FormsSection({ tab }: { tab: TabContext | null }) {
  const q = useLoader(() => sendRequest('forms:get'), []);
  const [state, setState] = useState<FormsState | null>(null);
  const ref = useRef<FormsState | null>(null);
  const [sub, setSub] = useState<Sub>('fill');

  useEffect(() => { if (q.data) { ref.current = q.data; setState(q.data); } }, [q.data]);

  const update = useCallback((fn: (s: FormsState) => FormsState) => {
    if (!ref.current) return;
    const next = fn(ref.current);
    ref.current = next;
    setState(next);
    sendRequest('forms:save', { state: next }).catch(() => {});
  }, []);

  if (q.error) return <div className="error">{q.error}</div>;
  if (!state) return <div className="empty">{t('Loading…')}</div>;
  const ctl: FormsCtl = { state, update };

  return (
    <div>
      <div className="subnav">
        <button className={sub === 'fill' ? 'active' : ''} onClick={() => setSub('fill')}>{t('Fill')}</button>
        <button className={sub === 'profiles' ? 'active' : ''} onClick={() => setSub('profiles')}>{t('Profiles')}</button>
        <button className={sub === 'generators' ? 'active' : ''} onClick={() => setSub('generators')}>{t('Generators')}</button>
      </div>
      {sub === 'fill' && <FillPanel tab={tab} forms={ctl} />}
      {sub === 'profiles' && <ProfilesPanel forms={ctl} />}
      {sub === 'generators' && <GeneratorsPanel />}
    </div>
  );
}
