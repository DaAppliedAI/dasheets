import { useState, type ReactNode } from 'react';
import { ArrowLeft, Plus } from './icons';
import { AppIcon, type AppKind } from './shell';

/**
 * One entry for every editor app: Home, Templates and Your work, filtered to this app and to whatever scope the host
 * admitted (a course, or all of the owner's work). The optional DaStudio hub reuses the same component with more than
 * one format. Presentation only: the app supplies items, previews and actions; the host owns the composer.
 */
export type EntryAspect = 'portrait' | 'slide' | 'sheet';
export type EntryItem = { id: string; title: string; meta?: string | undefined; aspect: EntryAspect; preview?: ReactNode };
export type EntryTemplate = EntryItem & { description: string; version: string; digest: string; format: string };
export type EntryTab = 'home' | 'templates' | 'work';

export type AppEntryProps = {
  app: AppKind;
  name: string;
  /** Your work in the admitted scope; null while loading. */
  work: EntryItem[] | null;
  workError?: string | undefined;
  templates: EntryTemplate[];
  /** What "new" creates, e.g. "Blank workbook". */
  blankLabel: string;
  onNew: () => void;
  onOpen: (id: string) => void;
  onUseTemplate: (id: string) => void;
  onRetry?: (() => void) | undefined;
  /** A pending action, e.g. "Creating your copy…"; disables actions while set. */
  busy?: string | null | undefined;
  error?: string | null | undefined;
};

export function AppEntry(p: AppEntryProps) {
  const [tab, setTab] = useState<EntryTab>('home');
  const [preview, setPreview] = useState<string | null>(null);
  const template = p.templates.find((t) => t.id === preview);
  const recent = p.work?.slice(0, 4) ?? null;
  const nav: Array<[EntryTab, string]> = [['home', 'Home'], ['templates', 'Templates'], ['work', 'Your work']];
  return (
    <div className="ek-entry">
      <header className="ek-entry-head">
        <span className="ek-entry-id"><AppIcon app={p.app} size={30} /><span>{p.name}</span></span>
        <nav className="ek-entry-nav" aria-label={p.name}>
          {nav.map(([id, label]) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); setPreview(null); }}>{label}</button>
          ))}
        </nav>
      </header>
      {p.error && <p className="ek-entry-error" role="alert">{p.error}</p>}
      {p.busy && <p className="ek-entry-busy" role="status">{p.busy}</p>}

      {template ? (
        <section className="ek-entry-detail" aria-label={template.title}>
          <button type="button" className="ek-entry-back" onClick={() => setPreview(null)}><ArrowLeft size={14} /> Back to templates</button>
          <div className="ek-entry-detail-body">
            <div className={`ek-entry-art is-${template.aspect} is-large`}>{template.preview}</div>
            <aside className="ek-entry-panel">
              <h2>{template.title}</h2>
              <p>{template.description}</p>
              <p className="ek-entry-fine">{template.format} · version {template.version}</p>
              <button type="button" className="ek-pill is-primary" disabled={!!p.busy} onClick={() => p.onUseTemplate(template.id)}>Use template</button>
              <p className="ek-entry-fine">Starts a new file with this structure. Your copy is private to you.</p>
            </aside>
          </div>
        </section>
      ) : tab === 'home' ? (
        <>
          <section className="ek-entry-section" aria-label="Start">
            <h2>Start</h2>
            <div className="ek-entry-grid">
              <button type="button" className="ek-entry-blank" disabled={!!p.busy} onClick={p.onNew}><Plus size={22} /><span>{p.blankLabel}</span></button>
              {p.templates.slice(0, 3).map((t) => <Artifact key={t.id} item={t} onOpen={() => setPreview(t.id)} />)}
            </div>
          </section>
          <WorkSection title="Continue your work" items={recent} error={p.workError} onOpen={p.onOpen} onRetry={p.onRetry} empty={`Your ${p.name} files will appear here.`} />
        </>
      ) : tab === 'templates' ? (
        <section className="ek-entry-section" aria-label="Templates">
          <h2>Templates</h2>
          {p.templates.length ? (
            <div className="ek-entry-grid">{p.templates.map((t) => <Artifact key={t.id} item={t} onOpen={() => setPreview(t.id)} />)}</div>
          ) : <p className="ek-entry-empty">No templates for {p.name} yet.</p>}
        </section>
      ) : (
        <WorkSection title="Your work" items={p.work} error={p.workError} onOpen={p.onOpen} onRetry={p.onRetry} empty={`Your ${p.name} files will appear here.`} />
      )}
    </div>
  );
}

