// Board 28 G8–G9 · DaFellow's proposal on a sheet, reviewed change by change. A change is a run of cells in one row
// (the whole Revenue row keeps or goes back together), a column's width, or the title. Values the sheet works out show
// their formula first. Undoing writes back exactly what each cell held, so accepting the proposal and then committing
// the undo leaves the sheet as the student decided.
import type { ReviewDecision, ReviewItem } from '@da-editor/kit';
import { applySheetTransaction, display, evaluate, parseRef, rangeName, refOf, sheetTransaction, type CellStyle, type SheetOp, type Workbook } from '@da-editor/sheet-engine';

export type SheetChange = ReviewItem & { kind: 'cells' | 'width' | 'meta'; sheet: string; cells: string[]; range?: { c0: number; r0: number; c1: number; r1: number } };
export type SheetReview = { ops: SheetOp[]; original: Workbook; preview: Workbook; changes: SheetChange[] };

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

export function sheetReview(original: Workbook, ops: SheetOp[]): SheetReview | null {
  const applied = applySheetTransaction(original, sheetTransaction(original, ops));
  if (!applied.ok) return null;
  const preview = applied.doc;
  const changes: SheetChange[] = [];
  for (const sheet of preview.sheets) {
    const was = original.sheets.find((s) => s.id === sheet.id);
    if (!was) continue;
    const touched = new Set<string>();
    for (const op of ops) if ((op.op === 'set' || op.op === 'style') && op.sheet === sheet.id) for (const ref of Object.keys(op.cells)) touched.add(ref);
    // Only cells that really differ; a run is a row's adjacent changed cells.
    const differs = [...touched].filter((ref) => JSON.stringify(was.cells[ref] ?? null) !== JSON.stringify(sheet.cells[ref] ?? null)).map((ref) => ({ ref, ...parseRef(ref)! }));
    differs.sort((a, b) => a.r - b.r || a.c - b.c);
    const runs: Array<typeof differs> = [];
    for (const cell of differs) {
      const run = runs.at(-1), end = run?.at(-1);
      if (run && end && end.r === cell.r && end.c + 1 === cell.c) run.push(cell);
      else runs.push([cell]);
    }
    const oldValues = evaluate(was), newValues = evaluate(sheet);
    for (const run of runs) {
      const r = run[0]!.r, c0 = run[0]!.c, c1 = run.at(-1)!.c;
      const range = rangeName({ c0, r0: r, c1, r1: r });
      // A row of values is named by its label in column A (Revenue); one cell in a column of notes by its header (Notes).
      const label = c0 > 0 ? clean(display(newValues[refOf(0, r)], sheet.cells[refOf(0, r)]?.s)) : '';
      let header = '';
      // The column's heading: the top of the block of filled cells nearest above (Notes over "From the case").
      let up = r - 1;
      while (up >= 0 && !sheet.cells[refOf(c0, up)]?.v) up--;
      while (up > 0 && sheet.cells[refOf(c0, up - 1)]?.v) up--;
      const top = up >= 0 ? newValues[refOf(c0, up)]?.value : undefined;
      if (typeof top === 'string' && top.trim()) header = clean(top);
      const name = (c0 === c1 && header) || label || header;
      const raws = run.map((x) => sheet.cells[x.ref]?.v ?? '');
      const valueChanged = run.some((x) => (was.cells[x.ref]?.v ?? '') !== (sheet.cells[x.ref]?.v ?? ''));
      const before = run.map((x) => clean(display(oldValues[x.ref], was.cells[x.ref]?.s))).filter(Boolean).join(' · ');
      const after = run.map((x) => clean(display(newValues[x.ref], sheet.cells[x.ref]?.s))).filter(Boolean).join(' · ');
      const formula = raws.every((v) => v.startsWith('=')) ? raws[0]! : undefined;
      changes.push({
        id: '', kind: 'cells', sheet: sheet.id, cells: run.map((x) => x.ref), range: { c0, r0: r, c1, r1: r },
        where: `${range} · ${valueChanged ? name || 'Cells' : name ? `${name} · Format` : 'Format'}`,
        before: valueChanged ? before : '', after: valueChanged ? after : 'New format', ...(formula && valueChanged ? { formula } : {}),
      });
    }
    for (const op of ops) {
      if (op.op !== 'width' || op.sheet !== sheet.id) continue;
      if ((was.widths?.[op.col] ?? null) === (sheet.widths?.[op.col] ?? null)) continue;
      changes.push({ id: '', kind: 'width', sheet: sheet.id, cells: [op.col], where: `Column ${op.col} · Width`, before: '', after: 'Wider or narrower' });
    }
  }
  if (original.title !== preview.title) changes.push({ id: '', kind: 'meta', sheet: '', cells: [], where: 'Title', before: original.title, after: preview.title });
  changes.forEach((c, i) => { c.id = `c${i + 1}`; });
  return changes.length ? { ops, original, preview, changes } : null;
}

/** Operations that put every undone change back exactly as the cell, column or title was. */
export function sheetUndoOps(r: SheetReview, decisions: Record<string, ReviewDecision>): SheetOp[] {
  const ops: SheetOp[] = [];
  for (const c of r.changes) {
    if (decisions[c.id] !== 'undone') continue;
    if (c.kind === 'meta') { ops.push({ op: 'meta', title: r.original.title }); continue; }
    const was = r.original.sheets.find((s) => s.id === c.sheet);
    if (!was) continue;
    if (c.kind === 'width') { ops.push({ op: 'width', sheet: c.sheet, col: c.cells[0]!, width: was.widths?.[c.cells[0]!] ?? null }); continue; }
    const values: Record<string, string> = {}, styles: Record<string, CellStyle | null> = {};
    for (const ref of c.cells) { values[ref] = was.cells[ref]?.v ?? ''; styles[ref] = was.cells[ref]?.s ?? null; }
    ops.push({ op: 'set', sheet: c.sheet, cells: values }, { op: 'style', sheet: c.sheet, cells: styles });
  }
  return ops;
}

/** G5 · Undo on the fellow's line: every cell DaFellow touched, as it was before the proposal. */
export function sheetRevertOps(r: SheetReview, decisions: Record<string, ReviewDecision>): SheetOp[] {
  return sheetUndoOps(r, Object.fromEntries(r.changes.map((c) => [c.id, decisions[c.id] === 'kept' ? ('undone' as const) : ('kept' as const)])));
}

/** The workbook the student sees while deciding: undone changes put back; pending ones marked by the grid. */
export function sheetReviewView(r: SheetReview, decisions: Record<string, ReviewDecision>) {
  const back = sheetUndoOps(r, decisions);
  let wb = r.preview;
  if (back.length) { const done = applySheetTransaction(r.preview, sheetTransaction(r.preview, back)); if (done.ok) wb = done.doc; }
  const pending = new Map<string, SheetChange>();
  for (const c of r.changes) if (c.kind === 'cells' && (decisions[c.id] ?? 'pending') === 'pending') for (const ref of c.cells) pending.set(`${c.sheet}!${ref}`, c);
  return { wb, pending };
}
