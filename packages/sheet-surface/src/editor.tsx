import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowClockwise, ArrowCounterClockwise, Broom, ChartBar, ClipboardText, Copy, CurrencyDollar, Eye, FileCsv, Function as FunctionIcon, GridFour, Link, ListChecks,
  PaintBucket, Percent, Scissors, ShieldCheck, SortAscending, SortDescending, Sigma, TextAlignCenter, TextAlignLeft, TextAlignRight, TextB, TextItalic, TextUnderline,
  UserPlus,
} from '@da-editor/kit/icons';
import type { Requirement } from '@da-editor/contract/context';
import type { Anchor, CommitResult, DocumentChange, Proposal as HostProposal } from '@da-editor/contract';
import { Big, BriefPanel, Drop, EditorShell, ReviewBar, ReviewPill, SaveQueue, hostReview, reviewCounts, reviewOutcome, reviewReduce, startReview, useReviewKeys, type ReviewAction, type ReviewPort, type ReviewState, type AskOutcome, type ShellNotice, type SaveSnapshot, type ShellPreferences, Fellow, FellowGlyph, Group, MenuItem, MenuLabel, Row, Rows as Stack, StatusPill, Tool, ZoomPill, type Command, type ShareItem } from '@da-editor/kit';
import {
  applySheetTransaction, cleanDataOps, sheetRead, inheritedStyle, sheetCoverage, colName, display, evaluate, explain, literal, parseRef, rangeName, refOf, sheetTransaction, type CellStyle, type Range, type SheetOp,
  type SheetTransaction, type Workbook,
} from '@da-editor/sheet-engine';
import { sheetReview, sheetReviewView, sheetRevertOps, sheetUndoOps, type SheetReview } from './review';

export type SheetBrief = { title: string; course: string; due?: string; weight?: string; summary: string; requirements: Requirement[]; sources: Array<{ id: string; title: string; kind: string }> };
/** The host's answer to a draft preparation. A prepared selection is not a sent task. */
export type PrepareResult =
  /** `delivered` says what reached the draft: the selection only, or the selection and the typed words. */
  | { ok: true; delivered: 'selection' | 'selection_and_text'; note?: string }
  | { ok: false; reason: string };
/** An engine-resolved range: its anchor plus the exact revision of every cell in it (empty cells at 0). */
export type RangeSelection = { anchor: Anchor; range: string; revisions: Record<string, number>; text: string };

/** Board 28 G3 · DaFellow's companion opens its one composer at this range (pixels are this frame's own). */
export type SheetCompanionRequest = {
  mode: 'toolbar' | 'ask';
  anchor: { x: number; y: number; width: number; height: number };
  greeting?: { title: string; detail?: string };
  placeholder?: string;
  options?: Array<{ id: string; group: string; label: string; detail?: string; icon?: 'sparkle' | 'text' | 'pencil' | 'shorten' | 'search' | 'question' | 'quote' | 'notes' | 'link' | 'chart' | 'table'; text: string }>;
};

export type SheetHost = {
  commit(tx: SheetTransaction): Promise<CommitResult<SheetOp>>;
  /** The authoritative saved workbook, used to recover after a refused or failed save. */
  load?(): Promise<Workbook>;
  /**
   * Prepare the host's single DaFellow draft with this exact range (and optional words). Mirrors the public
   * `handoffSelection`; it never sends a task. Resolves after the host admitted or refused it.
   */
  prepare?(request: { selection: RangeSelection; text?: string }): Promise<PrepareResult>;
  /** The host's companion at this range; null sends it home. */
  companion?(request: SheetCompanionRequest | null): Promise<unknown>;
  /** Optional preference port for layout; without it, layout choices last for this session. */
  preferences?: ShellPreferences;
  /** Changes made elsewhere (an accepted agent proposal, another device), with the new saved workbook. */
  subscribe?(listener: (wb: Workbook, change: DocumentChange) => void): () => void;
  /** Agent suggestions waiting for the owner. Previewed in the grid; the owner accepts or rejects. */
  proposals?: { list(): Promise<HostProposal<SheetOp>[]>; decide(id: string, accept: boolean): Promise<CommitResult<SheetOp>> };
  /** Board 28 G8–G9 · DaFellow's composer holds the review's controls and list; its clicks come back here. */
  review?: ReviewPort;
  brief?(): Promise<SheetBrief | null>;
  /** The selected range as text, so the host's DaFellow pane can use it as context. */
  onSelection?(selection: RangeSelection | null): void;
  exportCsv?(wb: Workbook): void;
  handIn?(wb: Workbook): void;
  status?(text: string): void;
};

const ROW_H = 32, HEAD_H = 32, ROW_HEAD_W = 52, DEFAULT_W = 120;
const fills = { none: '', sage: '#e6ebe1', yellow: '#fff0a8', blue: '#dce8fa', rose: '#f4dce4', sand: '#f5ece4' };
const inks = { ink: '#242a27', red: '#ae3434', green: '#104b3b', blue: '#365e9d', amber: '#8a6416' };
type Sel = Range & { ar: number; ac: number };
type Proposal = { title: string; notes: string[]; ops: SheetOp[]; hostId?: string; review: SheetReview };
/** G5 · what was decided, said once; Undo puts it all back while nothing else has changed. */
type Decided = { title: string; state: ReviewState; revision: number; revert: SheetOp[] | null };

