import { readActor } from '@da-editor/contract';
import { checkBrief, type Coverage, type Requirement } from '@da-editor/contract/context';
import { z } from 'zod';
import { CONTRACT_VERSION, type Anchor, type ApplyResult, type Capabilities, type Diagnostic, type EngineAdapter, type Outline, type ReadResult, type Transaction } from '@da-editor/contract';

export const ENGINE: string = 'dastudio.sheet';
export const ENGINE_VERSION = '0.1.0';


/* ----------------------------------------------------------------- model */

const refPattern = /^[A-Z]{1,2}[1-9]\d{0,4}$/;
export const cellStyleSchema = z.strictObject({
  b: z.boolean().optional(),
  i: z.boolean().optional(),
  u: z.boolean().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  fmt: z.enum(['general', 'number', 'currency', 'percent']).optional(),
  dp: z.number().int().min(0).max(6).optional(),
  fill: z.string().regex(/^#[0-9a-f]{6}$/).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/).optional(),
});
export type CellStyle = z.infer<typeof cellStyleSchema>;
export const cellSchema = z.strictObject({ v: z.string().max(10_000), s: cellStyleSchema.optional() });
export type Cell = z.infer<typeof cellSchema>;
export const sheetSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  name: z.string().min(1).max(60),
  rows: z.number().int().min(1).max(10_000),
  cols: z.number().int().min(1).max(52),
  cells: z.record(z.string().regex(refPattern), cellSchema),
  widths: z.record(z.string().regex(/^[A-Z]{1,2}$/), z.number().min(30).max(800)).optional(),
});
export type Sheet = z.infer<typeof sheetSchema>;
export const workbookSchema = z.strictObject({
  format: z.literal(ENGINE),
  version: z.literal(1),
  id: z.string().min(1).max(128),
  title: z.string().max(200),
  sheets: z.array(sheetSchema).min(1).max(30),
  /** Revision at which each `sheet!REF` last changed. */
  revs: z.record(z.string(), z.number().int().min(0)),
  revision: z.number().int().min(0),
  context: z.strictObject({ excludedTargets: z.array(z.string()) }).optional(),
});
export type Workbook = z.infer<typeof workbookSchema>;

/* ---------------------------------------------------------- references */

export const colName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
export const colIndex = (name: string) => (name.length === 1 ? name.charCodeAt(0) - 65 : (name.charCodeAt(0) - 64) * 26 + name.charCodeAt(1) - 65);
export const refOf = (c: number, r: number) => `${colName(c)}${r + 1}`;
export function parseRef(ref: string): { c: number; r: number } | null {
  const m = ref.match(/^([A-Z]{1,2})(\d+)$/);
  return m ? { c: colIndex(m[1]!), r: Number(m[2]) - 1 } : null;
}
export type Range = { c0: number; r0: number; c1: number; r1: number };
export function parseRange(range: string): Range | null {
  const [a, b = a] = range.split(':');
  const p = parseRef(a!), q = parseRef(b!);
  return p && q ? { c0: Math.min(p.c, q.c), r0: Math.min(p.r, q.r), c1: Math.max(p.c, q.c), r1: Math.max(p.r, q.r) } : null;
}
export const rangeName = (g: Range) => (g.c0 === g.c1 && g.r0 === g.r1 ? refOf(g.c0, g.r0) : `${refOf(g.c0, g.r0)}:${refOf(g.c1, g.r1)}`);
export function* cellsIn(g: Range) {
  for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) yield refOf(c, r);
}

/* ------------------------------------------------------------ formulas */

