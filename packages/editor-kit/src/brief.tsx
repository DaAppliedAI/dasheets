import type { ReactNode } from 'react';
import { ArrowsClockwise, Check, Circle, CircleHalf, FileText, Presentation, Notebook, LinkSimple } from './icons';
import { FellowGlyph } from './primitives';

export type RequirementStatus = 'met' | 'partial' | 'missing' | 'unknown';
export type RequirementView = { id: string; text: string; status: RequirementStatus; note?: string | undefined; onFocus?: (() => void) | undefined };
export type BriefView = {
  title: string;
  course: string;
  meta?: string | undefined;
  summary?: string | undefined;
  requirements: RequirementView[];
  sources: Array<{ id: string; title: string; kind: string; onCite?: (() => void) | undefined }>;
};

const statusIcon: Record<RequirementStatus, ReactNode> = {
  met: <Check size={12} weight="bold" />,
  partial: <CircleHalf size={12} weight="fill" />,
  missing: <Circle size={12} />,
  unknown: null,
};
const statusLabel: Record<RequirementStatus, string> = { met: 'Covered', partial: 'Partly covered', missing: 'Not found yet', unknown: 'Not checked' };

function sourceIcon(kind: string) {
  const k = kind.toLowerCase();
  if (k.includes('slide')) return <Presentation size={11} />;
  if (k.includes('note')) return <Notebook size={11} />;
  if (k.includes('web')) return <LinkSimple size={11} />;
  return <FileText size={11} />;
}

/** "Fits the brief?" — requirements with live coverage, then sources from the brief. */
export function BriefPanel({ brief, checked, onRecheck, footer }: { brief: BriefView | null | undefined; checked: boolean; onRecheck?: (() => void) | undefined; footer?: ReactNode }) {
  if (brief === undefined) return <p className="ek-muted">Loading the brief…</p>;
  if (!brief)
    return (
      <div className="ek-empty">
        <FellowGlyph size={20} />
        <p className="ek-strong">Not linked to an assessment</p>
        <p className="ek-muted">Link this to an assessment and DaFellow keeps its requirements here, checks your work against them and cites your course sources.</p>
      </div>
    );
  const met = brief.requirements.filter((r) => r.status === 'met').length;
  const partial = brief.requirements.filter((r) => r.status === 'partial').length;
  const pct = brief.requirements.length ? Math.round(((met + partial * 0.5) / brief.requirements.length) * 100) : 0;
  return (
    <div className="ek-brief">
      <div>
        <p className="ek-strong">Fits the brief?</p>
        <p className="ek-muted">{brief.meta ?? brief.course}</p>
      </div>
      {checked && (
        <div className="ek-progress">
          <div className="ek-progress-top">
            <span className="ek-strong-sm">{met} of {brief.requirements.length} met{partial ? ` · ${partial} partly` : ''}</span>
            <span className="ek-muted-sm">{pct}%</span>
          </div>
          <div className="ek-track"><i style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      <ol className="ek-reqs">
        {brief.requirements.map((r, i) => (
          <li key={r.id}>
            <button type="button" className={`ek-req is-${r.status}`} onClick={r.onFocus} disabled={!r.onFocus} title={r.note ?? statusLabel[r.status]}>
              <span className="ek-req-key">{r.status === 'unknown' ? i + 1 : statusIcon[r.status]}</span>
              <span className="ek-req-text">
                {r.text}
                {r.note && <small>{r.note}</small>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {onRecheck && (
        <button type="button" className="ek-pill is-tonal is-small" onClick={onRecheck}>
          <ArrowsClockwise size={13} /> {checked ? 'Check again' : 'Check my work against the brief'}
        </button>
      )}
      {brief.sources.length > 0 && (
        <div className="ek-sources">
          <p className="ek-mono">From the brief</p>
          {brief.sources.map((s) => (
            <button key={s.id} type="button" className="ek-chip" onClick={s.onCite} title={s.onCite ? `Cite ${s.title}` : s.title}>
              <span className="ek-chip-kind">{sourceIcon(s.kind)}</span>
              {s.title}
            </button>
          ))}
        </div>
      )}
      {footer}
    </div>
  );
}
