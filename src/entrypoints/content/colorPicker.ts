import { formatColor, readableOn, toHex, type RGBA } from '@/shared/color';
import { sendRequest } from '@/shared/messaging';
import { getSettings } from '@/shared/storage';
import { toast } from './toast';
import { t } from '@/shared/i18n/core';

/*
 * The whole overlay UI is built with DOM + CSSOM (element.style.*): style attributes from innerHTML
 * are blocked by a strict page CSP (style-src-attr), CSSOM is not.
 */

const ZOOM = 11;      // pixels per side in the magnifier
const CELL = 11;      // size of one pixel in the magnifier
const LOUPE = ZOOM * CELL;

let active = false;

const css = (el: HTMLElement, s: Partial<CSSStyleDeclaration>) => { Object.assign(el.style, s); return el; };
const div = (s: Partial<CSSStyleDeclaration> = {}) => css(document.createElement('div'), s);

/** data: URL → Blob without network requests (does not depend on the page CSP). */
function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? 'image/png' });
}

export async function startScreenPick(dataUrl: string): Promise<void> {
  if (active) return;
  const bmp = await createImageBitmap(dataUrlToBlob(dataUrl));
  active = true;

  const host = div({ all: 'initial', position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '2147483647', cursor: 'none', overflow: 'hidden' });
  host.setAttribute('data-dev-studio-overlay', '');
  const root = host.attachShadow({ mode: 'closed' });

  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  css(canvas, { display: 'block', width: '100%', height: '100%' });
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);

  const loupeBox = div({ position: 'absolute', width: `${LOUPE}px`, pointerEvents: 'none', boxShadow: '0 4px 18px rgba(0,0,0,.45)', borderRadius: '6px', overflow: 'hidden', border: '2px solid #fff' });
  const loupe = document.createElement('canvas');
  loupe.width = LOUPE;
  loupe.height = LOUPE;
  css(loupe, { display: 'block' });
  const lctx = loupe.getContext('2d')!;
  const label = div({ padding: '3px 6px', font: '12px/1.3 ui-monospace,monospace', textAlign: 'center' });
  loupeBox.append(loupe, label);

  const hint = div({
    position: 'absolute', top: '10px', left: '50%', transform: 'translateX(-50%)', padding: '4px 10px', borderRadius: '6px',
    font: '12px/1.4 system-ui,sans-serif', color: '#fff', background: 'rgba(0,0,0,.75)', pointerEvents: 'none', whiteSpace: 'nowrap',
  });
  hint.textContent = t('Click or Enter: pick · arrows: move by 1 pixel · Esc: cancel');

  root.append(canvas, loupeBox, hint);
  document.documentElement.appendChild(host);

  let cx = Math.round(window.innerWidth / 2);
  let cy = Math.round(window.innerHeight / 2);
  let current: RGBA = { r: 0, g: 0, b: 0, a: 1 };

  const toPx = () => ({
    px: Math.min(bmp.width - 1, Math.max(0, Math.floor((cx * bmp.width) / window.innerWidth))),
    py: Math.min(bmp.height - 1, Math.max(0, Math.floor((cy * bmp.height) / window.innerHeight))),
  });

  function update() {
    const { px, py } = toPx();
    const d = ctx.getImageData(px, py, 1, 1).data;
    current = { r: d[0], g: d[1], b: d[2], a: 1 };

    lctx.imageSmoothingEnabled = false;
    lctx.fillStyle = '#888';
    lctx.fillRect(0, 0, LOUPE, LOUPE);
    const half = (ZOOM - 1) / 2;
    lctx.drawImage(canvas, px - half, py - half, ZOOM, ZOOM, 0, 0, LOUPE, LOUPE);
    lctx.lineWidth = 2;
    lctx.strokeStyle = '#000';
    lctx.strokeRect(half * CELL, half * CELL, CELL, CELL);
    lctx.strokeStyle = '#fff';
    lctx.strokeRect(half * CELL + 2, half * CELL + 2, CELL - 4, CELL - 4);

    const hex = toHex(current, false);
    label.textContent = hex;
    css(label, { background: hex, color: readableOn(current) });

    const w = LOUPE + 4;
    const h = LOUPE + 4 + 24;
    css(loupeBox, {
      left: `${cx + 22 + w > window.innerWidth ? cx - 22 - w : cx + 22}px`,
      top: `${cy + 22 + h > window.innerHeight ? cy - 22 - h : cy + 22}px`,
    });
  }

  async function finish(pick: boolean) {
    for (const [t, fn] of listeners) window.removeEventListener(t, fn, true);
    host.remove();
    bmp.close();
    active = false;
    if (!pick) return;

    const hex = toHex(current, false);
    try { await sendRequest('colors:add', { hex }); } catch { /* the background is unavailable: the color is shown anyway */ }
    const settings = await getSettings();
    if (settings.autoCopyColor) {
      const text = formatColor(current, settings.colorFormat);
      try { await navigator.clipboard.writeText(text); toast(t('Copied: {text}', { text })); return; } catch { /* no clipboard access */ }
    }
    toast(t('Color: {hex}', { hex }));
  }

  const swallow = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const listeners: Array<[string, (e: any) => void]> = [
    ['mousemove', (e: MouseEvent) => { cx = e.clientX; cy = e.clientY; update(); }],
    ['click', (e: MouseEvent) => { swallow(e); cx = e.clientX; cy = e.clientY; update(); finish(true); }],
    ['keydown', (e: KeyboardEvent) => {
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'Escape') { swallow(e); finish(false); }
      else if (e.key === 'Enter') { swallow(e); finish(true); }
      else if (e.key.startsWith('Arrow')) {
        swallow(e);
        if (e.key === 'ArrowLeft') cx -= step;
        if (e.key === 'ArrowRight') cx += step;
        if (e.key === 'ArrowUp') cy -= step;
        if (e.key === 'ArrowDown') cy += step;
        cx = Math.min(window.innerWidth - 1, Math.max(0, cx));
        cy = Math.min(window.innerHeight - 1, Math.max(0, cy));
        update();
      }
    }],
    ['wheel', swallow], ['contextmenu', swallow], ['mousedown', swallow], ['mouseup', swallow],
    ['pointerdown', swallow], ['pointerup', swallow], ['dblclick', swallow],
  ];
  for (const [t, fn] of listeners) window.addEventListener(t, fn, { capture: true, passive: false } as AddEventListenerOptions);

  update();
}
