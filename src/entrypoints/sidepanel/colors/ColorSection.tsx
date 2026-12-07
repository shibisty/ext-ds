import { useEffect, useMemo, useRef, useState } from 'react';
import { contrastRatio, formatColor, parseColor, toHex, wcag, type RGBA } from '@/shared/color';
import { onEvent, sendRequest } from '@/shared/messaging';
import { getSettings } from '@/shared/storage';
import type { TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { downloadJson, downloadText } from '@/ui/files';
import { useHostAccess } from '@/ui/useHostAccess';
import { t } from '@/shared/i18n';

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const CHECKER = 'repeating-conic-gradient(#bbb 0% 25%, #fff 0% 50%) 0 0 / 12px 12px';

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1000); } catch { /* the clipboard is unavailable */ }
    }}>{done ? '✓' : label ?? t('copy')}</button>
  );
}

export function ColorSection({ tab }: { tab: TabContext | null }) {
  const [input, setInput] = useState('#4f46e5');
  const [bgInput, setBgInput] = useState('#ffffff');
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const history = useLoader(() => sendRequest('colors:list'), []);
  const access = useHostAccess();
  const prevFirst = useRef<string | undefined>(undefined);

  useEffect(() => onEvent('colors:changed', () => history.reload()), []);

  // A new color in the history (picked with the eyedropper, including by the shortcut or from the popup) becomes the current one.
  useEffect(() => {
    const first = history.data?.[0]?.hex;
    if (first && first !== prevFirst.current) setInput(first);
    if (history.data) prevFirst.current = first ?? '';
  }, [history.data]);

  const color = useMemo(() => parseColor(input), [input]);
  const bg = useMemo(() => parseColor(bgInput) ?? WHITE, [bgInput]);
  const hexOpaque = color ? toHex(color, false) : null;
  const inHistory = !!hexOpaque && !!history.data?.some((c) => c.hex === hexOpaque);

  const remember = async (c: RGBA) => { await sendRequest('colors:add', { hex: toHex(c, false) }); };

  async function copyAuto(c: RGBA) {
    const s = await getSettings();
    if (s.autoCopyColor) try { await navigator.clipboard.writeText(formatColor(c, s.colorFormat)); } catch { /* no user gesture */ }
  }

  async function pickViaTab() {
    if (!tab) return;
    const res = await sendRequest('colors:pickOnPage', { tabId: tab.tabId });
    setMsg(res.ok ? { type: 'info', text: t('Pick a color on the page') } : { type: 'error', text: res.error ?? t('Could not start the eyedropper') });
  }

  async function pipette() {
    setMsg(null);
    const ED = (window as any).EyeDropper;
    if (!ED) return pickViaTab(); // Firefox
    try {
      const r = await new ED().open(); // from the side panel: unlike the popup it does not close when it loses focus
      const c = parseColor(r.sRGBHex);
      if (c) { setInput(toHex(c, false)); await remember(c); await copyAuto(c); }
    } catch (e: any) {
      if (e?.name === 'AbortError') return; // the user cancelled
      await pickViaTab();                   // EyeDropper is unavailable in this context: use a tab screenshot
    }
  }

  const rows: Array<[string, string]> = color
    ? [['HEX', formatColor(color, 'hex')], ['RGB', formatColor(color, 'rgb')], ['HSL', formatColor(color, 'hsl')]]
    : [];

  const ratio = color ? contrastRatio(color, bg) : 0;
  const w = wcag(ratio);
  const badge = (ok: boolean, text: string) => <span className={`badge ${ok ? 'ok' : 'warn'}`}>{ok ? '✓' : '✗'} {text}</span>;

  const cssVars = (history.data ?? []).map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n');

  return (
    <div>
      <div className="toolbar">
        <button className="primary" onClick={pipette}>{t('⌖ Eyedropper')}</button>
        <button onClick={pickViaTab} disabled={!tab?.injectable} title={t('Freeze the tab and pick a pixel on a screenshot (works everywhere, has a magnifier and arrow-key selection)')}>{t('Tab screenshot')}</button>
      </div>
      {access.ok === false && (
        <div className="panel" style={{ marginTop: 0, marginBottom: 8 }}>
          {t('A tab screenshot needs access to sites.')} <button onClick={access.request}>{t('Allow')}</button>
        </div>
      )}
      {msg && <div className={msg.type}>{msg.text}</div>}

      <div style={{ position: 'relative', height: 72, borderRadius: 8, border: '1px solid var(--border)', background: CHECKER, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: color ? formatColor(color, 'rgb') : 'transparent' }} />
        <label title={t('Choose a color by hand')} style={{ position: 'absolute', right: 6, bottom: 6, cursor: 'pointer' }}>
          <input type="color" value={color ? toHex(color, false) : '#000000'} onChange={(e) => setInput(e.target.value)}
                 style={{ width: 32, height: 24, padding: 0, border: 0, background: 'none' }} />
        </label>
      </div>

      <div className="toolbar" style={{ marginTop: 8 }}>
        <input className="grow" style={color ? undefined : { borderColor: 'var(--err)' }} value={input} spellCheck={false}
               placeholder="#hex, rgb(), hsl()" onChange={(e) => setInput(e.target.value)} />
        <button disabled={!color || inHistory} onClick={() => color && remember(color)}>{t('To history')}</button>
      </div>
      {!color && <div className="error">{t('Could not parse the color (#hex, rgb(), hsl() are supported, with transparency).')}</div>}

      {color && (
        <>
          <table className="props"><tbody>
            {rows.map(([name, val]) => (
              <tr key={name}>
                <td className="pname" style={{ width: 44 }}>{name}</td>
                <td><code>{val}</code></td>
                <td className="pact" style={{ width: 90 }}><CopyButton text={val} /></td>
              </tr>
            ))}
          </tbody></table>
          <label className="field inline" style={{ marginTop: 6 }}>
            <span className="muted" style={{ minWidth: 70 }}>{t('Opacity')}</span>
            <input type="range" min={0} max={1} step={0.01} value={color.a} style={{ flex: 1 }}
                   onChange={(e) => setInput(formatColor({ ...color, a: Number(e.target.value) }, 'hex'))} />
            <span className="muted" style={{ width: 36 }}>{Math.round(color.a * 100)}%</span>
          </label>
        </>
      )}

      <h4 style={{ margin: '14px 0 6px' }}>{t('History')} {history.data ? `(${history.data.length})` : ''}</h4>
      <div className="swatches">
        {history.data?.map((c) => (
          <button key={c.hex} className={`sw ${c.hex === hexOpaque ? 'sel' : ''}`} style={{ background: c.hex }} title={c.hex} onClick={() => setInput(c.hex)} />
        ))}
        {history.data && !history.data.length && <div className="muted">{t('Empty so far: pick a color with the eyedropper.')}</div>}
      </div>
      <div className="toolbar" style={{ marginTop: 8 }}>
        <button disabled={!inHistory} onClick={() => hexOpaque && sendRequest('colors:remove', { hex: hexOpaque })}>{t('Delete selected')}</button>
        <button className="danger" disabled={!history.data?.length} onClick={() => confirm(t('Clear the color history?')) && sendRequest('colors:clear')}>{t('Clear')}</button>
        <button disabled={!cssVars} onClick={() => downloadText('colors.css', `:root {\n${cssVars}\n}\n`, 'text/css')}>CSS</button>
        <button disabled={!history.data?.length} onClick={() => downloadJson('colors.json', history.data)}>JSON</button>
      </div>

      {color && (
        <div className="panel">
          <strong>{t('Text contrast')}</strong>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <span className="muted">{t('background:')}</span>
            <input style={{ width: 100 }} value={bgInput} spellCheck={false} onChange={(e) => setBgInput(e.target.value)} />
            <button onClick={() => setBgInput('#ffffff')}>{t('white')}</button>
            <button onClick={() => setBgInput('#000000')}>{t('black')}</button>
            {history.data?.[1] && <button onClick={() => setBgInput(history.data![1].hex)} title={t('The previous color from the history')}>{t('previous')}</button>}
          </div>
          <div style={{ padding: 12, borderRadius: 6, background: formatColor(bg, 'rgb'), color: formatColor(color, 'rgb'), border: '1px solid var(--border)' }}>
            <span style={{ fontSize: 24, fontWeight: 700 }}>Aa</span> <span>{t('A sample of regular text')}</span>
          </div>
          <div style={{ margin: '8px 0 4px' }}><strong>{ratio.toFixed(2)}</strong> : 1</div>
          <div className="toolbar">
            {badge(w.aaNormal, t('AA text'))}{badge(w.aaLarge, t('AA large'))}{badge(w.aaaNormal, t('AAA text'))}{badge(w.aaaLarge, t('AAA large'))}
          </div>
          {color.a < 1 && <div className="muted">{t('The color transparency is taken into account (blended with the background).')}</div>}
        </div>
      )}
      <div className="muted" style={{ marginTop: 10 }}>{t('Eyedropper shortcut: Alt+Shift+C (changed in the browser extension settings).')}</div>
    </div>
  );
}
