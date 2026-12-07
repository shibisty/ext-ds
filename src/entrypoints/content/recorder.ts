import { sendRequest } from '@/shared/messaging';
import { newStep, type StepBody } from '@/shared/testModel';
import type { TestStep } from '@/shared/types';
import { isPicking } from './pick';
import { buildTarget } from './targets';

/*
 * Recording of user actions. All listeners are in the capture phase on window, and only real
 * (isTrusted) events are recorded: what playback steps generate programmatically is not recorded.
 */

const TEXT_INPUT = /^(text|email|password|search|tel|url|number|date|time|datetime-local|month|week|color|range|)$/;
const BUTTON_INPUT = /^(button|submit|reset|image)$/;
const INTERACTIVE = 'a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=menuitem],[role=tab],[role=checkbox],[role=switch],[role=option],[onclick],[tabindex]:not([tabindex="-1"])';

let active = false;
let badge: HTMLElement | null = null;
let pending: { el: Element; timer: ReturnType<typeof setTimeout> } | null = null;
let scrollTimer: ReturnType<typeof setTimeout> | undefined;
let lastEnterAt = 0;

const isOurs = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-dev-studio-overlay]');
const isTextField = (el: Element) =>
  el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT_INPUT.test((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable;

function emit(body: StepBody) {
  const step: TestStep = newStep(body);
  sendRequest('tests:step', { step }).catch(() => {});
}

function flushFill() {
  if (!pending) return;
  clearTimeout(pending.timer);
  const el = pending.el;
  pending = null;
  if (!el.isConnected) return;
  const isPassword = el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'password';
  const value = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? (el as HTMLInputElement).value : el.textContent ?? '';
  // Passwords never get into a scenario: a forms profile variable is substituted.
  emit({ type: 'fill', target: buildTarget(el), value: isPassword ? '{{password}}' : value });
}

/** The nearest "real" element for a click; null: the click need not be recorded (input/change will describe it). */
function clickTarget(raw: Element): Element | null {
  const el = raw.closest(INTERACTIVE) ?? raw;
  if (el.tagName === 'LABEL') return (el as HTMLLabelElement).control ? null : el;
  if (el.tagName === 'INPUT') {
    const t = (el as HTMLInputElement).type;
    if (BUTTON_INPUT.test(t)) return el;
    return null; // text, checkbox, radio… are recorded as fill / check
  }
  if (el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return null;
  return el;
}

const onClick = (e: MouseEvent) => {
  if (!e.isTrusted || isPicking() || isOurs(e.target) || !(e.target instanceof Element)) return;
  flushFill();
  if (e.detail === 0 && Date.now() - lastEnterAt < 200) return; // a click produced by Enter in a field (implicit form submission)
  const el = clickTarget(e.target);
  if (el) emit({ type: 'click', target: buildTarget(el) });
};
const onDblClick = (e: MouseEvent) => {
  if (!e.isTrusted || isPicking() || isOurs(e.target) || !(e.target instanceof Element)) return;
  const el = clickTarget(e.target);
  if (el) emit({ type: 'click', target: buildTarget(el), dbl: true });
};
const onContext = (e: MouseEvent) => {
  if (!e.isTrusted || isPicking() || isOurs(e.target) || !(e.target instanceof Element)) return;
  flushFill();
  const el = e.target.closest(INTERACTIVE) ?? e.target;
  emit({ type: 'click', target: buildTarget(el), button: 'right' });
};
const onAux = (e: MouseEvent) => {
  if (!e.isTrusted || e.button !== 1 || isPicking() || !(e.target instanceof Element)) return;
  emit({ type: 'click', target: buildTarget(e.target.closest(INTERACTIVE) ?? e.target), button: 'middle' });
};

const onInput = (e: Event) => {
  const el = e.target;
  if (!e.isTrusted || isPicking() || !(el instanceof Element) || !isTextField(el)) return;
  if (pending && pending.el !== el) flushFill();
  if (pending) clearTimeout(pending.timer);
  pending = { el, timer: setTimeout(flushFill, 600) };
};

const onChange = (e: Event) => {
  const el = e.target;
  if (!e.isTrusted || isPicking() || !(el instanceof Element)) return;
  if (el.tagName === 'SELECT') {
    flushFill();
    emit({ type: 'select', target: buildTarget(el), value: (el as HTMLSelectElement).value });
  } else if (el.tagName === 'INPUT' && /^(checkbox|radio)$/.test((el as HTMLInputElement).type)) {
    flushFill();
    emit({ type: 'check', target: buildTarget(el), checked: (el as HTMLInputElement).checked });
  }
};

const onKey = (e: KeyboardEvent) => {
  if (!e.isTrusted || isPicking() || e.isComposing || isOurs(e.target) || !(e.target instanceof Element)) return;
  const t = e.target;
  const field = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t as HTMLElement).isContentEditable;
  if (e.key === 'Enter' && t.tagName === 'INPUT' && !BUTTON_INPUT.test((t as HTMLInputElement).type) && !e.ctrlKey && !e.metaKey) {
    flushFill();
    lastEnterAt = Date.now();
    emit({ type: 'press', key: 'Enter', target: buildTarget(t) });
  } else if (e.key === 'Escape') {
    flushFill();
    emit({ type: 'press', key: 'Escape' });
  } else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && !field) {
    emit({ type: 'press', key: e.key });
  }
};

const onScroll = (e: Event) => {
  if (e.target !== document) return;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => emit({ type: 'scroll', x: Math.round(window.scrollX), y: Math.round(window.scrollY) }), 350);
};

const onHide = () => flushFill();

const LISTENERS: Array<[string, (e: any) => void]> = [
  ['click', onClick], ['dblclick', onDblClick], ['contextmenu', onContext], ['auxclick', onAux],
  ['input', onInput], ['change', onChange], ['keydown', onKey], ['scroll', onScroll],
  ['pagehide', onHide], ['beforeunload', onHide],
];

function showBadge() {
  badge = document.createElement('div');
  Object.assign(badge.style, { all: 'initial', position: 'fixed', top: '8px', right: '8px', zIndex: '2147483647', pointerEvents: 'none' });
  badge.setAttribute('data-dev-studio-overlay', '');
  const root = badge.attachShadow({ mode: 'closed' });
  const pill = document.createElement('div');
  Object.assign(pill.style, { padding: '3px 9px', font: '600 12px/1.4 system-ui,sans-serif', color: '#fff', background: '#dc2626', borderRadius: '999px', boxShadow: '0 2px 8px rgba(0,0,0,.3)' });
  pill.textContent = '● REC';
  root.appendChild(pill);
  (document.documentElement ?? document).appendChild(badge);
}

export function setRecording(on: boolean) {
  if (on === active) return;
  active = on;
  if (on) {
    for (const [t, fn] of LISTENERS) window.addEventListener(t, fn, true);
    if (document.documentElement) showBadge(); else document.addEventListener('DOMContentLoaded', showBadge, { once: true });
  } else {
    flushFill();
    clearTimeout(scrollTimer);
    for (const [t, fn] of LISTENERS) window.removeEventListener(t, fn, true);
    badge?.remove();
    badge = null;
  }
}

/** After every page load ask the background whether this tab is being recorded. */
export async function initRecorder() {
  try {
    const { recording } = await sendRequest('tests:record:state');
    if (recording) setRecording(true);
  } catch { /* the background is unavailable */ }
}