export type Value = number | string | null;
export type Computed = { value: Value; error?: string };
type Tok = { t: 'num' | 'str' | 'ref' | 'range' | 'fn' | 'op' | 'lp' | 'rp' | 'comma'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^\d+(\.\d+)?/))) { out.push({ t: 'num', v: m[0] }); i += m[0].length; continue; }
    if ((m = rest.match(/^"([^"]*)"/))) { out.push({ t: 'str', v: m[1]! }); i += m[0].length; continue; }
    if ((m = rest.match(/^\$?[A-Za-z]{1,2}\$?\d+:\$?[A-Za-z]{1,2}\$?\d+/))) { out.push({ t: 'range', v: m[0].replace(/\$/g, '').toUpperCase() }); i += m[0].length; continue; }
    if ((m = rest.match(/^[A-Za-z]+(?=\s*\()/))) { out.push({ t: 'fn', v: m[0].toUpperCase() }); i += m[0].length; continue; }
    if ((m = rest.match(/^\$?[A-Za-z]{1,2}\$?\d+/))) { out.push({ t: 'ref', v: m[0].replace(/\$/g, '').toUpperCase() }); i += m[0].length; continue; }
    if ((m = rest.match(/^(<=|>=|<>|[-+*/^&<>=%])/))) { out.push({ t: 'op', v: m[0] }); i += m[0].length; continue; }
    if (ch === '(') { out.push({ t: 'lp', v: ch }); i++; continue; }
    if (ch === ')') { out.push({ t: 'rp', v: ch }); i++; continue; }
    if (ch === ',' || ch === ';') { out.push({ t: 'comma', v: ',' }); i++; continue; }
    throw new Error('#ERROR!');
  }
  return out;
}

