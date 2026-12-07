import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onEvent, sendRequest } from '@/shared/messaging';
import { getForms, getSettings, testsItem, updateSettings } from '@/shared/storage';
import { describeStep, normalizeScenario } from '@/shared/testModel';
import { runScenario } from '@/shared/testRunner';
import type { RunResult, StepRun, TabContext, TestDraft, TestScenario, TestStep } from '@/shared/types';
import { CommitInput } from '@/ui/CommitInput';
import { downloadJson, pickJson } from '@/ui/files';
import { useLoader } from '@/ui/hooks';
import { AddStep } from './AddStep';
import { createRunEnv } from './env';
import { ExportPanel } from './ExportPanel';
import { StepList } from './StepList';
import { usePicker } from './usePicker';
import { getLang, t } from '@/shared/i18n';

const SPEEDS: Array<[number, string]> = [[0, t('no pauses')], [300, t('{n} s', { n: '0.3' })], [1000, t('{n} s', { n: 1 })], [2000, t('{n} s', { n: 2 })]];

export function TestsSection({ tab }: { tab: TabContext | null }) {
  const [scenarios, setScenarios] = useState<TestScenario[]>([]);
  const ref = useRef<TestScenario[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [recName, setRecName] = useState('');
  const [showExport, setShowExport] = useState(false);

  const [run, setRun] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<{ aborted: boolean } | null>(null);
  const [stepDelay, setStepDelay] = useState(0);
  const [timeout, setTimeoutMs] = useState(5000);
  const [stopOnFail, setStopOnFail] = useState(true);

  const picker = usePicker(tab);
  const draft = useLoader(() => sendRequest('tests:draft:get'), []);
  useEffect(() => onEvent('tests:draft', () => draft.reload()), []);
  useEffect(() => () => { picker.cancel(); }, [tab?.tabId]);

  useEffect(() => {
    let alive = true;
    testsItem.getValue().then((v) => { if (alive) { ref.current = v; setScenarios(v); } });
    const off = testsItem.watch((v) => { if (alive && JSON.stringify(v) !== JSON.stringify(ref.current)) { ref.current = v ?? []; setScenarios(v ?? []); } });
    return () => { alive = false; off(); };
  }, []);

  const save = useCallback((fn: (l: TestScenario[]) => TestScenario[]) => {
    const next = fn(ref.current);
    ref.current = next;
    setScenarios(next);
    testsItem.setValue(next).catch(() => {});
  }, []);

  const selected = scenarios.find((s) => s.id === selectedId) ?? scenarios[scenarios.length - 1] ?? null;
  const patch = (p: Partial<TestScenario>) => selected && save((l) => l.map((s) => (s.id === selected.id ? { ...s, ...p } : s)));
  const runs = useMemo(() => new Map<string, StepRun>((run?.steps ?? []).map((s) => [s.stepId, s])), [run]);

  const recording: TestDraft | null = draft.data ?? null;
  const wrongTab = !!recording && !!tab && recording.tabId !== tab.tabId;

  /* ---------- recording ---------- */
  const startRecord = async () => {
    if (!tab) return;
    setMsg(null);
    try { await sendRequest('tests:record:start', { tabId: tab.tabId, name: recName }); setRecName(''); draft.reload(); }
    catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };
  const stopRecord = async () => {
    try {
      const s = await sendRequest('tests:record:stop');
      draft.reload();
      if (s) { setSelectedId(s.id); setRun(null); setMsg({ type: 'info', text: t('Saved: "{name}", steps: {n}', { name: s.name, n: s.steps.length }) }); }
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };
  const cancelRecord = async () => {
    if (!confirm(t('Cancel the recording? The recorded steps will be lost.'))) return;
    await sendRequest('tests:record:cancel');
    draft.reload();
  };

  /** A new step: while recording it goes into the recording, otherwise to the end of the selected scenario. */
  const addStep = async (step: TestStep) => {
    if (recording) await sendRequest('tests:step', { step }).catch((e) => setMsg({ type: 'error', text: e.message }));
    else if (selected) patch({ steps: [...selected.steps, step] });
  };

  /* ---------- run ---------- */
  const runNow = async () => {
    if (!selected || !tab) return;
    const abort = { aborted: false };
    abortRef.current = abort;
    setRunning(true);
    setRun(null);
    setMsg(null);
    // The request log must not be cleared on navigation between pages, otherwise "request sent" assertions lose requests.
    const prev = await getSettings();
    await updateSettings({ preserveLog: true });
    const env = createRunEnv(tab, abort);
    try {
      const forms = await getForms();
      const profile = forms.profiles.find((p) => p.id === forms.activeProfileId) ?? forms.profiles[0];
      const vars = Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value]));
      const snapshot: TestScenario = JSON.parse(JSON.stringify(selected));
      const result = await runScenario(snapshot, env, { vars, rng: Math.random, stepDelay, defaultTimeout: timeout, stopOnFail }, setRun);
      setRun(result);
      const failed = result.failedStepId ? snapshot.steps.find((s) => s.id === result.failedStepId) : undefined;
      save((l) => l.map((s) => (s.id === selected.id
        ? { ...s, lastRun: { status: result.status, at: result.startedAt, durationMs: result.durationMs, failedStep: failed ? describeStep(failed) : undefined } }
        : s)));
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message ?? String(e) });
    } finally {
      env.dispose();
      await updateSettings({ preserveLog: prev.preserveLog });
      setRunning(false);
      abortRef.current = null;
    }
  };

  /* ---------- scenarios ---------- */
  const importScenario = async () => {
    try {
      const json = await pickJson();
      if (json === null) return;
      const res = normalizeScenario(json);
      if (!res) throw new Error(t('The file does not look like a scenario (an object with a steps array is required)'));
      save((l) => [...l, res.scenario]);
      setSelectedId(res.scenario.id);
      setMsg({ type: res.skipped ? 'error' : 'info', text: `${t('Steps imported: {n}', { n: res.scenario.steps.length })}${res.skipped ? `, ${t('invalid ones dropped: {n}', { n: res.skipped })}` : ''}` });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };
  const duplicate = () => {
    if (!selected) return;
    const copy: TestScenario = { ...JSON.parse(JSON.stringify(selected)), id: crypto.randomUUID(), name: `${selected.name} ${t('(copy)')}`, createdAt: Date.now(), lastRun: undefined };
    copy.steps = copy.steps.map((s: TestStep) => ({ ...s, id: crypto.randomUUID() }));
    save((l) => [...l, copy]);
    setSelectedId(copy.id);
  };
  const remove = () => {
    if (!selected || !confirm(t('Delete the test "{name}"?', { name: selected.name }))) return;
    save((l) => l.filter((s) => s.id !== selected.id));
    setSelectedId(null);
    setRun(null);
  };
  const emptyScenario = () => {
    const s: TestScenario = { id: crypto.randomUUID(), name: t('New test'), startUrl: tab?.url ?? '', createdAt: Date.now(), steps: [] };
    save((l) => [...l, s]);
    setSelectedId(s.id);
  };

  const varsForExport = useMemo(() => ({} as Record<string, string>), []);
  const [exportVars, setExportVars] = useState(varsForExport);
  const openExport = async () => {
    const forms = await getForms();
    const profile = forms.profiles.find((p) => p.id === forms.activeProfileId) ?? forms.profiles[0];
    setExportVars(Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value])));
    setShowExport(true);
  };

  if (!tab) return <div className="empty">{t('No active tab')}</div>;

  /* ---------- recording in progress ---------- */
  if (recording) {
    return (
      <div>
        <div className="panel rec" style={{ marginTop: 0 }}>
          <div className="row" style={{ gap: 8 }}>
            <strong style={{ color: 'var(--err)' }}>{t('● Recording')}</strong>
            <span className="grow">{recording.name}</span>
            <span className="badge">{t('steps: {n}', { n: recording.steps.length })}</span>
          </div>
          <div className="muted" style={{ margin: '4px 0 8px' }}>
            {t('Work on the page (tab #{id}): clicks, typing, list selection, checkboxes, Enter and scrolling are recorded automatically. Passwords are not saved:', { id: recording.tabId })} <code>{'{{password}}'}</code> {t('from the forms profile is substituted.')}
          </div>
          {wrongTab && <div style={{ color: 'var(--warn)', marginBottom: 6 }}>{t('Another tab is open now: assertions can be added only in the recorded tab.')}</div>}
          <div className="toolbar">
            <button className="primary" onClick={stopRecord}>{t('⏹ Finish and save')}</button>
            <button className="danger" onClick={cancelRecord}>{t('Cancel')}</button>
          </div>
        </div>
        {msg && <div className={msg.type}>{msg.text}</div>}
        {!wrongTab && <AddStep tab={tab} picker={picker} onAdd={addStep} />}
        <StepList steps={recording.steps} onChange={() => {}} tab={tab} picker={picker} readOnly />
      </div>
    );
  }

  /* ---------- normal mode ---------- */
  const doneCount = run?.steps.filter((s) => s.status === 'passed').length ?? 0;
  return (
    <div>
      <div className="toolbar">
        <input className="grow" placeholder={t('Name of the new test (optional)')} aria-label={t('Name of the new test (optional)')} value={recName} onChange={(e) => setRecName(e.target.value)} />
        <button className="primary" disabled={!tab.injectable || running} onClick={startRecord} title={tab.injectable ? '' : t('Recording is available on http(s) pages only')}>{t('● Record')}</button>
      </div>
      <div className="toolbar">
        <select className="grow" value={selected?.id ?? ''} disabled={running} onChange={(e) => { setSelectedId(e.target.value); setRun(null); setShowExport(false); }}>
          {!scenarios.length && <option value="">{t('— no tests —')}</option>}
          {scenarios.map((s) => <option key={s.id} value={s.id}>{s.lastRun ? (s.lastRun.status === 'passed' ? '✓ ' : '✗ ') : ''}{s.name} ({s.steps.length})</option>)}
        </select>
        <button onClick={emptyScenario} disabled={running}>{t('+ Empty')}</button>
        <button onClick={importScenario} disabled={running}>{t('Import')}</button>
      </div>
      {msg && <div className={msg.type}>{msg.text}</div>}
      {!scenarios.length && <div className="empty">{t('Press "● Record", go through the scenario on the page and finish the recording.')}</div>}

      {selected && (
        <>
          <div className="field"><span>{t('Title')}</span><CommitInput value={selected.name} onCommit={(v) => v.trim() && patch({ name: v.trim() })} /></div>
          <div className="field"><span>{t('Start URL (used by the first "Go to" step)')}</span><CommitInput mono value={selected.startUrl} onCommit={(v) => patch({ startUrl: v.trim() })} /></div>

          <div className="panel">
            <div className="toolbar" style={{ marginBottom: 6 }}>
              {running
                ? <button className="danger" onClick={() => { if (abortRef.current) abortRef.current.aborted = true; }}>{t('⏹ Stop')}</button>
                : <button className="primary" disabled={!tab.injectable || !selected.steps.some((s) => s.enabled)} onClick={runNow}>{t('▶ Run in this tab')}</button>}
              <select value={stepDelay} disabled={running} onChange={(e) => setStepDelay(Number(e.target.value))} title={t('Pause between steps: handy for following with your eyes')} aria-label={t('Pause between steps: handy for following with your eyes')}>
                {SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label className="field inline" title={t('How long to wait for an element or condition before the step counts as failed')}>
                {t('wait')} <input type="number" min={100} step={500} style={{ width: 70 }} value={timeout} disabled={running} onChange={(e) => setTimeoutMs(Math.max(100, Number(e.target.value)))} /> {t('ms')}
              </label>
              <label className="field inline"><input type="checkbox" checked={stopOnFail} disabled={running} onChange={(e) => setStopOnFail(e.target.checked)} />{t('stop on failure')}</label>
            </div>

            {run && (
              <div>
                <span className={`badge ${run.status === 'passed' ? 'ok' : 'warn'}`}>
                  {running ? t('running…') : run.status === 'passed' ? t('✓ passed') : run.status === 'aborted' ? t('stopped') : t('✗ failed')}
                </span>{' '}
                <span className="muted">{t('{done}/{total} steps', { done: doneCount, total: run.steps.length })}{!running ? ` · ${t('{n} s', { n: (run.durationMs / 1000).toFixed(1) })}` : ''}</span>
                {!running && run.screenshot && (
                  <details style={{ marginTop: 6 }}>
                    <summary className="muted">{t('screenshot at the moment of failure')}</summary>
                    <img src={run.screenshot} alt={t('screenshot at the moment of failure')} style={{ maxWidth: '100%', border: '1px solid var(--border)', borderRadius: 6 }} />
                  </details>
                )}
              </div>
            )}
            {!run && selected.lastRun && (
              <div className="muted">{t('Last run:')} {selected.lastRun.status === 'passed' ? t('✓ passed') : selected.lastRun.status === 'aborted' ? t('stopped') : `${t('✗ failed')}${selected.lastRun.failedStep ? ` ${t('at "{step}"', { step: selected.lastRun.failedStep })}` : ''}`} · {new Date(selected.lastRun.at).toLocaleString(getLang())}</div>
            )}
          </div>

          <StepList steps={selected.steps} runs={runs} onChange={(steps) => patch({ steps })} tab={tab} picker={picker} readOnly={running} />
          {!running && <AddStep tab={tab} picker={picker} onAdd={addStep} />}

          <div className="toolbar">
            <button onClick={openExport}>{t('Export to Playwright')}</button>
            <button onClick={() => downloadJson(`${selected.name}.test.json`, selected)}>JSON</button>
            <button onClick={duplicate} disabled={running}>{t('Duplicate')}</button>
            <button className="danger" onClick={remove} disabled={running}>{t('Delete')}</button>
          </div>
          {showExport && <ExportPanel scenario={selected} vars={exportVars} onClose={() => setShowExport(false)} />}
          <div className="muted">
            {t('Playback simulates input programmatically: keys without a default action (except Enter, Tab, Space) and drag-and-drop are not supported.')}{' '}
            {t('Steps wait for the element (visible, not covered, not moving) and repeat assertions until the timeout.')}
          </div>
        </>
      )}
    </div>
  );
}