export function SheetEditor({ workbook, host, agent, onSaveState, onHome }: {
  workbook: Workbook;
  host: SheetHost;
  agent?: { node: ReactNode; docked: boolean } | undefined;
  /** Lets the app guard navigation: unsaved or paused work must not be dropped silently. */
  onHome?: (() => void) | undefined;
  onSaveState?: ((snapshot: SaveSnapshot) => void) | undefined;
}) {
  const [wb, setWb] = useState(workbook);
  const wbRef = useRef(wb);
  const undo = useRef<SheetOp[][]>([]);
  const redo = useRef<SheetOp[][]>([]);
  const [, bump] = useState(0);
  const sheet = wb.sheets[0]!;
  const [proposal, setProposal] = useState<Proposal | null>(null);
  // Board 28 G8 · DaFellow's change is written into the cells and marked; each run keeps or goes back on its own.
  const [review, setReview] = useState<ReviewState | null>(null);
  const [decided, setDecided] = useState<Decided | null>(null);
  const openProposal = useCallback((p: Omit<Proposal, 'review'>) => {
    const r = sheetReview(wbRef.current, p.ops);
    if (!r) return false;
    setDecided(null);
    setProposal({ ...p, review: r });
    setReview(startReview(r.changes));
    return true;
  }, []);
  const closeProposal = useCallback(() => { setProposal(null); setReview(null); }, []);
  const preview = useMemo(() => {
    if (!proposal || !review) return null;
    const v = sheetReviewView(proposal.review, review.decisions);
    const pending = new Map([...v.pending].filter(([k]) => k.startsWith(`${v.wb.sheets[0]!.id}!`)).map(([k, c]) => [k.slice(k.indexOf('!') + 1), c]));
    return { sheet: v.wb.sheets[0]!, changed: new Set(pending.keys()), pending };
  }, [proposal, review]);
  const shown = preview?.sheet ?? sheet;
  const values = useMemo(() => evaluate(shown), [shown]);
  const [sel, setSel] = useState<Sel>({ c0: 0, r0: 0, c1: 0, r1: 0, ar: 0, ac: 0 });
  const [editing, setEditing] = useState<{ ref: string; value: string } | null>(null);
  const [tab, setTab] = useState('home');
  const [panelTab, setPanelTab] = useState('brief');
  const [panelOpen, setPanelOpen] = useState(true);
  const [brief, setBrief] = useState<SheetBrief | null | undefined>(host.brief ? undefined : null);
  const [zoom, setZoom] = useState(1);
  const [showFormulas, setShowFormulas] = useState(false);
  const [grid, setGrid] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [save, setSave] = useState<SaveSnapshot>({ state: 'saved', detail: 'Saved', unsaved: 0, blocked: false, canRetry: false });
  // Only host-acknowledged transactions count as saved; a refusal or failure pauses further writes.
  const own = useRef(new Set<string>());
  const queue = useMemo(() => new SaveQueue<SheetTransaction>(async (tx) => {
    own.current.add(tx.id);
    const result = await host.commit(tx);
    if (!result.ok) own.current.delete(tx.id);
    return result.ok ? { ok: true } : { ok: false, reason: result.reason, diagnostics: result.diagnostics };
  }, setSave), [host]);
  useEffect(() => {
    queue.attach();
    return () => queue.dispose();
  }, [queue]);
  useEffect(() => {
    onSaveState?.(save);
  }, [save, onSaveState]);
  // Changes from elsewhere replace the view, unless unsaved local edits were built on the older version.
  useEffect(() => {
    if (!host.subscribe) return;
    return host.subscribe((next, change) => {
      if (own.current.delete(change.txId)) return;
      if (next.revision <= wbRef.current.revision) return;
      if (queue.unsaved) return queue.conflict('this workbook changed somewhere else while your last changes were unsaved. Reload the saved version to continue.');
      undo.current = [];
      redo.current = [];
      wbRef.current = next;
      setWb(next);
    });
  }, [host, queue]);
  // Suggestions prepared while the editor was closed, or while it is open (DaFellow beside you, in the cloud): the first
  // one waiting is written into the cells at once, marked (G8). Proposals send no events, so look again now and then.
  const proposalRef = useRef(proposal);
  proposalRef.current = proposal;
  const skipped = useRef(new Set<string>());
  const showPending = useCallback(async () => {
    if (proposalRef.current || document.visibilityState !== 'visible') return;
    const list = await host.proposals?.list().catch(() => []) ?? [];
    const first = list.find((x) => x.status === 'pending' && !skipped.current.has(x.id));
    if (!first || proposalRef.current) return;
    if (!openProposal({ title: first.tx.label ?? 'Suggested change', notes: first.explanation ? [first.explanation] : [], ops: first.tx.ops, hostId: first.id })) {
      // It no longer fits these cells: say so once and leave it for DaFellow to redo.
      skipped.current.add(first.id);
      setToast('A change from DaFellow no longer fits: the cells changed after it read them.');
    }
  }, [host, openProposal]);
  useEffect(() => {
    void showPending();
    const timer = setInterval(() => void showPending(), 5000);
    const look = () => void showPending();
    window.addEventListener('focus', look);
    return () => { clearInterval(timer); window.removeEventListener('focus', look); };
  }, [showPending]);

  const paused = () => {
    setToast('Saving is paused. Save or reload the last change before editing again.');
    return false;
  };
  const [scroll, setScroll] = useState({ top: 0, height: 800 });
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const formulaBar = useRef<HTMLInputElement>(null);
  const activeRef = refOf(sel.ac, sel.ar);

  useEffect(() => {
    let live = true;
    void host.brief?.().then((b) => live && setBrief(b), () => live && setBrief(null));
    return () => {
      live = false;
    };
  }, [host]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Hand the exact selected range to the host's DaFellow draft. Only an acknowledged preparation is reported.
  const prepareSelection = host.prepare ? async (text?: string): Promise<AskOutcome> => {
    const current = wbRef.current;
    const read = sheetRead(current, { ids: [`${sheet.id}!${selName}`], format: 'text' });
    const selection: RangeSelection = {
      anchor: { documentId: current.id, revision: current.revision, target: { kind: 'range', sheet: sheet.id, range: selName } },
      range: selName,
      revisions: read.nodeRevisions,
      text: read.content,
    };
    const result = await host.prepare!({ selection, ...(text ? { text } : {}) }).catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : 'DaFellow did not answer.' }));
    if (!result.ok) return { status: 'refused', message: `Not added: ${result.reason}` };
    if (text && result.delivered !== 'selection_and_text') return { status: 'partial', message: `Only ${selName} was attached to DaFellow’s draft; this app cannot pass your words yet. Paste them into DaFellow’s composer. Nothing was sent.` };
    return { status: 'delivered', message: result.note ?? `${selName} is in DaFellow’s draft. Nothing is sent until you send it.` };
  } : undefined;
  /** DaFellow on a range: the range goes in as the quote and the companion opens the composer right at it. */
  const askAtRange = async () => {
    const outcome = await prepareSelection?.();
    if (!outcome) return;
    if (outcome.status === 'refused') { setNotice({ tone: 'error', text: 'Not added to DaFellow.', detail: outcome.message }); return; }
    const box = document.querySelector('.ss-selection-box')?.getBoundingClientRect();
    if (!host.companion || !box) { setToast(outcome.message); return; }
    await host.companion({
      mode: 'ask',
      anchor: { x: box.left, y: box.top, width: box.width, height: box.height },
      greeting: { title: `Hi! What should I do with ${selName}?`, ...(brief?.title ? { detail: `From your ${brief.title.length > 120 ? `${brief.title.slice(0, 119)}…` : brief.title} brief` } : {}) },
      placeholder: 'Tell DaFellow what to do with these cells…',
      options: [
        { id: 'explain', group: 'Work with these cells', label: 'Explain these cells', icon: 'question', text: 'Explain these cells and their formulas in plain words.' },
        { id: 'check', group: 'Work with these cells', label: 'Check the formulas', icon: 'search', text: 'Check the formulas in this range for mistakes. Say which cells and why.' },
        { id: 'chart', group: 'Work with these cells', label: 'Suggest a chart', icon: 'chart', text: 'Suggest the clearest chart for this range and where it should go.' },
        { id: 'tidy', group: 'Work with these cells', label: 'Tidy this data', icon: 'sparkle', text: 'Tidy this range: consistent formats and no stray spaces. Remove nothing without asking.' },
      ],
    }).catch(() => undefined);
  };
  const [notice, setNotice] = useState<Omit<ShellNotice, 'onDismiss'> | null>(null);
  const reload = async () => {
    if (!host.load) return;
    const saved = await host.load();
    queue.discard();
    undo.current = [];
    redo.current = [];
    wbRef.current = saved;
    setWb(saved);
    setToast('Showing the saved version. Unsaved changes were discarded.');
  };
  const commit = useCallback((ops: SheetOp[], label: string, record = true): boolean => {
    if (!ops.length) return false;
    if (queue.blocked) return paused();
    const tx = sheetTransaction(wbRef.current, ops, { label });
    const r = applySheetTransaction(wbRef.current, tx);
    if (!r.ok) {
      setToast(r.diagnostics[0]?.message ?? 'That change is not possible.');
      return false;
    }
    wbRef.current = r.doc;
    setWb(r.doc);
    if (record) {
      undo.current.push(r.inverse);
      redo.current = [];
    }
    queue.push(tx);
    bump((n) => n + 1);
    return true;
  }, [queue]);
  const step = (from: React.MutableRefObject<SheetOp[][]>, to: React.MutableRefObject<SheetOp[][]>) => {
    if (queue.blocked) return void paused();
    const ops = from.current.pop();
    if (!ops) return;
    const tx = sheetTransaction(wbRef.current, ops, { label: 'Undo' });
    const r = applySheetTransaction(wbRef.current, tx);
    if (!r.ok) return;
    to.current.push(r.inverse);
    wbRef.current = r.doc;
    setWb(r.doc);
    queue.push(tx);
    bump((n) => n + 1);
  };

  /* ------------------------------------------------------------- selection */

  const selRange: Range = { c0: sel.c0, r0: sel.r0, c1: sel.c1, r1: sel.r1 };
  const selName = rangeName(selRange);
  const selRefs = useMemo(() => {
    const out: string[] = [];
    for (let r = sel.r0; r <= sel.r1; r++) for (let c = sel.c0; c <= sel.c1; c++) out.push(refOf(c, r));
    return out;
  }, [sel.c0, sel.c1, sel.r0, sel.r1]);
  const selText = useMemo(() => {
    const rows: string[] = [];
    for (let r = sel.r0; r <= sel.r1; r++) {
      const row: string[] = [];
      for (let c = sel.c0; c <= sel.c1; c++) row.push(display(values[refOf(c, r)], sheet.cells[refOf(c, r)]?.s));
      rows.push(row.join('\t'));
    }
    return rows.join('\n');
  }, [sel, values, sheet.cells]);
  useEffect(() => {
    host.onSelection?.(selRefs.length<=200 ? {anchor:{documentId:wb.id,revision:wb.revision,target:{kind:'range',sheet:sheet.id,range:selName}},range:selName,text:selText,revisions:Object.fromEntries(selRefs.map(ref=>[`${sheet.id}!${ref}`,wb.revs[`${sheet.id}!${ref}`] ?? 0]))} : null);
  }, [host, selName, selText, wb.revision]);
  const nums = selRefs.map((r) => values[r]?.value).filter((v): v is number => typeof v === 'number');
  const sum = nums.reduce((a, b) => a + b, 0);
  const select = (c: number, r: number, extend = false) => {
    c = Math.max(0, Math.min(sheet.cols - 1, c));
    r = Math.max(0, Math.min(sheet.rows - 1, r));
    setSel((s) => (extend ? { c0: Math.min(s.ac, c), c1: Math.max(s.ac, c), r0: Math.min(s.ar, r), r1: Math.max(s.ar, r), ac: s.ac, ar: s.ar } : { c0: c, c1: c, r0: r, r1: r, ac: c, ar: r }));
  };

  /* ---------------------------------------------- review · board 28 G8–G9 */

  const decidedRef = useRef(decided);
  decidedRef.current = decided;
  const revertDecided = useCallback(() => {
    const d = decidedRef.current;
    setDecided(null);
    if (!d?.revert?.length) return;
    if (wbRef.current.revision !== d.revision) return setToast('The sheet changed since, so that can’t be put back in one go. ⌘Z goes back a step at a time.');
    if (commit(d.revert, 'Put back what you had')) setToast('Back to what you had before DaFellow’s change.');
  }, [commit]);
  const reviewAct = useCallback((a: ReviewAction) => {
    if (a.type === 'revert') return revertDecided();
    setReview((r) => (r ? reviewReduce(r, a) : r));
  }, [revertDecided]);
  useReviewKeys(!!proposal && !!review, reviewAct, review?.focus ?? null);
  // The range in focus is selected and brought into view (its name in the name box, its row and columns lit).
  const focusChange = proposal && review?.focus ? proposal.review.changes.find((c) => c.id === review.focus) : undefined;
  useEffect(() => {
    const g = focusChange?.range;
    if (!g) return;
    setSel({ ...g, ac: g.c0, ar: g.r0 });
    const el = scroller.current;
    if (el) {
      const top = HEAD_H + g.r0 * ROW_H * zoom;
      if (top < el.scrollTop + HEAD_H || top > el.scrollTop + el.clientHeight - 200) el.scrollTo({ top: Math.max(0, top - el.clientHeight * 0.38), behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusChange?.id]);
  // Every change decided: keep the proposal (or not) with the host, then write back exactly what you undid.
  const finishing = useRef<string | null>(null);
  useEffect(() => {
    const p = proposal, r = review;
    if (!p || !r || !reviewCounts(r).finished || finishing.current === (p.hostId ?? p.title)) return;
    finishing.current = p.hostId ?? p.title;
    void finishReview(p, r).finally(() => { finishing.current = null; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal, review]);
  async function finishReview(p: Proposal, r: ReviewState) {
    const kept = p.review.changes.some((c) => r.decisions[c.id] === 'kept');
    const title = wbRef.current.title || 'This sheet';
    if (p.hostId && host.proposals) {
      const result = await host.proposals.decide(p.hostId, kept).catch((e: unknown) => ({ ok: false as const, reason: 'unreachable', diagnostics: [{ code: 'host', severity: 'error' as const, message: e instanceof Error ? e.message : 'DaFellow did not answer.' }] }));
      if (kept && !result.ok) {
        closeProposal();
        setNotice({ tone: 'error', text: 'Not kept.', detail: result.reason === 'stale' ? 'Those cells changed after DaFellow read them. Ask again for a fresh change.' : result.diagnostics[0]?.message ?? result.reason });
        return;
      }
      if (kept && result.ok) {
        if (host.load) { const saved = await host.load(); if (saved.revision > wbRef.current.revision && !queue.unsaved) { undo.current = []; redo.current = []; wbRef.current = saved; setWb(saved); } }
        for (let i = 0; i < 30 && wbRef.current.revision < result.revision; i++) await new Promise((done) => setTimeout(done, 100));
      }
    } else if (kept && !commit(p.ops, p.title)) {
      closeProposal();
      return;
    }
    const back = kept ? sheetUndoOps(p.review, r.decisions) : [];
    const wroteBack = back.length ? commit(back, 'Put back your cells') : true;
    closeProposal();
    if (!wroteBack) setToast('Some cells couldn’t be put back. ⌘Z goes back a step.');
    setDecided({ title, state: r, revision: wbRef.current.revision, revert: kept && wroteBack ? sheetRevertOps(p.review, r.decisions) : null });
  }
  useEffect(() => {
    if (!decided) return;
    const t = setTimeout(() => setDecided(null), 20000);
    return () => clearTimeout(t);
  }, [decided]);
  useEffect(() => { if (decidedRef.current && wb.revision !== decidedRef.current.revision) setDecided(null); }, [wb.revision]);
  // DaFellow's composer holds the controls and, docked, the list (G9); its clicks come back here.
  const port = host.review;
  const [hostHolds, setHostHolds] = useState(false);
  const actRef = useRef(reviewAct);
  actRef.current = reviewAct;
  useEffect(() => {
    if (!port) return;
    const off = port.listen((documentId, action) => { if (documentId === wbRef.current.id) actRef.current(action); });
    setHostHolds(!!off);
    return () => { off?.(); port.report(null); };
  }, [port]);
  useEffect(() => {
    if (!port) return;
    const id = wbRef.current.id, title = wbRef.current.title || 'This sheet';
    if (proposal && review) port.report(hostReview(id, title, review));
    else if (decided) {
      const o = reviewOutcome(decided.state);
      const { undone: _undone, ...rest } = decided.state;
      port.report(hostReview(id, decided.title, { ...rest, focus: null }, { kept: o.kept, total: o.total, undone: o.undone, revertible: !!decided.revert?.length }));
    } else port.report(null);
  }, [port, proposal, review, decided]);

  /* -------------------------------------------------------------- editing */

  const startEdit = (seed?: string) => {
    setEditing({ ref: activeRef, value: seed ?? sheet.cells[activeRef]?.v ?? '' });
  };
  // Focus the cell editor in the same frame it appears, so fast typing is not lost.
  useLayoutEffect(() => {
    // A formula-bar edit must keep its focus and selection in the bar.
    if (editing && document.activeElement !== formulaBar.current && document.activeElement !== input.current) {
      input.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.ref]);
  // Enter and the input's blur both end an edit; only the first may commit it.
  const editDone = useRef<object | null>(null);
  const commitEdit = (move: [number, number] = [0, 1]) => {
    if (!editing || editDone.current === editing) return;
    editDone.current = editing;
    const current = wbRef.current.sheets[0]!;
    const prev = current.cells[editing.ref]?.v ?? '';
    if (editing.value !== prev) {
      const inherit = current.cells[editing.ref]?.s?.fmt ? null : inheritedStyle(current, editing.value);
      commit([
        { op: 'set', sheet: current.id, cells: { [editing.ref]: editing.value } },
        ...(inherit ? [{ op: 'style' as const, sheet: current.id, cells: { [editing.ref]: { ...current.cells[editing.ref]?.s, ...inherit } } }] : []),
      ], 'Edit cell');
    }
    setEditing(null);
    const p = parseRef(editing.ref)!;
    select(p.c + move[0], p.r + move[1]);
    scroller.current?.focus();
  };
  const styleSel = (patch: Partial<CellStyle> | ((s: CellStyle) => Partial<CellStyle>), label: string) => {
    const cells: Record<string, CellStyle | null> = {};
    for (const ref of selRefs) {
      const cur = sheet.cells[ref]?.s ?? {};
      const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) } as Record<string, unknown>;
      for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '' || next[k] === false) delete next[k];
      cells[ref] = Object.keys(next).length ? (next as CellStyle) : null;
    }
    commit([{ op: 'style', sheet: sheet.id, cells }], label);
  };
  const activeStyle = sheet.cells[activeRef]?.s ?? {};
  const toggle = (k: 'b' | 'i' | 'u', label: string) => styleSel({ [k]: !activeStyle[k] }, label);
  const sort = (dir: 1 | -1) => {
    const r0 = sel.r0 === sel.r1 ? 1 : sel.r0, r1 = sel.r0 === sel.r1 ? Math.max(...Object.keys(sheet.cells).map((r) => parseRef(r)!.r)) : sel.r1;
    const c0 = sel.r0 === sel.r1 ? 0 : sel.c0, c1 = sel.r0 === sel.r1 ? Math.max(...Object.keys(sheet.cells).map((r) => parseRef(r)!.c)) : sel.c1;
    const rows: Array<{ key: string | number; cells: string[] }> = [];
    for (let r = r0; r <= r1; r++) {
      const label = String(sheet.cells[refOf(sel.ac, r)]?.v ?? '');
      if (/^total$/i.test(String(sheet.cells[refOf(c0, r)]?.v ?? '').trim())) continue;
      const v = values[refOf(sel.ac, r)]?.value;
      rows.push({ key: typeof v === 'number' ? v : label.toLowerCase(), cells: Array.from({ length: c1 - c0 + 1 }, (_, i) => sheet.cells[refOf(c0 + i, r)]?.v ?? '') });
    }
    if (rows.some((x) => x.cells.some((v) => v.startsWith('=')))) {
      setToast('Sorting rows with formulas would break their references. Sort a range without formulas.');
      return;
    }
    rows.sort((a, b) => (a.key < b.key ? -dir : a.key > b.key ? dir : 0));
    const cells: Record<string, string> = {};
    rows.forEach((row, i) => row.cells.forEach((v, j) => (cells[refOf(c0 + j, r0 + i)] = v)));
    commit([{ op: 'set', sheet: sheet.id, cells }], 'Sort');
  };
  const autoSum = () => {
    const col = sel.ac;
    let r = sel.r1 + 1;
    if (sel.r0 === sel.r1) {
      let top = sel.r0 - 1;
      while (top >= 0 && typeof values[refOf(col, top)]?.value === 'number') top--;
      if (top + 1 >= sel.r0) return setToast('Select the numbers to add up, or a cell under them.');
      commit([{ op: 'set', sheet: sheet.id, cells: { [refOf(col, sel.r0)]: `=SUM(${refOf(col, top + 1)}:${refOf(col, sel.r0 - 1)})` } }], 'AutoSum');
      return;
    }
    while (sheet.cells[refOf(col, r)]?.v) r++;
    commit([{ op: 'set', sheet: sheet.id, cells: { [refOf(col, r)]: `=SUM(${refOf(col, sel.r0)}:${refOf(col, sel.r1)})` } }], 'AutoSum');
  };
  const insertFn = (fn: string) => {
    setEditing({ ref: activeRef, value: `=${fn}(` });
    requestAnimationFrame(() => input.current?.focus());
  };
  const copy = async (cut = false) => {
    await navigator.clipboard?.writeText(selText).catch(() => {});
    if (cut) commit([{ op: 'set', sheet: sheet.id, cells: Object.fromEntries(selRefs.map((r) => [r, ''])) }], 'Cut');
    setToast(cut ? 'Cut.' : 'Copied.');
  };
  const paste = async () => {
    const text = await navigator.clipboard?.readText().catch(() => '');
    if (!text) return setToast('Use ⌘V to paste.');
    const cells: Record<string, string> = {};
    text.replace(/\r/g, '').split('\n').forEach((line, i) => line.split('\t').forEach((v, j) => (cells[refOf(sel.c0 + j, sel.r0 + i)] = v)));
    commit([{ op: 'set', sheet: sheet.id, cells }], 'Paste');
  };
  const cleanData = () => {
    const { ops, notes } = cleanDataOps(wbRef.current, sheet.id);
    if (!ops.length) return setToast('Nothing to tidy: numbers are numbers and there are no stray spaces.');
    openProposal({ title: 'Tidy the data', notes, ops });
  };

  /* -------------------------------------------------------------- keyboard */

  const onKey = (e: React.KeyboardEvent) => {
    // Only the grid's own keys: typing in the palette, formula bar or menus must never start or change a cell edit.
    if (!(e.target instanceof Node) || !scroller.current?.contains(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    // While DaFellow's change waits, the grid moves but doesn't type: ✓ ✕, ⌘↵ and ⌘⌫ decide it.
    if (proposal && !e.key.startsWith('Arrow') && !(mod && e.key.toLowerCase() === 'c')) { if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'F2' || mod) e.preventDefault(); return; }
    if (editing) {
      // Keys that arrive before the cell editor has focus still belong to the edit.
      if (e.target !== input.current && e.key.length === 1 && !mod) {
        e.preventDefault();
        setEditing((v) => (v ? { ...v, value: v.value + e.key } : v));
      }
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); return; }
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggle('b', 'Bold'); return; }
    if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); toggle('i', 'Italic'); return; }
    if (mod && e.key.toLowerCase() === 'c') { void copy(); return; }
    if (mod && e.key.toLowerCase() === 'x') { void copy(true); return; }
    if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); void paste(); return; }
    const moves: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Tab: [e.shiftKey ? -1 : 1, 0], Enter: [0, e.shiftKey ? -1 : 1] };
    const mv = moves[e.key];
    if (mv) {
      e.preventDefault();
      if (e.shiftKey && e.key.startsWith('Arrow')) {
        const c = (sel.ac === sel.c0 ? sel.c1 : sel.c0) + mv[0], r = (sel.ar === sel.r0 ? sel.r1 : sel.r0) + mv[1];
        select(c, r, true);
      } else select(sel.ac + mv[0], sel.ar + mv[1]);
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); commit([{ op: 'set', sheet: sheet.id, cells: Object.fromEntries(selRefs.map((r) => [r, ''])) }], 'Clear'); return; }
    if (e.key === 'F2') { e.preventDefault(); startEdit(); return; }
    if (e.key.length === 1 && !mod) { e.preventDefault(); startEdit(e.key); }
  };

  /* --------------------------------------------------------------- layout */

  const widths = Array.from({ length: sheet.cols }, (_, c) => sheet.widths?.[colName(c)] ?? DEFAULT_W);
  const lefts = widths.reduce<number[]>((acc, w, i) => [...acc, (acc[i] ?? 0) + w], [0]);
  const totalW = lefts[sheet.cols]!;
  const first = Math.max(0, Math.floor(scroll.top / zoom / ROW_H) - 5);
  const last = Math.min(sheet.rows - 1, Math.ceil((scroll.top + scroll.height) / zoom / ROW_H) + 5);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScroll({ top: el.scrollTop, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Keep the active cell in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const top = (HEAD_H + sel.ar * ROW_H) * zoom, bottom = top + ROW_H * zoom, left = (ROW_HEAD_W + lefts[sel.ac]!) * zoom, right = left + widths[sel.ac]! * zoom;
    if (top < el.scrollTop + HEAD_H * zoom) el.scrollTop = top - HEAD_H * zoom;
    else if (bottom > el.scrollTop + el.clientHeight - 60) el.scrollTop = bottom - el.clientHeight + 60;
    if (left < el.scrollLeft + ROW_HEAD_W * zoom) el.scrollLeft = left - ROW_HEAD_W * zoom;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.ac, sel.ar]);
  const drag = useRef(false);

  /* ----------------------------------------------------------- ribbon & co */

  const fmt = activeStyle.fmt ?? 'general';
  const fellow = (
    <Group label="DaFellow" fellow>
      <Fellow mark icon={<FellowGlyph size={22} />} label="DaFellow" kbd="⌘J" disabled={!prepareSelection} title={prepareSelection ? 'Add this range to DaFellow’s draft' : 'DaFellow is not available here'} onClick={() => void askAtRange()} />
      <Fellow icon={<ListChecks size={19} />} label="Check brief" onClick={() => { setPanelTab('brief'); setPanelOpen(true); }} />
      <Fellow icon={<Sigma size={19} />} label="Explain cell" onClick={() => { setPanelTab('selection'); setPanelOpen(true); }} />
      <Fellow icon={<ChartBar size={19} />} label="Make chart" disabled title="Charts arrive in the next milestone" />
      <Fellow icon={<Broom size={19} />} label="Clean data" onClick={cleanData} />
    </Group>
  );
  const clipboard = (
    <Group label="Clipboard">
      <Big icon={<ClipboardText size={20} />} label="Paste" onClick={() => void paste()} />
      <Stack>
        <Row><Tool icon={<Scissors size={17} />} label="Cut" onClick={() => void copy(true)} /><Tool icon={<Copy size={17} />} label="Copy" onClick={() => void copy()} /></Row>
        <Row><Tool icon={<ArrowCounterClockwise size={17} />} label="Undo (⌘Z)" onClick={() => step(undo, redo)} disabled={!undo.current.length} /><Tool icon={<ArrowClockwise size={17} />} label="Redo" onClick={() => step(redo, undo)} disabled={!redo.current.length} /></Row>
      </Stack>
    </Group>
  );
  const colorDrop = (kind: 'fill' | 'color') => (
    <Drop value={kind === 'fill' ? <PaintBucket size={16} /> : <span className="ss-color-a" style={{ borderColor: activeStyle.color ?? '#242a27' }}>A</span>} title={kind === 'fill' ? 'Fill color' : 'Text color'}>
      {(close) => (
        <>
          <MenuLabel>{kind === 'fill' ? 'Fill' : 'Text color'}</MenuLabel>
          <div className="ss-swatches">
            {Object.entries(kind === 'fill' ? fills : inks).map(([name, hex]) => (
              <button key={name} type="button" className={`ss-swatch${hex ? '' : ' is-none'}`} title={name} style={hex ? { background: hex } : undefined} onClick={() => { close(); styleSel({ [kind]: hex || undefined }, kind === 'fill' ? 'Fill' : 'Text color'); }} />
            ))}
          </div>
        </>
      )}
    </Drop>
  );
  const numberGroup = (
    <Group label="Number">
      <Stack>
        <Drop value={{ general: 'General', number: 'Number', currency: 'Currency', percent: 'Percent' }[fmt]} width={126} title="Number format">
          {(close) => (['general', 'number', 'currency', 'percent'] as const).map((f) => <MenuItem key={f} label={{ general: 'General', number: 'Number', currency: 'Currency', percent: 'Percent' }[f]} active={fmt === f} onClick={() => { close(); styleSel({ fmt: f === 'general' ? undefined : f }, 'Number format'); }} />)}
        </Drop>
        <Row>
          <Tool icon={<CurrencyDollar size={17} />} label="Currency" pressed={fmt === 'currency'} onClick={() => styleSel({ fmt: fmt === 'currency' ? undefined : 'currency' }, 'Currency')} />
          <Tool icon={<Percent size={17} />} label="Percent" pressed={fmt === 'percent'} onClick={() => styleSel({ fmt: fmt === 'percent' ? undefined : 'percent' }, 'Percent')} />
          <Tool icon={<span className="ss-dp">.0</span>} label="Fewer decimals" onClick={() => styleSel((s) => ({ dp: Math.max(0, (s.dp ?? 2) - 1) }), 'Decimals')} />
          <Tool icon={<span className="ss-dp">.00</span>} label="More decimals" onClick={() => styleSel((s) => ({ dp: Math.min(6, (s.dp ?? 2) + 1) }), 'Decimals')} />
        </Row>
      </Stack>
    </Group>
  );
  const ribbon: Record<string, ReactNode> = {
    home: (
      <>
        {clipboard}
        <Group label="Font">
          <Stack>
            <Row>
              <Tool icon={<TextB size={17} weight="bold" />} label="Bold (⌘B)" pressed={!!activeStyle.b} onClick={() => toggle('b', 'Bold')} />
              <Tool icon={<TextItalic size={17} />} label="Italic (⌘I)" pressed={!!activeStyle.i} onClick={() => toggle('i', 'Italic')} />
              <Tool icon={<TextUnderline size={17} />} label="Underline" pressed={!!activeStyle.u} onClick={() => toggle('u', 'Underline')} />
            </Row>
            <Row>{colorDrop('fill')}{colorDrop('color')}</Row>
          </Stack>
        </Group>
        <Group label="Alignment">
          <Row>
            <Tool icon={<TextAlignLeft size={17} />} label="Align left" pressed={activeStyle.align === 'left'} onClick={() => styleSel({ align: 'left' }, 'Align')} />
            <Tool icon={<TextAlignCenter size={17} />} label="Center" pressed={activeStyle.align === 'center'} onClick={() => styleSel({ align: 'center' }, 'Align')} />
            <Tool icon={<TextAlignRight size={17} />} label="Align right" pressed={activeStyle.align === 'right'} onClick={() => styleSel({ align: 'right' }, 'Align')} />
          </Row>
        </Group>
        {numberGroup}
        <Group label="Cells">
          <Big icon={<SortAscending size={20} />} label="Sort A→Z" onClick={() => sort(1)} />
          <Big icon={<SortDescending size={20} />} label="Sort Z→A" onClick={() => sort(-1)} />
        </Group>
        {fellow}
      </>
    ),
    formulas: (
      <>
        <Group label="Functions">
          <Big icon={<Sigma size={20} />} label="AutoSum" onClick={autoSum} />
          <Big icon={<FunctionIcon size={20} />} label="Insert" menu={(close) => ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'ROUND', 'IF', 'ABS'].map((f) => <MenuItem key={f} label={f} onClick={() => { close(); insertFn(f); }} />)} />
        </Group>
        <Group label="Audit"><Big icon={<Eye size={20} />} label="Show formulas" pressed={showFormulas} onClick={() => setShowFormulas((s) => !s)} /></Group>
        {fellow}
      </>
    ),
    data: (
      <>
        <Group label="Sort">
          <Big icon={<SortAscending size={20} />} label="A→Z" onClick={() => sort(1)} />
          <Big icon={<SortDescending size={20} />} label="Z→A" onClick={() => sort(-1)} />
        </Group>
        <Group label="Tidy"><Big icon={<Broom size={20} />} label="Clean data" onClick={cleanData} /></Group>
        {fellow}
      </>
    ),
    view: (
      <>
        <Group label="Show"><Big icon={<GridFour size={20} />} label="Gridlines" pressed={grid} onClick={() => setGrid((g) => !g)} /></Group>
        <Group label="Zoom">
          <Big icon={<span className="ss-zoom">−</span>} label="Smaller" onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))} />
          <Big icon={<span className="ss-zoom">+</span>} label="Larger" onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.1) * 10) / 10))} />
        </Group>
      </>
    ),
  };
  const compact = (
    <>
      <Tool icon={<ArrowCounterClockwise size={17} />} label="Undo" onClick={() => step(undo, redo)} disabled={!undo.current.length} />
      <Tool icon={<ArrowClockwise size={17} />} label="Redo" onClick={() => step(redo, undo)} disabled={!redo.current.length} />
      <span className="ek-sep" />
      <Tool icon={<TextB size={17} weight="bold" />} label="Bold" pressed={!!activeStyle.b} onClick={() => toggle('b', 'Bold')} />
      <Tool icon={<TextItalic size={17} />} label="Italic" pressed={!!activeStyle.i} onClick={() => toggle('i', 'Italic')} />
      {colorDrop('fill')}
      <span className="ek-sep" />
      <Tool icon={<CurrencyDollar size={17} />} label="Currency" onClick={() => styleSel({ fmt: 'currency' }, 'Currency')} />
      <Tool icon={<Percent size={17} />} label="Percent" onClick={() => styleSel({ fmt: 'percent' }, 'Percent')} />
      <Tool icon={<Sigma size={17} />} label="AutoSum" onClick={autoSum} />
      <Tool icon={<SortAscending size={17} />} label="Sort" onClick={() => sort(1)} />
    </>
  );
  const commands: Command[] = [
    { id: 'bold', label: 'Bold', group: 'Font', keys: '⌘B', run: () => toggle('b', 'Bold') },
    { id: 'sum', label: 'AutoSum', group: 'Formulas', run: autoSum },
    { id: 'sort-az', label: 'Sort A→Z', group: 'Data', run: () => sort(1) },
    { id: 'sort-za', label: 'Sort Z→A', group: 'Data', run: () => sort(-1) },
    { id: 'clean', label: 'Clean data', group: 'DaFellow', run: cleanData },
    { id: 'currency', label: 'Format as currency', group: 'Number', run: () => styleSel({ fmt: 'currency' }, 'Currency') },
    { id: 'percent', label: 'Format as percent', group: 'Number', run: () => styleSel({ fmt: 'percent' }, 'Percent') },
    { id: 'formulas', label: 'Show formulas', group: 'Formulas', run: () => setShowFormulas((s) => !s) },
    { id: 'explain', label: 'Explain this cell', group: 'DaFellow', run: () => { setPanelTab('selection'); setPanelOpen(true); } },
  ];
  const share: ShareItem[] = [
    { id: 'invite', label: 'Invite people', icon: <UserPlus size={16} />, run: () => {}, disabled: true, hint: 'Platform' },
    { id: 'link', label: 'Copy link', icon: <Link size={16} />, run: () => {}, disabled: true },
    { id: 'csv', label: 'Download CSV', icon: <FileCsv size={16} />, run: () => host.exportCsv?.(wbRef.current), divider: true, disabled: !host.exportCsv },
    { id: 'xlsx', label: 'Excel (.xlsx)', icon: <FileCsv size={16} />, run: () => {}, disabled: true, hint: 'Next' },
    { id: 'access', label: 'Manage access', icon: <ShieldCheck size={16} />, run: () => {}, disabled: true, divider: true },
  ];

  const coverage = useMemo(() => (brief ? sheetCoverage(wb, brief.requirements) : []), [brief, wb]);
  const briefView = brief === undefined ? undefined : brief ? {
    title: brief.title, course: brief.course, meta: [brief.due && `Due ${brief.due}`, brief.weight, 'synced from your course'].filter(Boolean).join(' · '),
    requirements: brief.requirements.map((r) => { const c = coverage.find((x) => x.id === r.id); return { id: r.id, text: r.text, status: c?.status ?? 'unknown', note: c?.note }; }),
    sources: brief.sources,
  } : null;
  const active = sheet.cells[activeRef];
  const selectionPanel = (
    <div className="ss-selection">
      <p className="ek-strong">{selName}{sel.c0 === sel.c1 && sel.r0 === sel.r1 && sheet.cells[refOf(0, sel.ar)]?.v ? ` · ${sheet.cells[refOf(0, sel.ar)]!.v}` : ''}</p>
      <p className="ek-muted">{active?.v.startsWith('=') ? 'Formula' : active?.v ? (typeof literal(active.v) === 'number' ? 'Number' : 'Text') : 'Empty'}</p>
      <div className="ek-card-box"><p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>{explain(sheet, activeRef, values)}</p></div>
      {nums.length > 1 && (
        <div className="ss-stats">
          <div><span>Sum</span><strong>{display({ value: sum }, active?.s)}</strong></div>
          <div><span>Average</span><strong>{display({ value: sum / nums.length }, active?.s)}</strong></div>
          <div><span>Count</span><strong>{nums.length}</strong></div>
        </div>
      )}
      <p className="ek-muted">Explanations are read straight from the formulas, so they are exact. DaFellow can say why a number matters for your brief.</p>
    </div>
  );

  return (
    <div className="ss" onKeyDown={onKey}>
      <EditorShell
        onHome={onHome}
        app="sheets"
        title={wb.title}
        onTitle={(t) => commit([{ op: 'meta', title: t }], 'Rename')}
        save={save.state}
        saveDetail={save.detail}
        saveActions={{ retry: save.canRetry ? () => queue.retry() : undefined, reload: host.load && save.blocked ? () => void reload() : undefined }}
        preferences={host.preferences}
        tabs={[{ id: 'home', label: 'Home' }, { id: 'formulas', label: 'Formulas' }, { id: 'data', label: 'Data' }, { id: 'view', label: 'View' }]}
        tab={tab}
        onTab={setTab}
        ribbon={ribbon[tab]}
        compact={compact}
        commands={commands}
        onAsk={prepareSelection ? async (text) => {
          const outcome = await prepareSelection(text);
          if (outcome.status === 'delivered') setToast(outcome.message);
          return outcome;
        } : undefined}
        notice={notice ? { ...notice, onDismiss: () => setNotice(null) } : null}
        share={share}
        handIn={host.handIn ? () => host.handIn!(wbRef.current) : undefined}
        panel={!host.brief && !agent ? undefined : {
          tabs: [
            { id: 'brief', label: 'Brief', icon: <ListChecks size={18} />, badge: coverage.filter((c) => c.status !== 'met' && c.status !== 'unknown').length, content: <BriefPanel brief={briefView} checked={!!brief} /> },
            { id: 'selection', label: 'Selection', icon: <Sigma size={18} />, content: selectionPanel },
          ],
          active: panelTab,
          onActive: setPanelTab,
          open: panelOpen,
          onOpen: setPanelOpen,
        }}
        status={(
          <>
            <StatusPill>
              <span>{sheet.name}</span><i /><span>{selName}</span>
              {nums.length > 1 && <><i /><span>Sum {display({ value: sum }, active?.s)}</span><i /><span>Count {nums.length}</span></>}
            </StatusPill>
            <ZoomPill zoom={zoom} onZoom={(z) => setZoom(Math.max(0.6, Math.min(1.6, Math.round(z * 10) / 10)))} onFit={() => setZoom(1)} />
          </>
        )}
        agent={agent}
      >
        <div className="ss-formula">
          <span className="ss-name">{activeRef}</span>
          <span className="ss-fx"><FunctionIcon size={15} /></span>
          <input
            ref={formulaBar}
            className="ss-formula-input"
            aria-label="Formula bar"
            value={editing ? editing.value : (active?.v ?? '')}
            readOnly={!!proposal}
            onFocus={() => !editing && !proposal && setEditing({ ref: activeRef, value: active?.v ?? '' })}
            onBlur={(e) => { if (e.relatedTarget !== input.current || !input.current) commitEdit([0, 0]); }}
            onChange={(e) => setEditing({ ref: editing?.ref ?? activeRef, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
              if (e.key === 'Escape') { e.preventDefault(); editDone.current = editing; setEditing(null); scroller.current?.focus(); }
            }}
          />
        </div>
        <div className={`ss-grid${grid ? '' : ' no-grid'}${proposal ? ' is-reviewing' : ''}`} ref={scroller} tabIndex={0} onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}>
          <div className="ss-sheet" style={{ width: ROW_HEAD_W + totalW, height: HEAD_H + sheet.rows * ROW_H, zoom }}>
            <div className="ss-colheads" style={{ width: ROW_HEAD_W + totalW }}>
              <div className="ss-corner" />
              {widths.map((w, c) => <div key={c} className={`ss-colhead${c >= sel.c0 && c <= sel.c1 ? ' is-on' : ''}`} style={{ left: ROW_HEAD_W + lefts[c]!, width: w }}>{colName(c)}</div>)}
            </div>
            {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((r) => (
              <div key={r} className="ss-row" style={{ top: HEAD_H + r * ROW_H }}>
                <div className={`ss-rowhead${r >= sel.r0 && r <= sel.r1 ? ' is-on' : ''}`}>{r + 1}</div>
                {widths.map((w, c) => {
                  const ref = refOf(c, r);
                  const cell = shown.cells[ref];
                  const proposed = preview?.changed.has(ref);
                  const replaced = proposed ? sheet.cells[ref]?.v ?? '' : '';
                  const struck = proposed && replaced && replaced !== (cell?.v ?? '') && !replaced.startsWith('=') ? display(evaluate(sheet)[ref], sheet.cells[ref]?.s) : '';
                  const comp = values[ref];
                  const s = cell?.s;
                  const isNum = typeof comp?.value === 'number';
                  const text = showFormulas && cell?.v.startsWith('=') ? cell.v : display(comp, s);
                  return (
                    <div
                      key={c}
                      className={`ss-cell${comp?.error ? ' is-error' : ''}${proposed ? ' is-proposed' : ''}`}
                      title={proposed ? (replaced ? `Was “${replaced}”` : 'New from DaFellow') : undefined}
                      style={{ left: ROW_HEAD_W + lefts[c]!, width: w, fontWeight: s?.b ? 650 : undefined, fontStyle: s?.i ? 'italic' : undefined, textDecoration: s?.u ? 'underline' : undefined, textAlign: s?.align ?? (isNum ? 'right' : 'left'), background: s?.fill, color: s?.color }}
                      onMouseDown={(e) => { if (editing) commitEdit([0, 0]); drag.current = true; select(c, r, e.shiftKey); scroller.current?.focus(); }}
                      onMouseEnter={() => drag.current && select(c, r, true)}
                      onMouseUp={() => (drag.current = false)}
                      onDoubleClick={() => { if (!proposal) startEdit(); }}
                    >
                      {struck ? <><s className="ss-struck">{struck}</s><span className="ss-new">{text}</span></> : text}
                    </div>
                  );
                })}
              </div>
            ))}
            {focusChange?.range && review?.decisions[focusChange.id] === 'pending' && (
              <ReviewPill
                at={{ left: ROW_HEAD_W + lefts[Math.min(focusChange.range.c1 + 1, widths.length)]! + 10, top: HEAD_H + focusChange.range.r0 * ROW_H + ROW_H / 2 }}
                label={focusChange.where ?? focusChange.after}
                onKeep={() => reviewAct({ type: 'keep', id: focusChange.id })}
                onUndo={() => reviewAct({ type: 'undo', id: focusChange.id })}
              />
            )}
            <div className="ss-selection-box" style={{ left: ROW_HEAD_W + lefts[sel.c0]!, top: HEAD_H + sel.r0 * ROW_H, width: lefts[sel.c1 + 1]! - lefts[sel.c0]!, height: (sel.r1 - sel.r0 + 1) * ROW_H }} />
            <div className="ss-active" style={{ left: ROW_HEAD_W + lefts[sel.ac]!, top: HEAD_H + sel.ar * ROW_H, width: widths[sel.ac]!, height: ROW_H }} />
            {editing && (
              <input
                ref={input}
                className="ss-editor"
                style={{ left: ROW_HEAD_W + lefts[parseRef(editing.ref)!.c]!, top: HEAD_H + parseRef(editing.ref)!.r * ROW_H, width: Math.max(widths[parseRef(editing.ref)!.c]!, 160), height: ROW_H }}
                value={editing.value}
                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); commitEdit([0, e.shiftKey ? -1 : 1]); }
                  else if (e.key === 'Tab') { e.preventDefault(); commitEdit([e.shiftKey ? -1 : 1, 0]); }
                  else if (e.key === 'Escape') { e.preventDefault(); setEditing(null); scroller.current?.focus(); }
                  e.stopPropagation();
                }}
                onBlur={(e) => { if (e.relatedTarget !== formulaBar.current) commitEdit([0, 0]); }}
              />
            )}
          </div>
        </div>
        {proposal && review && !hostHolds && <ReviewBar state={review} onAction={reviewAct} />}
        {decided && !hostHolds && (() => {
          const o = reviewOutcome(decided.state);
          return (
            <div className="dfs-toast is-decided" role="status">
              <strong>{o.title}</strong>{o.text && <span>{o.text}</span>}
              {!!decided.revert?.length && <button type="button" onClick={revertDecided}>Undo</button>}
              <button type="button" aria-label="Dismiss" onClick={() => setDecided(null)} style={{ color: 'inherit' }}>×</button>
            </div>
          );
        })()}
        {toast && <div className="dfs-toast" role="status" style={{ top: 58 }}>{toast}</div>}
      </EditorShell>
    </div>
  );
}