function WorkSection({ title, items, error, onOpen, onRetry, empty }: { title: string; items: EntryItem[] | null; error?: string | undefined; onOpen: (id: string) => void; onRetry?: (() => void) | undefined; empty: string }) {
  return (
    <section className="ek-entry-section" aria-label={title} aria-busy={items === null}>
      <h2>{title}</h2>
      {error ? (
        <p className="ek-entry-error" role="alert">{error} {onRetry && <button type="button" className="ek-pill is-tonal is-small" onClick={onRetry}>Try again</button>}</p>
      ) : items === null ? (
        <div className="ek-entry-grid" aria-label="Loading">{[0, 1, 2].map((i) => <span key={i} className="ek-entry-skeleton" />)}</div>
      ) : items.length ? (
        <div className="ek-entry-grid">{items.map((w) => <Artifact key={w.id} item={w} onOpen={() => onOpen(w.id)} />)}</div>
      ) : <p className="ek-entry-empty">{empty}</p>}
    </section>
  );
}

/** The artifact is the image: no mat, its own geometry, title and context outside. */
function Artifact({ item, onOpen }: { item: EntryItem; onOpen: () => void }) {
  return (
    <button type="button" className="ek-entry-item" onClick={onOpen}>
      <span className={`ek-entry-art is-${item.aspect}`}>{item.preview ?? <span className="ek-entry-noart">{item.title}</span>}</span>
      <span className="ek-entry-title">{item.title}</span>
      {item.meta && <span className="ek-entry-meta">{item.meta}</span>}
    </button>
  );
}

/** Stable editor frame while a document opens: never shows an empty document as if it were opened. */
export function EditorLoading({ label }: { label: string }) {
  return (
    <div className="ek-loading" role="status" aria-live="polite">
      <span className="ek-loading-bar" />
      <span className="ek-loading-ribbon" />
      <span className="ek-loading-page" />
      <span className="ek-loading-label">{label}</span>
    </div>
  );
}

/** Opening failed: say why and offer the ways out. */
export function EditorError({ message, onRetry, onBack }: { message: string; onRetry?: (() => void) | undefined; onBack: () => void }) {
  return (
    <div className="ek-open-error" role="alert">
      <strong>Couldn’t open this file.</strong>
      <span>{message}</span>
      <span className="ek-open-error-actions">
        {onRetry && <button type="button" className="ek-pill is-primary is-small" onClick={onRetry}>Try again</button>}
        <button type="button" className="ek-pill is-tonal is-small" onClick={onBack}>Back</button>
      </span>
    </div>
  );
}

/** Leaving with unsaved or paused work needs an explicit discard. */
export function LeaveGuard({ unsaved, paused, onStay, onDiscard }: { unsaved: number; paused: boolean; onStay: () => void; onDiscard: () => void }) {
  const changes = `${unsaved} change${unsaved === 1 ? '' : 's'}`;
  return (
    <div className="ek-leave" role="alertdialog" aria-label="Unsaved changes">
      <span><strong>{paused ? `${changes} could not be saved.` : `${changes} are still saving.`}</strong> Leaving now discards {unsaved === 1 ? 'it' : 'them'}.</span>
      <button type="button" className="ek-pill is-primary is-small" onClick={onStay} autoFocus>Stay</button>
      <button type="button" className="ek-pill is-tonal is-small" onClick={onDiscard}>Discard and leave</button>
    </div>
  );
}
