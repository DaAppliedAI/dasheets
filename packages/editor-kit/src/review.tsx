// Board 28 G1–G9 · review DaFellow's changes. The change is written in place and marked (your words struck through,
// DaFellow's on a light forest wash); nothing is final until you say so. The change in focus has its own keep ✓ and
// undo ✕ beside it; the composer you spoke to holds the count, ‹ 1 of 3 ›, Undo all and Keep all. In DaFellow that
// composer is the host's; without it (an older host, the harness) the page shows the same controls itself.
import { useEffect, useState, type CSSProperties } from 'react';
import { CaretLeft, CaretRight, Check, X } from './icons';
import { FellowGlyph } from './primitives';

export type ReviewDecision = 'pending' | 'kept' | 'undone';
/** One change, in the app's words. `where` names it outside running text ("Slide 1 · Title", "B6:D6 · Revenue"). */
export type ReviewItem = { id: string; where?: string; before: string; after: string; formula?: string };
export type ReviewState = {
  items: ReviewItem[];
  decisions: Record<string, ReviewDecision>;
  focus: string | null;
  /** The change just put back: the composer asks why. Cleared by the next decision. */
  undone?: string;
};
export type ReviewAction =
  | { type: 'focus' | 'keep' | 'undo'; id: string }
  | { type: 'keepAll' | 'undoAll' | 'revert' }
  | { type: 'next' | 'previous' };

export function startReview(items: ReviewItem[]): ReviewState {
  return { items, decisions: Object.fromEntries(items.map((i) => [i.id, 'pending' as const])), focus: items[0]?.id ?? null };
}

const pendingIds = (s: ReviewState) => s.items.filter((i) => s.decisions[i.id] === 'pending').map((i) => i.id);

/** After a decision the focus moves on to the next change still to go (wrapping), or rests when none is left. */
function nextPending(s: ReviewState, from: string | null) {
  const left = pendingIds(s);
  if (!left.length) return null;
  const at = from ? s.items.findIndex((i) => i.id === from) : -1;
  return s.items.slice(at + 1).find((i) => left.includes(i.id))?.id ?? left[0]!;
}

export function reviewReduce(s: ReviewState, a: ReviewAction): ReviewState {
  switch (a.type) {
    case 'focus':
      return s.items.some((i) => i.id === a.id) ? { ...s, focus: a.id } : s;
    case 'next':
    case 'previous': {
      if (!s.items.length) return s;
      const at = Math.max(0, s.items.findIndex((i) => i.id === s.focus));
      const step = a.type === 'next' ? 1 : s.items.length - 1;
      return { ...s, focus: s.items[(at + step) % s.items.length]!.id };
    }
    case 'keep':
    case 'undo': {
      if (s.decisions[a.id] === undefined) return s;
      const decisions = { ...s.decisions, [a.id]: a.type === 'keep' ? ('kept' as const) : ('undone' as const) };
      const next = { ...s, decisions };
      const { undone: _, ...rest } = next;
      return { ...rest, ...(a.type === 'undo' ? { undone: a.id } : {}), focus: nextPending(next, a.id) ?? a.id };
    }
    case 'keepAll':
    case 'undoAll': {
      const decisions = { ...s.decisions };
      for (const id of pendingIds(s)) decisions[id] = a.type === 'keepAll' ? 'kept' : 'undone';
      const { undone: _, ...rest } = s;
      return { ...rest, decisions };
    }
    default:
      return s;
  }
}

export function reviewCounts(s: ReviewState) {
  let pending = 0, kept = 0, undone = 0;
  for (const i of s.items) {
    const d = s.decisions[i.id];
    if (d === 'pending') pending++;
    else if (d === 'kept') kept++;
    else undone++;
  }
  const index = Math.max(0, s.items.findIndex((i) => i.id === s.focus)) + 1;
  return { pending, kept, undone, total: s.items.length, index, finished: pending === 0 };
}

/** What the composer shows: the count before any decision ("3 changes"), then what's left ("2 to go"). */
export function reviewCountWords(s: ReviewState) {
  const c = reviewCounts(s);
  return c.pending === c.total ? `${c.total} ${c.total === 1 ? 'change' : 'changes'}` : `${c.pending} to go`;
}

/** G5 · said once when every change is decided. */
export function reviewOutcome(s: ReviewState) {
  const c = reviewCounts(s);
  const back = s.items.map((i, n) => (s.decisions[i.id] === 'undone' ? n + 1 : 0)).filter(Boolean);
  const title = c.kept === c.total ? (c.total === 1 ? 'Kept the change.' : `Kept all ${c.total} changes.`) : c.kept === 0 ? (c.total === 1 ? 'Put back what you wrote.' : `Put back all ${c.total} changes.`) : `Kept ${c.kept} of ${c.total} changes.`;
  const text = c.kept === 0 ? 'Your words are as you wrote them.' : back.length === 0 ? '' : back.length === 1 ? `Change ${back[0]} is back in your words.` : `Changes ${back.slice(0, -1).join(', ')} and ${back.at(-1)} are back in your words.`;
  return { title, text, kept: c.kept, total: c.total, undone: back };
}