const fns: Record<string, (args: Array<Value | Value[]>) => Value> = {
  SUM: (a) => nums(a).reduce((x, y) => x + y, 0),
  AVERAGE: (a) => { const n = nums(a); if (!n.length) throw new Error('#DIV/0!'); return n.reduce((x, y) => x + y, 0) / n.length; },
  MIN: (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (a) => nums(a).length,
  COUNTA: (a) => a.flat().filter((v) => v !== null && v !== '').length,
  ROUND: (a) => { const [x, d] = [num(a[0] as Value), num((a[1] ?? 0) as Value)]; const f = 10 ** d; return Math.round(x * f) / f; },
  ABS: (a) => Math.abs(num(a[0] as Value)),
  IF: (a) => (truthy(a[0] as Value) ? (a[1] as Value) ?? true : (a[2] as Value) ?? false) as Value,
};
const truthy = (v: Value) => (typeof v === 'number' ? v !== 0 : typeof v === 'string' ? v.length > 0 && v.toUpperCase() !== 'FALSE' : !!v);
function num(v: Value): number {
  if (v === null || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(v);
  if (Number.isNaN(n)) throw new Error('#VALUE!');
  return n;
}
const nums = (a: Array<Value | Value[]>) => a.flat().filter((v): v is number => typeof v === 'number');

/** Parse the raw text of a cell as a literal: numbers, $1,234.50, 12%, or text. */
export function literal(raw: string): Value {
  if (raw.startsWith("'")) return raw.slice(1);
  const t = raw.trim();
  if (!t) return null;
  const pct = t.match(/^-?[\d,]*\.?\d+%$/);
  if (pct) return Number(t.replace(/[,%]/g, '')) / 100;
  const n = t.replace(/^\$|,/g, '');
  if (/^-?\d*\.?\d+$/.test(n) && (t === n || /^\$?-?[\d,]+(\.\d+)?$/.test(t))) return Number(n);
  return t;
}

/** Evaluate every cell of a sheet. Cycles and bad references become errors, never exceptions. */
export function evaluate(sheet: Sheet): Record<string, Computed> {
  const out: Record<string, Computed> = {};
  const visiting = new Set<string>();
  const get = (ref: string): Value => {
    const hit = out[ref];
    if (hit) {
      if (hit.error) throw new Error(hit.error);
      return hit.value;
    }
    const cell = sheet.cells[ref];
    if (!cell) return null;
    if (!cell.v.startsWith('=')) return (out[ref] = { value: literal(cell.v) }).value;
    if (visiting.has(ref)) throw new Error('#CYCLE!');
    visiting.add(ref);
    try {
      const value = run(cell.v.slice(1));
      out[ref] = { value };
      return value;
    } catch (e) {
      const error = e instanceof Error && e.message.startsWith('#') ? e.message : '#ERROR!';
      out[ref] = { value: null, error };
      throw new Error(error);
    } finally {
      visiting.delete(ref);
    }
  };
  const run = (src: string): Value => {
    const toks = tokenize(src);
    let i = 0;
    const peek = () => toks[i];
    const take = () => toks[i++]!;
    const rangeValues = (r: string): Value[] => {
      const g = parseRange(r);
      if (!g || g.c1 >= sheet.cols || g.r1 >= sheet.rows) throw new Error('#REF!');
      return [...cellsIn(g)].map(get);
    };
    const primary = (): Value | Value[] => {
      const t = take();
      if (!t) throw new Error('#ERROR!');
      if (t.t === 'num') return Number(t.v);
      if (t.t === 'str') return t.v;
      if (t.t === 'ref') {
        const p = parseRef(t.v);
        if (!p || p.c >= sheet.cols || p.r >= sheet.rows) throw new Error('#REF!');
        return get(t.v);
      }
      if (t.t === 'range') return rangeValues(t.v);
      if (t.t === 'op' && (t.v === '-' || t.v === '+')) { const v = num(unary() as Value); return t.v === '-' ? -v : v; }
      if (t.t === 'lp') { const v = compare(); if (take()?.t !== 'rp') throw new Error('#ERROR!'); return v; }
      if (t.t === 'fn') {
        const fn = fns[t.v];
        if (!fn) throw new Error('#NAME?');
        take();
        const args: Array<Value | Value[]> = [];
        if (peek()?.t !== 'rp') {
          for (;;) {
            args.push(peek()?.t === 'range' ? rangeValues(take().v) : compare());
            if (peek()?.t === 'comma') { take(); continue; }
            break;
          }
        }
        if (take()?.t !== 'rp') throw new Error('#ERROR!');
        return fn(args);
      }
      throw new Error('#ERROR!');
    };
    const unary = (): Value | Value[] => {
      let v = primary();
      while (peek()?.t === 'op' && peek()!.v === '%') { take(); v = num(v as Value) / 100; }
      return v;
    };
    const power = (): Value => {
      let v = unary() as Value;
      while (peek()?.v === '^') { take(); v = num(v) ** num(unary() as Value); }
      return v;
    };
    const term = (): Value => {
      let v = power();
      while (peek()?.v === '*' || peek()?.v === '/') {
        const op = take().v, r = num(power());
        if (op === '/' && r === 0) throw new Error('#DIV/0!');
        v = op === '*' ? num(v) * r : num(v) / r;
      }
      return v;
    };
    const sum = (): Value => {
      let v = term();
      while (peek()?.v === '+' || peek()?.v === '-' || peek()?.v === '&') {
        const op = take().v, r = term();
        v = op === '&' ? `${v ?? ''}${r ?? ''}` : op === '+' ? num(v) + num(r) : num(v) - num(r);
      }
      return v;
    };
    const compare = (): Value => {
      const v = sum();
      const op = peek();
      if (op?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(op.v)) {
        take();
        const r = sum();
        const a = typeof v === 'number' && typeof r === 'number' ? [v, r] : [String(v ?? ''), String(r ?? '')];
        const [x, y] = a as [number | string, number | string];
        return Number({ '=': x === y, '<>': x !== y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y }[op.v]!);
      }
      return v;
    };
    const v = compare();
    if (i !== toks.length) throw new Error('#ERROR!');
    if (Array.isArray(v)) throw new Error('#VALUE!');
    return v;
  };
  for (const ref of Object.keys(sheet.cells)) {
    try {
      get(ref);
    } catch {
      /* recorded in out */
    }
  }
  return out;
}

export function display(c: Computed | undefined, style?: CellStyle): string {
  if (!c) return '';
  if (c.error) return c.error;
  const v = c.value;
  if (v === null) return '';
  if (typeof v !== 'number') return String(v);
  const dp = style?.dp;
  switch (style?.fmt) {
    case 'currency': return v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: dp ?? 2, maximumFractionDigits: dp ?? 2 });
    case 'percent': return `${(v * 100).toLocaleString('en-CA', { minimumFractionDigits: dp ?? 0, maximumFractionDigits: dp ?? 1 })}%`;
    case 'number': return v.toLocaleString('en-CA', { minimumFractionDigits: dp ?? 2, maximumFractionDigits: dp ?? 2 });
    // General: like a spreadsheet, at most ten significant digits.
    default: return dp !== undefined ? v.toFixed(dp) : String(Number(v.toPrecision(10)));
  }
}

