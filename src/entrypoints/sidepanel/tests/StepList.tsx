import { useEffect, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import { describeStep, STEP_LABEL } from '@/shared/testModel';
import type { CountOp, StepRun, TabContext, TestStep, TestTarget, TextOp } from '@/shared/types';
import { CommitInput } from '@/ui/CommitInput';
import type { Picker } from './usePicker';
import { t } from '@/shared/i18n';

const ICON: Record<string, string> = { pending: '○', running: '◐', passed: '✓', failed: '✗', skipped: '–' };
const COMMON_KEYS = ['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'Control+a', 'Backspace', ' '];
const TEXT_OPS: Array<[TextOp, string]> = [['equals', '='], ['contains', t('contains')], ['regex', 'regex']];

function TargetEditor({ target, onChange, tab, picker }: { target: TestTarget; onChange: (t: TestTarget) => void; tab: TabContext; picker: Picker }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let stale = false;
    sendToTab(tab.tabId, 'forms:check', { selectors: [target.selector] }).then((c) => !stale && setCount(c[0])).catch(() => !stale && setCount(null));
    return () => { stale = true; };
  }, [target.selector, tab.tabId, tab.url]);

  return (
    <div className="field">
      <span>{t('Element (CSS selector)')}</span>
      <div className="row" style={{ gap: 6 }}>
        <CommitInput className="grow" mono value={target.selector} onCommit={(v) => onChange({ ...target, selector: v.trim() })} />
        {count !== null && <span className={`badge ${count === 1 ? 'ok' : 'warn'}`} title={t('How many elements are found on the current page')}>{count}</span>}
        <button title={t('Pick another element on the page')} aria-label={t('Pick another element on the page')} onClick={() => picker.pick((tg) => onChange(tg))}>⌖</button>
      </div>
      {target.text && <div className="muted">{t('text: "{text}"', { text: target.text })}</div>}
      {target.alternatives.length > 0 && (
        <details>
          <summary className="muted">{t('fallback selectors ({n}): tried when the main one finds nothing', { n: target.alternatives.length })}</summary>
          {target.alternatives.map((a) => (
            <div key={a} className="row" style={{ gap: 6, margin: '2px 0' }}>
              <code className="grow" style={{ wordBreak: 'break-all' }}>{a}</code>
              <button onClick={() => onChange({ ...target, selector: a, alternatives: [target.selector, ...target.alternatives.filter((x) => x !== a)] })}>{t('main')}</button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function StepEditor({ step, onChange, tab, picker }: { step: TestStep; onChange: (s: TestStep) => void; tab: TabContext; picker: Picker }) {
  const set = (p: Record<string, unknown>) => onChange({ ...step, ...p } as TestStep);
  const tgt = (s: { target: TestTarget }) => <TargetEditor target={s.target} tab={tab} picker={picker} onChange={(t) => set({ target: t })} />;
  const opSelect = (value: string, opts: Array<[string, string]>, k = 'op') => (
    <select value={value} onChange={(e) => set({ [k]: e.target.value })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  );

  let body: React.ReactNode = null;
  switch (step.type) {
    case 'goto': body = <div className="field"><span>{t('URL ({{variables}} are allowed)')}</span><CommitInput mono value={step.url} onCommit={(v) => set({ url: v })} /></div>; break;
    case 'nav': body = opSelect(step.action, [['back', t('Back')], ['forward', t('Forward')], ['reload', t('Reload')]], 'action'); break;
    case 'click': body = (<>{tgt(step)}
      <div className="row" style={{ gap: 8 }}>
        {opSelect(step.button ?? 'left', [['left', t('left button')], ['right', t('right')], ['middle', t('middle')]], 'button')}
        <label className="field inline"><input type="checkbox" checked={!!step.dbl} onChange={(e) => set({ dbl: e.target.checked })} />{t('double click')}</label>
      </div></>); break;
    case 'fill': case 'select': body = (<>{tgt(step)}
      <div className="field"><span>{step.type === 'fill' ? t('Value ({{email}}, {{random.uuid}} are allowed, see Forms)') : t('Value or text of the option')}</span>
        <CommitInput mono value={step.value} onCommit={(v) => set({ value: v })} /></div></>); break;
    case 'check': body = (<>{tgt(step)}<label className="field inline"><input type="checkbox" checked={step.checked} onChange={(e) => set({ checked: e.target.checked })} />{t('checked')}</label></>); break;
    case 'press': body = (<>
      <div className="field"><span>{t('Key (e.g. Enter, Escape, Control+a)')}</span>
        <CommitInput mono list="test-keys" value={step.key} onCommit={(v) => set({ key: v })} /><datalist id="test-keys">{COMMON_KEYS.map((k) => <option key={k} value={k} />)}</datalist></div>
      {step.target ? <>{tgt(step as { target: TestTarget })}<button onClick={() => set({ target: undefined })}>{t('do not bind to an element')}</button></>
        : <button onClick={() => picker.pick((tg) => set({ target: tg }))}>{t('⌖ bind to an element')}</button>}</>); break;
    case 'scroll': body = (<div className="fields2">
      <div className="field"><span>x</span><input type="number" value={step.x} onChange={(e) => set({ x: Number(e.target.value) })} /></div>
      <div className="field"><span>y</span><input type="number" value={step.y} onChange={(e) => set({ y: Number(e.target.value) })} /></div></div>); break;
    case 'hover': case 'assertVisible': case 'assertHidden': body = tgt(step); break;
    case 'wait': body = <div className="field"><span>{t('Milliseconds')}</span><input type="number" min={0} value={step.ms} onChange={(e) => set({ ms: Math.max(0, Number(e.target.value)) })} /></div>; break;
    case 'assertText': case 'assertValue': body = (<>{tgt(step)}
      <div className="row" style={{ gap: 6 }}>{opSelect(step.op, TEXT_OPS)}<CommitInput className="grow" mono value={step.expected} onCommit={(v) => set({ expected: v })} /></div></>); break;
    case 'assertCount': body = (
      <div className="field"><span>{t('Selector and count')}</span>
        <CommitInput mono value={step.selector} onCommit={(v) => set({ selector: v.trim() })} />
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          {opSelect(step.op, [['equals', '='], ['atLeast', '≥'], ['atMost', '≤']] as Array<[CountOp, string]>)}
          <input type="number" min={0} value={step.expected} onChange={(e) => set({ expected: Number(e.target.value) })} /></div></div>); break;
    case 'assertUrl': case 'assertTitle': body = (
      <div className="row" style={{ gap: 6 }}>{opSelect(step.op, TEXT_OPS)}<CommitInput className="grow" mono value={step.expected} onCommit={(v) => set({ expected: v })} /></div>); break;
    case 'assertRequest': body = (<>
      <div className="row" style={{ gap: 6 }}>
        {opSelect(step.method, ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, m]))}
        <CommitInput className="grow" mono value={step.url} placeholder={t('/api/login or localhost:8081/api/*')} onCommit={(v) => set({ url: v })} />
        <input style={{ width: 70 }} type="number" placeholder={t('status')} aria-label={t('status')} value={step.status ?? ''} onChange={(e) => set({ status: e.target.value ? Number(e.target.value) : undefined })} />
      </div>
      <div className="muted">{t('Searched among the tab requests started after the last action (click, typing, navigation…).')}</div></>); break;
  }

  return (
    <div className="panel" style={{ marginTop: 2 }}>
      <div className="muted" style={{ marginBottom: 4 }}>{t(STEP_LABEL[step.type])}</div>
      {body}
      <div className="fields2" style={{ marginTop: 6 }}>
        <div className="field"><span>{t('Note')}</span><CommitInput value={step.note ?? ''} onCommit={(v) => set({ note: v || undefined })} /></div>
        <div className="field"><span>{t('Timeout, ms (empty = default)')}</span>
          <input type="number" min={0} value={step.timeout ?? ''} onChange={(e) => set({ timeout: e.target.value ? Number(e.target.value) : undefined })} /></div>
      </div>
    </div>
  );
}

export function StepList({ steps, runs, onChange, tab, picker, readOnly }: {
  steps: TestStep[]; runs?: Map<string, StepRun>; onChange: (s: TestStep[]) => void; tab: TabContext; picker: Picker; readOnly?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const highlight = (s: TestStep, on: boolean) => {
    const t = 'target' in s ? s.target : undefined;
    sendToTab(tab.tabId, 'styles:highlight', { selector: on && t ? t.selector : null }).catch(() => {});
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div>
      {steps.map((s, i) => {
        const run = runs?.get(s.id);
        return (
          <div key={s.id}>
            <div className={`step ${run?.status ?? ''}`} style={{ opacity: s.enabled ? 1 : 0.5 }}>
              <span className="muted" style={{ width: 20, textAlign: 'right' }}>{i + 1}</span>
              {!readOnly && <input type="checkbox" checked={s.enabled} title={t('Enable / disable the step')} aria-label={t('Enable / disable the step')} onChange={(e) => onChange(steps.map((x) => (x.id === s.id ? { ...x, enabled: e.target.checked } : x)))} />}
              <span className={`sicon ${run?.status ?? ''}`}>{run ? ICON[run.status] : ''}</span>
              <div className="grow" style={{ minWidth: 0, cursor: readOnly ? 'default' : 'pointer' }}
                   onClick={() => !readOnly && setOpen(open === s.id ? null : s.id)}
                   onMouseEnter={() => highlight(s, true)} onMouseLeave={() => highlight(s, false)}>
                <div style={{ wordBreak: 'break-word' }}>{describeStep(s)}</div>
                {s.note && <div className="muted">{s.note}</div>}
                {run?.error && <div className="error" style={{ margin: '2px 0' }}>{run.error}</div>}
                {run?.used && run.status === 'passed' && run.used.startsWith(t('text')) && <div className="muted">{t('found by {used}', { used: run.used })}</div>}
              </div>
              {run && run.ms > 0 && <span className="muted">{run.ms} {t('ms')}</span>}
              {!readOnly && <>
                <button style={{ padding: '0 6px' }} disabled={i === 0} title={t('Move up')} aria-label={t('Move up')} onClick={() => move(i, -1)}>↑</button>
                <button style={{ padding: '0 6px' }} disabled={i === steps.length - 1} title={t('Move down')} aria-label={t('Move down')} onClick={() => move(i, 1)}>↓</button>
                <button className="danger" style={{ padding: '0 6px' }} title={t('Delete')} aria-label={t('Delete')} onClick={() => onChange(steps.filter((x) => x.id !== s.id))}>✕</button>
              </>}
            </div>
            {open === s.id && !readOnly && (
              <StepEditor step={s} tab={tab} picker={picker} onChange={(ns) => onChange(steps.map((x) => (x.id === s.id ? ns : x)))} />
            )}
          </div>
        );
      })}
      {!steps.length && <div className="empty">{t('No steps')}</div>}
    </div>
  );
}
