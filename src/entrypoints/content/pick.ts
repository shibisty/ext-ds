import { setBoxes } from './overlay';

let selected: Element | null = null;

export function getSelected(): Element | null {
  if (selected && !selected.isConnected) selected = null;
  return selected;
}

export function setSelected(el: Element | null) {
  selected = el;
  setBoxes('selected', el ? [el] : []);
}

export interface PickOptions {
  /** Turns the element under the cursor into the pick target; null means "cannot click here" (the click is ignored). */
  resolve?: (el: Element) => Element | null;
  /** Called on a pick (element) or on Esc (null). */
  onDone: (el: Element | null) => void;
}

let opts: PickOptions | null = null;

/** Is an element being picked right now (the recorder must not record clicks meanwhile)? */
export const isPicking = () => opts !== null;

const EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu', 'auxclick'] as const;
const swallow = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };

function targetAt(e: MouseEvent): Element | null {
  const raw = document.elementFromPoint(e.clientX, e.clientY);
  if (!raw || raw.hasAttribute('data-dev-studio-overlay')) return null;
  return opts?.resolve ? opts.resolve(raw) : raw;
}

const onMove = (e: MouseEvent) => {
  const el = targetAt(e);
  setBoxes('hover', el ? [el] : []);
};
function onClick(e: MouseEvent) {
  swallow(e);
  const el = targetAt(e);
  if (!el) return; // clicked on an unsuitable element: keep picking
  const done = opts?.onDone;
  stopPicking();
  done?.(el);
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  swallow(e);
  const done = opts?.onDone;
  stopPicking();
  done?.(null);
}

export function startPicking(options: PickOptions) {
  if (opts) stopPicking();
  opts = options;
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKey, true);
  for (const t of EVENTS) window.addEventListener(t, swallow, true);
  document.documentElement.style.setProperty('cursor', 'crosshair', 'important');
}

export function stopPicking() {
  if (!opts) return;
  opts = null;
  window.removeEventListener('mousemove', onMove, true);
  window.removeEventListener('click', onClick, true);
  window.removeEventListener('keydown', onKey, true);
  for (const t of EVENTS) window.removeEventListener(t, swallow, true);
  document.documentElement.style.removeProperty('cursor');
  setBoxes('hover', []);
}