/** Plain-language explanation of a cell, without a model. */
export function explain(sheet: Sheet, ref: string, values = evaluate(sheet)): string {
  const cell = sheet.cells[ref];
  if (!cell || !cell.v) return `${ref} is empty.`;
  if (!cell.v.startsWith('=')) return `${ref} holds the ${typeof literal(cell.v) === 'number' ? 'number' : 'text'} “${cell.v}”.`;
  const c = values[ref];
  const shown = display(c, cell.s);
  const f = cell.v.slice(1);
  const fn = f.match(/^([A-Z]+)\(([A-Z]+\d+):([A-Z]+\d+)\)$/i);
  if (fn) {
    const g = parseRange(`${fn[2]!.toUpperCase()}:${fn[3]!.toUpperCase()}`)!;
    const n = (g.c1 - g.c0 + 1) * (g.r1 - g.r0 + 1);
    const verb: Record<string, string> = { SUM: 'adds', AVERAGE: 'averages', MIN: 'finds the smallest of', MAX: 'finds the largest of', COUNT: 'counts the numbers in' };
    return `${ref} ${verb[fn[1]!.toUpperCase()] ?? 'combines'} the ${n} cells ${rangeName(g)}${c?.error ? `, but gives ${c.error}` : ` = ${shown}`}.`;
  }
  const refs = [...new Set(f.toUpperCase().match(/[A-Z]{1,2}\d+/g) ?? [])];
  return `${ref} calculates ${f.toUpperCase()}${refs.length ? ` from ${refs.join(', ')}` : ''}${c?.error ? `, but gives ${c.error}` : ` = ${shown}`}.`;
}

/* ---------------------------------------------------------- transactions */

export const sheetOpSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('set'), sheet: z.string(), cells: z.record(z.string().regex(refPattern), z.string().max(10_000)) }),
  z.strictObject({ op: z.literal('style'), sheet: z.string(), cells: z.record(z.string().regex(refPattern), cellStyleSchema.nullable()) }),
  z.strictObject({ op: z.literal('width'), sheet: z.string(), col: z.string().regex(/^[A-Z]{1,2}$/), width: z.number().min(30).max(800).nullable() }),
  z.strictObject({ op: z.literal('meta'), title: z.string().max(200) }),
]);
export type SheetOp = z.infer<typeof sheetOpSchema>;
export type SheetTransaction = Transaction<SheetOp>;

const key = (sheet: string, ref: string) => `${sheet}!${ref}`;