/** The host's composer, when it can hold the controls: the review goes up, the student's clicks come back. */
export type ReviewPort = {
  report(review: HostReview | null): void;
  /** Null when this host can't hand clicks back; the page keeps its own controls then. */
  listen(on: (documentId: string, action: Extract<ReviewAction, { type: 'focus' | 'keep' | 'undo' | 'keepAll' | 'undoAll' | 'revert' }>) => void): (() => void) | null;
};
/** Mirrors the public `ComposerReview` (protocol). */
export type HostReview = {
  version: 1;
  documentId: string;
  title: string;
  changes: Array<ReviewItem & { state: ReviewDecision }>;
  focus: string | null;
  undone?: string;
  done?: { kept: number; total: number; undone: number[]; revertible: boolean };
};

const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
export function hostReview(documentId: string, title: string, s: ReviewState, done?: HostReview['done']): HostReview {
  return {
    version: 1,
    documentId,
    title: clip(title.trim() || 'This document', 80),
    changes: s.items.slice(0, 60).map((i) => ({
      id: i.id,
      ...(i.where ? { where: clip(i.where, 80) } : {}),
      before: clip(i.before, 400),
      after: clip(i.after, 400),
      ...(i.formula ? { formula: clip(i.formula, 200) } : {}),
      state: s.decisions[i.id] ?? 'pending',
    })),
    focus: s.focus && s.items.slice(0, 60).some((i) => i.id === s.focus) ? s.focus : null,
    ...(s.undone && s.items.slice(0, 60).some((i) => i.id === s.undone) ? { undone: s.undone } : {}),
    ...(done ? { done } : {}),
  };
}

/**
 * G1 · G2 · the change in focus has its own keep ✓ and undo ✕ beside it, in the page's margin. Pixels are the
 * editor canvas's own; the pill never covers the words it is about.
 */
export function ReviewPill({ at, onKeep, onUndo, label }: { at: { left: number; top: number }; onKeep: () => void; onUndo: () => void; label?: string }) {
  const [tip, setTip] = useState<'keep' | 'undo' | null>(null);
  return (
    <div className="ek-review-pill" style={{ left: at.left, top: at.top } as CSSProperties} role="group" aria-label={label ? `Change: ${label}` : 'This change'} data-keep-editing>
      {tip && <span className="ek-review-tip" role="tooltip">{tip === 'keep' ? 'Keep this change' : 'Undo this change'} <kbd>{tip === 'keep' ? '⌘↵' : '⌘⌫'}</kbd></span>}
      <button type="button" className="is-keep" aria-label="Keep this change" onMouseDown={(e) => e.preventDefault()} onClick={onKeep} onPointerEnter={() => setTip('keep')} onPointerLeave={() => setTip(null)} onFocus={() => setTip('keep')} onBlur={() => setTip(null)}>
        <Check size={17} weight="bold" />
      </button>
      <button type="button" className="is-undo" aria-label="Undo this change" onMouseDown={(e) => e.preventDefault()} onClick={onUndo} onPointerEnter={() => setTip('undo')} onPointerLeave={() => setTip(null)} onFocus={() => setTip('undo')} onBlur={() => setTip(null)}>
        <X size={17} />
      </button>
    </div>
  );
}

/**
 * Surface / Review · floating, for a host without the composer channel: one line of controls at the foot of the page
 * (count, ‹ 1 of 3 ›, Undo all, Keep all). In DaFellow the host's composer holds this line instead.
 */
export function ReviewBar({ state, onAction }: { state: ReviewState; onAction: (a: ReviewAction) => void }) {
  const c = reviewCounts(state);
  return (
    <div className="ek-review-bar" role="group" aria-label="DaFellow's changes">
      <span className="ek-review-mark"><FellowGlyph size={22} /></span>
      <strong>{reviewCountWords(state)}</strong>
      {c.total > 1 && (
        <span className="ek-review-step">
          <button type="button" aria-label="Previous change" onClick={() => onAction({ type: 'previous' })}><CaretLeft size={15} /></button>
          <span>{c.index} of {c.total}</span>
          <button type="button" aria-label="Next change" onClick={() => onAction({ type: 'next' })}><CaretRight size={15} /></button>
        </span>
      )}
      <span className="ek-review-grow" />
      <button type="button" className="ek-review-all" onClick={() => onAction({ type: 'undoAll' })}>Undo all</button>
      <button type="button" className="ek-review-all is-keep" onClick={() => onAction({ type: 'keepAll' })}><Check size={15} weight="bold" /> Keep all</button>
    </div>
  );
}

/** ⌘↵ keeps the change in focus, ⌘⌫ puts it back; [ and ] are not taken (they type). */
export function useReviewKeys(active: boolean, onAction: (a: ReviewAction) => void, focus: string | null) {
  useEffect(() => {
    if (!active || !focus) return;
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.key === 'Enter') { e.preventDefault(); onAction({ type: 'keep', id: focus }); }
      else if (e.key === 'Backspace') { e.preventDefault(); onAction({ type: 'undo', id: focus }); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, focus, onAction]);
}
