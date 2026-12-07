import { describeLabel } from './selector';

type Kind = 'hover' | 'selected' | 'rule';
const COLORS: Record<Kind, { border: string; bg: string }> = {
  hover: { border: '#4f46e5', bg: 'rgba(79,70,229,.18)' },
  selected: { border: '#2563eb', bg: 'rgba(37,99,235,.14)' },
  rule: { border: '#d97706', bg: 'rgba(217,119,6,.18)' },
};

const sets: Record<Kind, Element[]> = { hover: [], selected: [], rule: [] };
let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;
let raf = 0;

function ensureHost(): ShadowRoot | null {
  if (root && host?.isConnected) return root;
  const parent = document.documentElement;
  if (!parent) return null;
  host = document.createElement('div');
  host.setAttribute('data-dev-studio-overlay', '');
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  root = host.attachShadow({ mode: 'closed' });
  parent.appendChild(host);
  return root;
}

const css = (el: HTMLElement, st: Partial<CSSStyleDeclaration>) => { Object.assign(el.style, st); return el; };

/* DOM + CSSOM instead of innerHTML with style="…": style attributes are blocked by a strict page CSP (style-src-attr). */
function render() {
  raf = 0;
  const empty = Object.values(sets).every((l) => l.length === 0);
  if (empty) {
    host?.remove(); host = null; root = null;
    return;
  }
  const r = ensureHost();
  if (!r) return;
  r.replaceChildren();
  (Object.keys(sets) as Kind[]).forEach((kind) => {
    const { border, bg } = COLORS[kind];
    for (const el of sets[kind]) {
      if (!el.isConnected) continue;
      const b = el.getBoundingClientRect();
      r.appendChild(css(document.createElement('div'), {
        position: 'fixed', left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`,
        border: `1px solid ${border}`, background: bg, boxSizing: 'border-box',
      }));
      if (kind !== 'rule') {
        const tag = css(document.createElement('div'), {
          position: 'fixed', left: `${Math.max(0, b.left)}px`, top: `${b.top > 22 ? b.top - 20 : b.bottom + 2}px`,
          padding: '1px 6px', font: '11px/16px ui-monospace,monospace', color: '#fff', background: border,
          borderRadius: '3px', whiteSpace: 'nowrap',
        });
        tag.textContent = `${describeLabel(el)}  ${Math.round(b.width)}×${Math.round(b.height)}`;
        r.appendChild(tag);
      }
    }
  });
}

const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };
let listening = false;

export function setBoxes(kind: Kind, els: Element[]) {
  sets[kind] = els;
  const any = Object.values(sets).some((l) => l.length > 0);
  if (any && !listening) {
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    listening = true;
  } else if (!any && listening) {
    window.removeEventListener('scroll', schedule, true);
    window.removeEventListener('resize', schedule);
    listening = false;
  }
  schedule();
}