export function applySheetTransaction(wb: Workbook, tx: SheetTransaction): ApplyResult<Workbook, SheetOp> {
  if (tx.documentId !== wb.id) return { ok: false, reason: 'invalid', diagnostics: [{ code: 'document', severity: 'error', message: 'Transaction targets another workbook.' }] };
  const stale = Object.entries(tx.expect).filter(([k, rev]) => (wb.revs[k] ?? 0) !== rev).map(([k]) => k);
  if (stale.length) return { ok: false, reason: 'stale', staleIds: stale, diagnostics: stale.map((nodeId) => ({ code: 'stale', severity: 'error', nodeId, message: 'This cell changed since it was read.' })) };
  const sheets = wb.sheets.map((s) => ({ ...s, cells: { ...s.cells }, ...(s.widths ? { widths: { ...s.widths } } : {}) }));
  let title = wb.title;
  const changed = new Set<string>();
  const written = new Set<string>();
  const inverse: SheetOp[] = [];
  for (const raw of tx.ops) {
    const parsed = sheetOpSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: 'invalid', diagnostics: [{ code: 'op', severity: 'error', message: parsed.error.issues[0]?.message ?? 'Invalid operation.' }] };
    const op = parsed.data;
    if (op.op === 'meta') {
      inverse.unshift({ op: 'meta', title });
      title = op.title;
      written.add('$workbook'); changed.add('$workbook');
      continue;
    }
    const sheet = sheets.find((s) => s.id === op.sheet);
    if (!sheet) return { ok: false, reason: 'invalid', diagnostics: [{ code: 'sheet', severity: 'error', message: `No sheet ${op.sheet}.` }] };
    if (op.op === 'width') {
      inverse.unshift({ op: 'width', sheet: sheet.id, col: op.col, width: sheet.widths?.[op.col] ?? null });
      sheet.widths = { ...(sheet.widths ?? {}) };
      if (op.width === null) delete sheet.widths[op.col];
      else sheet.widths[op.col] = op.width;
      written.add(`${sheet.id}!$width:${op.col}`); changed.add(`${sheet.id}!$width:${op.col}`); changed.add(sheet.id);
      continue;
    }
    for (const ref of Object.keys(op.cells)) {
      const p = parseRef(ref)!;
      if (p.c >= sheet.cols || p.r >= sheet.rows) return { ok: false, reason: 'invalid', diagnostics: [{ code: 'range', severity: 'error', nodeId: ref, message: `${ref} is outside the sheet.` }] };
    }
    if (op.op === 'set') {
      const undo: Record<string, string> = {};
      for (const [ref, v] of Object.entries(op.cells)) {
        undo[ref] = sheet.cells[ref]?.v ?? '';
        const s = sheet.cells[ref]?.s;
        if (!v && !s) delete sheet.cells[ref];
        else sheet.cells[ref] = s ? { v, s } : { v };
        changed.add(key(sheet.id, ref));
        written.add(key(sheet.id, ref));
      }
      // The sheet's readable content changed too.
      changed.add(sheet.id);
      inverse.unshift({ op: 'set', sheet: sheet.id, cells: undo });
    } else {
      const undo: Record<string, CellStyle | null> = {};
      for (const [ref, s] of Object.entries(op.cells)) {
        undo[ref] = sheet.cells[ref]?.s ?? null;
        const v = sheet.cells[ref]?.v ?? '';
        if (!s && !v) delete sheet.cells[ref];
        else sheet.cells[ref] = s ? { v, s } : { v };
        changed.add(key(sheet.id, ref));
        written.add(key(sheet.id, ref));
      }
      changed.add(sheet.id);
      inverse.unshift({ op: 'style', sheet: sheet.id, cells: undo });
    }
  }
  const revision = wb.revision + 1;
  const revs = { ...wb.revs };
  for (const k of changed) revs[k] = revision;
  return { ok: true, doc: { ...wb, title, sheets, revs, revision }, inverse, changed: [...changed], written: [...written], warnings: [] };
}

/* ------------------------------------------------------------- agent reads */

export function usedRange(sheet: Sheet): Range | null {
  const refs = Object.keys(sheet.cells).map((r) => parseRef(r)!).filter(Boolean);
  if (!refs.length) return null;
  return { c0: Math.min(...refs.map((p) => p.c)), r0: Math.min(...refs.map((p) => p.r)), c1: Math.max(...refs.map((p) => p.c)), r1: Math.max(...refs.map((p) => p.r)) };
}

