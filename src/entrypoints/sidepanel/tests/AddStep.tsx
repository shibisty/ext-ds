import { useState } from 'react';
import { sendRequest } from '@/shared/messaging';
import { newStep, STEP_LABEL, STEP_TYPES, type StepBody } from '@/shared/testModel';
import type { RequestSummary, StepType, TabContext, TestStep, TestTarget } from '@/shared/types';
import type { PickInfo, Picker } from './usePicker';
import { t } from '@/shared/i18n';

const NEEDS_TARGET: StepType[] = ['click', 'fill', 'select', 'check', 'hover', 'assertVisible', 'assertHidden', 'assertText', 'assertValue'];

function defaultBody(type: StepType, tab: TabContext, t?: TestTarget, info?: PickInfo): StepBody {
  switch (type) {
    case 'goto': return { type, url: tab.url };
    case 'nav': return { type, action: 'back' };
    case 'click': return { type, target: t! };
    case 'fill': return { type, target: t!, value: info?.value ?? '' };
    case 'select': return { type, target: t!, value: info?.value ?? '' };
    case 'check': return { type, target: t!, checked: info?.value !== 'false' };
    case 'press': return { type, key: 'Enter' };
    case 'scroll': return { type, x: 0, y: 0 };
    case 'hover': return { type, target: t! };
    case 'wait': return { type, ms: 1000 };
    case 'assertVisible': return { type, target: t! };
    case 'assertHidden': return { type, target: t! };
    case 'assertText': return { type, target: t!, op: 'contains', expected: info?.text.slice(0, 80) ?? '' };
    case 'assertValue': return { type, target: t!, op: 'equals', expected: info?.value ?? '' };
    case 'assertCount': return { type, selector: 'li', op: 'atLeast', expected: 1 };
    case 'assertUrl': return { type, op: 'contains', expected: (() => { try { return new URL(tab.url).pathname; } catch { return tab.url; } })() };
    case 'assertTitle': return { type, op: 'equals', expected: tab.title };
    case 'assertRequest': return { type, method: 'ANY', url: '/api/' };
  }
}

export function AddStep({ tab, picker, onAdd }: { tab: TabContext; picker: Picker; onAdd: (s: TestStep) => void }) {
  const [asserting, setAsserting] = useState<{ target: TestTarget; info: PickInfo } | null>(null);
  const [expected, setExpected] = useState('');
  const [reqs, setReqs] = useState<RequestSummary[] | null>(null);

  const addOfType = (type: StepType) => {
    if (NEEDS_TARGET.includes(type)) picker.pick((t, info) => onAdd(newStep(defaultBody(type, tab, t, info))));
    else onAdd(newStep(defaultBody(type, tab)));
  };

  const startAssert = () => picker.pick((target, info) => { setAsserting({ target, info }); setExpected(info.text.slice(0, 80)); });

  const showRequests = async () => {
    const all = await sendRequest('requests:list', { tabId: tab.tabId });
    const seen = new Set<string>();
    const list = all.filter((r) => /^(xmlhttprequest|fetch|main_frame|sub_frame|other)$/.test(r.type) && r.status !== undefined)
      .reverse().filter((r) => { const k = `${r.method} ${r.url.split('?')[0]}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 15);
    setReqs(list);
  };

  const add = (body: StepBody) => { onAdd(newStep(body)); setAsserting(null); };

  return (
    <div className="panel">
      {picker.active && (
        <div className="row" style={{ gap: 8, marginBottom: 6 }}>
          <span className="grow">{t('Click an element on the page… (Esc to cancel)')}</span>
          <button onClick={picker.cancel}>{t('Cancel')}</button>
        </div>
      )}
      <div className="toolbar">
        <button onClick={startAssert}>{t('⌖ Assert an element')}</button>
        <button onClick={() => addOfType('assertUrl')}>+ URL</button>
        <button onClick={() => addOfType('assertTitle')}>{t('+ title')}</button>
        <button onClick={showRequests}>{t('+ request…')}</button>
        <select value="" onChange={(e) => e.target.value && addOfType(e.target.value as StepType)}>
          <option value="">{t('+ step…')}</option>
          {STEP_TYPES.map((st) => <option key={st} value={st}>{t(STEP_LABEL[st])}</option>)}
        </select>
      </div>

      {asserting && (
        <div className="panel" style={{ background: 'var(--bg)' }}>
          <div>{t('Element:')} <code>{asserting.target.selector}</code></div>
          <div className="muted" style={{ margin: '2px 0 6px' }}>
            {asserting.info.text ? t('text: "{text}"', { text: asserting.info.text.slice(0, 80) }) : t('no text')}{asserting.info.value !== null ? ` · ${t('value: "{value}"', { value: asserting.info.value })}` : ''}
          </div>
          <div className="toolbar">
            <button onClick={() => add({ type: 'assertVisible', target: asserting.target })}>{t('visible')}</button>
            <button onClick={() => add({ type: 'assertHidden', target: asserting.target })}>{t('hidden / absent')}</button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <input className="grow" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder={t('expected text')} aria-label={t('expected text')} />
            <button onClick={() => add({ type: 'assertText', target: asserting.target, op: 'equals', expected })}>{t('text =')}</button>
            <button onClick={() => add({ type: 'assertText', target: asserting.target, op: 'contains', expected })}>{t('contains')}</button>
          </div>
          {asserting.info.value !== null && (
            <div className="row" style={{ gap: 6, marginTop: 6 }}>
              <span className="grow muted">{t('field value: "{value}"', { value: asserting.info.value })}</span>
              <button onClick={() => add({ type: 'assertValue', target: asserting.target, op: 'equals', expected: asserting.info.value ?? '' })}>{t('value =')}</button>
            </div>
          )}
          <button style={{ marginTop: 6 }} onClick={() => setAsserting(null)}>{t('Close')}</button>
        </div>
      )}

      {reqs && (
        <div className="panel" style={{ background: 'var(--bg)' }}>
          <div className="muted">{t('Recent requests of the tab: choose which one must be sent:')}</div>
          {reqs.map((r) => (
            <div key={r.id} className="row" style={{ gap: 6, cursor: 'pointer', padding: '2px 0' }} title={r.url}
                 onClick={() => { let path = r.url; try { path = new URL(r.url).pathname; } catch { /* leave as it is */ } add({ type: 'assertRequest', method: r.method, url: path, status: r.status }); setReqs(null); }}>
              <span className="badge">{r.method}</span><code className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.url.replace(/^https?:\/\//, '')}</code><span className="muted">{r.status}</span>
            </div>
          ))}
          {!reqs.length && <div className="empty">{t('No requests yet: do something on the page.')}</div>}
          <button onClick={() => setReqs(null)}>{t('Close')}</button>
        </div>
      )}
    </div>
  );
}
