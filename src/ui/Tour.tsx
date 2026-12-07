import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@/shared/i18n';

export interface TourStep {
  /** CSS selector of the highlighted part; when it is missing the card is centered. */
  target: string;
  title: string;
  text: string;
  /** Prepares the screen for the step (e.g. switches a section). */
  before?: () => void;
}

interface Box { top: number; left: number; width: number; height: number }

const PAD = 4;
const GAP = 10;

/**
 * A short guided tour: a "hole" with a dark shadow around one part of the screen and a card next to it.
 * Keyboard: → next, ← back, Esc leaves; Tab stays inside the card. The rest of the page cannot be clicked meanwhile.
 * Rendered into <body> so that its coordinates are plain viewport pixels regardless of the UI zoom.
 */
export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: (finished: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 8, left: 8 });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;

  const measure = useCallback(() => {
    const el = document.querySelector(step.target);
    const r = el?.getBoundingClientRect();
    setBox(r && r.width > 0 && r.height > 0
      ? { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
      : null);
  }, [step]);

  useLayoutEffect(() => {
    step.before?.();
    document.querySelector(step.target)?.scrollIntoView({ block: 'nearest' });
    // The step may have re-rendered the screen: measure after the next paint as well.
    measure();
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure]);

  // Card position: below the highlighted part if it fits, otherwise above it, otherwise over the bottom edge.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!box) { setPos({ top: Math.max(8, (vh - ch) / 2), left: Math.max(8, (vw - cw) / 2) }); return; }
    const below = box.top + box.height + GAP;
    const above = box.top - GAP - ch;
    const top = below + ch <= vh - 8 ? below : above >= 8 ? above : Math.max(8, vh - ch - 8);
    const left = Math.min(Math.max(8, box.left), Math.max(8, vw - cw - 8));
    setPos({ top, left });
  }, [box, index]);

  useEffect(() => { nextRef.current?.focus(); }, [index]);

  const go = useCallback((d: number) => {
    setIndex((i) => Math.min(steps.length - 1, Math.max(0, i + d)));
  }, [steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(false); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); if (last) onClose(true); else go(1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); return; }
      if (e.key === 'Tab') {
        // Keep the focus inside the card.
        const items = Array.from(cardRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []);
        if (!items.length) return;
        const at = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go, last, onClose]);

  return createPortal(
    <>
      <div className="tour-block" />
      {box
        ? <div className="tour-hole" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
        : <div className="tour-hole" style={{ top: -10, left: -10, width: 0, height: 0 }} />}
      <div ref={cardRef} className="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" style={pos} data-tour-step={index + 1}>
        <div className="tour-count">{t('Step {n} of {total}', { n: index + 1, total: steps.length })}</div>
        <h3 id="tour-title">{step.title}</h3>
        <p id="tour-text" aria-live="polite">{step.text}</p>
        <div className="row">
          <button onClick={() => onClose(false)}>{t('Skip')}</button>
          <span className="grow" />
          <button disabled={index === 0} onClick={() => go(-1)}>{t('← Back')}</button>
          <button ref={nextRef} className="primary" onClick={() => (last ? onClose(true) : go(1))}>{last ? t('Done') : t('Next →')}</button>
        </div>
      </div>
    </>,
    document.body,
  );
}