export function sheetOutline(wb: Workbook, request: { maxItems?: number } = {}): Outline {
  const items: Outline['items'] = [];
  const lines = [`${wb.title} — workbook, ${wb.sheets.length} sheet${wb.sheets.length === 1 ? '' : 's'}, rev ${wb.revision}`];
  let truncated = false;
  const max = request.maxItems ?? 400;
  for (const s of wb.sheets) {
    if (items.length >= max) { truncated = true; break; }
    const used = usedRange(s);
    const formulas = Object.values(s.cells).filter((c) => c.v.startsWith('=')).length;
    const header = used ? Array.from({ length: used.c1 - used.c0 + 1 }, (_, i) => s.cells[refOf(used.c0 + i, used.r0)]?.v ?? '').filter(Boolean) : [];
    items.push({ id: s.id, kind: 'sheet', label: s.name, summary: header.join(' · '), words: Object.keys(s.cells).length });
    lines.push(`${s.id} sheet "${s.name}": ${used ? rangeName(used) : 'empty'}, ${Object.keys(s.cells).length} cells, ${formulas} formulas${header.length ? `, header: ${header.join(' | ')}` : ''}`);
    if (used) {
      for (let r = used.r0 + 1; r <= Math.min(used.r1, used.r0 + 12); r++) {
        if (items.length >= max) { truncated = true; break; }
        const label = s.cells[refOf(used.c0, r)]?.v;
        if (label) {
          items.push({ id: `${s.id}!${refOf(used.c0, r)}`, kind: 'row', label });
          lines.push(`  row ${r + 1}: ${label}`);
        }
      }
    }
  }
  return { documentId: wb.id, revision: wb.revision, engine: ENGINE, title: wb.title, items, text: lines.join('\n'), truncated };
}

/** Read ranges as `sheet!A1:C5` ids (or a sheet id for the used range). */
export function sheetRead(wb: Workbook, request: { ids: string[]; format: 'json' | 'html' | 'text'; maxChars?: number }): ReadResult {
  const nodeRevisions: Record<string, number> = {};
  const parts: Record<string, unknown> = {};
  const lines: string[] = [];
  for (const id of request.ids) {
    const [sheetId, range] = id.includes('!') ? id.split('!') as [string, string] : [id, ''];
    const sheet = wb.sheets.find((s) => s.id === sheetId);
    if (!sheet) throw new Error(`Unknown sheet ${sheetId}.`);
    const g = range ? parseRange(range) : usedRange(sheet);
    if (!g) {
      parts[id] = {};
      continue;
    }
    const values = evaluate(sheet);
    const cells: Record<string, { v: string; value: string }> = {};
    for (let r = g.r0; r <= g.r1; r++) {
      const row: string[] = [];
      for (let c = g.c0; c <= g.c1; c++) {
        const ref = refOf(c, r);
        nodeRevisions[key(sheet.id, ref)] = wb.revs[key(sheet.id, ref)] ?? 0;
        const cell = sheet.cells[ref];
        const shown = display(values[ref], cell?.s);
        if (cell) cells[ref] = { v: cell.v, value: shown };
        row.push(cell?.v.startsWith('=') ? `${shown} {${cell.v}}` : shown);
      }
      lines.push(row.join('\t'));
    }
    parts[id] = cells;
  }
  const content = request.format === 'json' ? JSON.stringify(parts) : lines.join('\n');
  const max = request.maxChars ?? 60_000;
  return { documentId: wb.id, revision: wb.revision, format: request.format, content: content.slice(0, max), nodeRevisions, truncated: content.length > max };
}

/* --------------------------------------------------------------- adapter */

export function parseWorkbook(json: unknown): Workbook {
  // Legacy reader: accept dafellow.sheet files; all parsed documents use the current id.
  if (json && typeof json === 'object' && 'format' in json && json.format === 'dafellow.sheet') { const { courseContext: _legacyContext, ...document } = json as Record<string, unknown>; json = { ...document, format: ENGINE }; }

  return workbookSchema.parse(json);
}

export const sheetAuthoringOperationSchema=z.toJSONSchema(sheetOpSchema,{io:'input',reused:'ref'});
sheetAuthoringOperationSchema.description='One spreadsheet authoring operation for a transaction ops entry. Read the exact workbook range first. set supplies a sheet ID and a cell-address map of strings: literal values or formulas beginning with =. style supplies per-cell style values (null clears a style); width changes one column width; meta changes the workbook title. Preserve documentId/baseRevision and every read cell revision in transaction.expect. Unknown sheets, invalid formulas, stale revisions and out-of-selection edits are still rejected by the engine/host. Changes remain proposals until the owner accepts them.';

