import { useMemo } from 'react';
import { colName, display, evaluate, refOf, usedRange, type Workbook } from '@da-editor/sheet-engine';

/** The top-left of the first sheet with computed values: what the student will see when it opens. */
export function SheetPreview({ workbook, rows = 11, cols = 5 }: { workbook: Workbook; rows?: number; cols?: number }) {
  const sheet = workbook.sheets[0]!;
  const values = useMemo(() => evaluate(sheet), [sheet]);
  const used = usedRange(sheet);
  const nc = Math.max(cols, used ? Math.min(used.c1 + 1, 8) : cols);
  return (
    <table className="ss-preview" aria-hidden="true">
      <thead><tr><th />{Array.from({ length: nc }, (_, c) => <th key={c}>{colName(c)}</th>)}</tr></thead>
      <tbody>
        {Array.from({ length: rows }, (_, r) => (
          <tr key={r}>
            <th>{r + 1}</th>
            {Array.from({ length: nc }, (_, c) => {
              const cell = sheet.cells[refOf(c, r)];
              const v = values[refOf(c, r)];
              return <td key={c} style={{ fontWeight: cell?.s?.b ? 650 : undefined, background: cell?.s?.fill, textAlign: typeof v?.value === 'number' ? 'right' : 'left' }}>{display(v, cell?.s)}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