const capabilities: Capabilities = { engine: ENGINE, engineVersion: ENGINE_VERSION, contractVersion: CONTRACT_VERSION, mutationFootprintVersion: 1, operationSchema:sheetAuthoringOperationSchema, ops: ['set', 'style', 'width', 'meta'], reads: ['json', 'text'], anchors: ['range'] };

export const sheetEngine: EngineAdapter<Workbook, SheetOp> = {
  engine: ENGINE,
  engineVersion: ENGINE_VERSION,
  capabilities: () => ({...capabilities,operationSchema:structuredClone(sheetAuthoringOperationSchema)}),
  parse: parseWorkbook,
  serialize: (wb) => {
    const { courseContext: _privateContext, ...document } = wb as Workbook & { courseContext?: unknown };
    return parseWorkbook({ ...document, format: ENGINE });
  },
  documentId: (wb) => wb.id,
  revision: (wb) => wb.revision,
  nodeRevision: (wb, id) => wb.revs[id],
  outline: sheetOutline,
  read: sheetRead,
  validate(wb, tx) {
    const r = applySheetTransaction(wb, tx);
    return r.ok ? { ok: true, diagnostics: [] } : { ok: false, diagnostics: r.diagnostics as Diagnostic[] };
  },
  apply: applySheetTransaction,
  /** A range anchor survives until any cell in it changes after the anchor was taken. */
  resolveAnchor(wb: Workbook, anchor: Anchor): Anchor | null {
    const target = anchor.target;
    if (anchor.documentId !== wb.id || target.kind !== 'range') return null;
    const sheet = wb.sheets.find((s) => s.id === target.sheet || s.name === target.sheet);
    const g = parseRange(target.range);
    if (!sheet || !g) return null;
    for (const ref of cellsIn(g)) if ((wb.revs[key(sheet.id, ref)] ?? 0) > anchor.revision) return null;
    return { ...anchor, revision: wb.revision };
  },
};

export function sheetTransaction(wb: Workbook, ops: SheetOp[], options: Partial<Omit<SheetTransaction, 'ops' | 'documentId'>> = {}): SheetTransaction {
  return {
    id: options.id ?? `tx${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    documentId: wb.id,
    baseRevision: options.baseRevision ?? wb.revision,
    expect: options.expect ?? {},
    actor: readActor(options.actor ?? { kind: 'person' }),
    ops,
    ...(options.label ? { label: options.label } : {}),
  };
}

/** Deterministic tidy-up as one reviewable change: trims spaces, turns "$1,200" text into numbers. */
export function cleanDataOps(wb: Workbook, sheetId: string): { ops: SheetOp[]; notes: string[] } {
  const sheet = wb.sheets.find((s) => s.id === sheetId);
  if (!sheet) return { ops: [], notes: [] };
  const cells: Record<string, string> = {};
  const styles: Record<string, CellStyle | null> = {};
  const notes: string[] = [];
  for (const [ref, cell] of Object.entries(sheet.cells)) {
    if (cell.v.startsWith('=')) continue;
    const trimmed = cell.v.replace(/\s+/g, ' ').trim();
    const money = trimmed.match(/^\$\s?(-?[\d,]+(?:\.\d+)?)$/);
    if (money) {
      cells[ref] = money[1]!.replace(/,/g, '');
      styles[ref] = { ...(cell.s ?? {}), fmt: 'currency' };
      notes.push(`${ref}: “${cell.v}” → number`);
    } else if (/^-?[\d,]+(\.\d+)?$/.test(trimmed) && trimmed.includes(',')) {
      cells[ref] = trimmed.replace(/,/g, '');
      notes.push(`${ref}: “${cell.v}” → number`);
    } else if (trimmed !== cell.v) {
      cells[ref] = trimmed;
      notes.push(`${ref}: removed extra spaces`);
    }
  }
  const ops: SheetOp[] = [];
  if (Object.keys(cells).length) ops.push({ op: 'set', sheet: sheetId, cells });
  if (Object.keys(styles).length) ops.push({ op: 'style', sheet: sheetId, cells: styles });
  return { ops, notes };
}

/* ------------------------------------------------------------- brief coverage */

const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

/** The rows under the header that carry a label, excluding totals. */
export function dataRows(sheet: Sheet): { header: number; rows: number[]; labelCol: number } | null {
  const used = usedRange(sheet);
  if (!used) return null;
  const header = used.r0, labelCol = used.c0;
  const rows: number[] = [];
  for (let r = header + 1; r <= used.r1; r++) {
    const label = sheet.cells[refOf(labelCol, r)]?.v.trim() ?? '';
    if (label && !label.startsWith('=') && !/^(sub)?totals?\b/i.test(label)) rows.push(r);
  }
  return { header, rows, labelCol };
}

/**
 * Deterministic brief coverage for a workbook. Counting ("at least six categories") and formula
 * requirements are checked from the cells; everything else uses the shared term matcher.
 */
export function sheetCoverage(wb: Workbook, requirements: Requirement[]): Coverage[] {
  const excluded = new Set(wb.context?.excludedTargets ?? []);
  const first = wb.sheets[0];
  const sheet = first && excluded.size ? { ...first, cells: Object.fromEntries(Object.entries(first.cells).filter(([ref]) => !excluded.has(`${first.id}!${ref}`))) } : first;
  if (!sheet) return requirements.map((r) => ({ id: r.id, status: 'unknown', note: 'Empty workbook' }));
  const data = dataRows(sheet);
  const formulas = Object.entries(sheet.cells).filter(([, c]) => c.v.startsWith('='));
  const text = Object.values(sheet.cells).map((c) => c.v).filter((v) => !v.startsWith('=')).join(' ');
  const header = data ? Object.entries(sheet.cells).filter(([r]) => parseRef(r)!.r === data.header).map(([, c]) => c.v).join(' · ') : '';
  const fallback = checkBrief(requirements, [{ id: sheet.id, heading: header, text, nodeIds: [sheet.id], words: text.split(/\s+/).length }], {
    pages: 1, words: text.split(/\s+/).length, citations: 0, looseCitations: 0, hasReferenceList: false, citeStyle: 'apa',
  });
  return requirements.map((req, i) => {
    const count = /\bat least (\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve) ([a-z][a-z -]*)/i.exec(req.text);
    if (count && data) {
      const need = Number(count[1]) || numberWords[count[1]!.toLowerCase()]!;
      const n = data.rows.length;
      const what = count[2]!.trim().split(' ').at(-1)!;
      const span = n ? ` (rows ${data.rows[0]! + 1}–${data.rows.at(-1)! + 1})` : '';
      return { id: req.id, status: n >= need ? 'met' : n ? 'partial' : 'missing', note: `${n} of ${need} ${what}${span}` };
    }
    if (/\bformulas?\b/i.test(req.text)) {
      if (!formulas.length) return { id: req.id, status: 'missing', note: 'No formulas yet: the numbers are typed in' };
      const [ref, cell] = formulas[0]!;
      return { id: req.id, status: 'met', note: `${formulas.length} formula${formulas.length === 1 ? '' : 's'}, e.g. ${ref} ${cell.v}` };
    }
    const c = fallback[i]!;
    return c.status === 'missing' ? { ...c, note: 'Not found in the sheet yet' } : c;
  });
}

/** The number format a new formula should take: that of the first cell it reads (as spreadsheets do). */
export function inheritedStyle(sheet: Sheet, formula: string): CellStyle | null {
  if (!formula.startsWith('=')) return null;
  const first = /\$?([A-Z]{1,3})\$?(\d{1,6})/.exec(formula.toUpperCase());
  const s = first ? sheet.cells[`${first[1]}${first[2]}`]?.s : undefined;
  return s?.fmt ? { fmt: s.fmt, ...(s.dp !== undefined ? { dp: s.dp } : {}) } : null;
}
