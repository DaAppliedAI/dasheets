import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CaretDown, CaretLeft, CaretUp, CloudArrowUp, CloudCheck, CloudSlash, MagnifyingGlass, PaperPlaneTilt, Users, WarningCircle, X,
} from './icons';
import docsIcon from './assets/docs.svg';
import sheetsIcon from './assets/sheets.svg';
import slidesIcon from './assets/slides.svg';
import { FellowGlyph, Menu, MenuItem } from './primitives';

export type AppKind = 'docs' | 'sheets' | 'slides';
import { readPref, writePref, type SaveState, type ShellPreferences } from './prefs';
export type { SaveState } from './prefs';
export type ShellTab = { id: string; label: string; contextual?: boolean };
export type PanelTab = { id: string; label: string; icon: ReactNode; badge?: number; content: ReactNode };
export type Command = { id: string; label: string; group: string; keys?: string; run: () => void };
export type ShareItem = { id: string; label: string; icon: ReactNode; run: () => void; divider?: boolean; disabled?: boolean; hint?: string };

const icons: Record<AppKind, string> = { docs: docsIcon, sheets: sheetsIcon, slides: slidesIcon };
const appNames: Record<AppKind, string> = { docs: 'DaDocs', sheets: 'DaSheets', slides: 'DaSlides' };

export function AppIcon({ app, size = 30 }: { app: AppKind; size?: number }) {
  return <img className="ek-app-icon" src={icons[app]} alt="" width={size} height={size} draggable={false} />;
}

function SaveBadge({ state, detail }: { state: SaveState; detail?: string | undefined }) {
  const map = {
    saved: [<CloudCheck size={17} key="s" />, 'Saved'],
    saving: [<CloudArrowUp size={17} key="g" />, 'Saving…'],
    offline: [<CloudSlash size={17} key="o" />, 'Not saved: storage did not answer'],
    error: [<WarningCircle size={17} key="e" />, 'Could not save'],
  } as const;
  const [icon, text] = map[state];
  return (
    <span className={`ek-save is-${state}`} role="status" aria-label={detail ?? text} title={detail ?? text}>
      {icon}
    </span>
  );
}

/** ⌘K: search every command; anything else becomes an instruction for DaFellow. */
/** What happened to words typed for DaFellow. Only `delivered` lets the palette clear them. */
export type AskOutcome = { status: 'delivered' | 'partial' | 'refused'; message: string };

function CommandSearch({ commands, onAsk }: { commands: Command[]; onAsk?: ((text: string) => Promise<AskOutcome>) | undefined }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [outcome, setOutcome] = useState<(AskOutcome & { pending?: boolean }) | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  // Focus before paint so the next keystrokes land in the palette, not in the grid or page behind it.
  useLayoutEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const found = needle ? commands.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(needle)) : commands.slice(0, 8);
    return found.slice(0, 9);
  }, [commands, q]);
  const ask = q.trim() && onAsk ? q.trim() : null;
  const total = results.length + (ask ? 1 : 0);
  const run = (i: number) => {
    const c = results[i];
    if (c) {
      setOpen(false);
      setQ('');
      setOutcome(null);
      c.run();
      return;
    }
    if (!ask || !onAsk) return;
    // Keep the words until the host confirms it has them; never imply they were delivered.
    setOutcome({ status: 'partial', message: 'Adding to DaFellow…', pending: true });
    void onAsk(ask)
      .catch((e: unknown) => ({ status: 'refused' as const, message: e instanceof Error ? e.message : 'DaFellow did not answer.' }))
      .then((result) => {
        if (result.status === 'delivered') {
          setOpen(false);
          setQ('');
          setOutcome(null);
        } else {
          setOutcome(result);
          requestAnimationFrame(() => input.current?.select());
        }
      });
  };
  return (
    <span className="ek-find-wrap">
      <button type="button" className="ek-find" onClick={() => setOpen(true)}>
        <MagnifyingGlass size={15} />
        <span>Find a command…</span>
        <kbd>⌘K</kbd>
      </button>
      <Menu open={open} onClose={() => setOpen(false)} className="ek-palette" style={{ top: -4, right: 0 }}>
        <div className="ek-palette-input">
          <MagnifyingGlass size={15} />
          <input
            ref={input}
            value={q}
            placeholder="Search commands or tell DaFellow…"
            aria-label="Search commands"
            onChange={(e) => { setQ(e.target.value); setActive(0); setOutcome(null); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(total - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(active); }
            }}
          />
        </div>
        {results.map((c, i) => (
          <MenuItem key={c.id} label={c.label} hint={c.keys ?? c.group} active={active === i} onClick={() => run(i)} />
        ))}
        {ask && <MenuItem icon={<FellowGlyph size={15} />} label={<>Tell DaFellow: “{ask}”</>} hint="↵" active={active === results.length} onClick={() => run(results.length)} />}
        {!total && <p className="ek-menu-group">Type to search.</p>}
        {outcome && (
          <p className={`ek-palette-note is-${outcome.pending ? 'pending' : outcome.status}`} role="status">
            {outcome.message}
            {!outcome.pending && <span> Your words are kept above; they are selected so you can copy them.</span>}
          </p>
        )}
      </Menu>
    </span>
  );
}

export type ShellNotice = { tone: 'info' | 'error'; text: string; detail?: string | undefined; words?: string | undefined; onDismiss: () => void };

export type ShellProps = {
  app: AppKind;
  title: string;
  onHome?: (() => void) | undefined;
  onTitle: (title: string) => void;
  save: SaveState;
  saveDetail?: string | undefined;
  /** Shown when saving is paused: what the student can do about it. */
  saveActions?: { retry?: (() => void) | undefined; reload?: (() => void) | undefined } | undefined;
  /** Optional host preference port; without one, layout choices last for this session. */
  preferences?: ShellPreferences | undefined;
  /** A persistent message that needs the student's attention (e.g. a refused DaFellow handoff). */
  notice?: ShellNotice | null | undefined;
  tabs: ShellTab[];
  tab: string;
  onTab: (id: string) => void;
  /** The expanded ribbon body for the active tab. */
  ribbon: ReactNode;
  /** One-row toolbar shown when the ribbon is collapsed. */
  compact: ReactNode;
  commands: Command[];
  /** Words typed in ⌘K for DaFellow. Resolve with what actually happened to them. */
  onAsk?: ((text: string) => Promise<AskOutcome>) | undefined;
  share: ShareItem[];
  handIn?: (() => void) | undefined;
  /** App-specific primary action next to Share (Present in DaSlides). */
  action?: ReactNode;
  panel?: { tabs: PanelTab[]; active: string; onActive: (id: string) => void; open: boolean; onOpen: (open: boolean) => void } | undefined;
  /** A column between the panel and the canvas (slide thumbnails). */
  aside?: ReactNode;
  status?: ReactNode;
  /** The host's DaFellow pane. Docked panes push the canvas; floating panes overlay it. */
  agent?: { node: ReactNode; docked: boolean } | undefined;
  focus?: boolean;
  children: ReactNode;
};

/** The chrome every DaFellow editor shares. Apps supply tabs, ribbon content, panel tabs and the canvas. */
export function EditorShell(p: ShellProps) {
  const [collapsed, setCollapsed] = useState(() => readPref(p.preferences, `ek:${p.app}:ribbon`) === 'collapsed');
  const [draft, setDraft] = useState(p.title);
  const [shareOpen, setShareOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState<number | undefined>(() => { const w = Number(readPref(p.preferences, 'ek:panel:width')); return w >= 240 && w <= 560 ? w : undefined; });
  // Unavailable sharing and export are omitted, not shown disabled; with nothing available there is no Share button.
  const share = p.share.filter((s) => !s.disabled);
  useEffect(() => setDraft(p.title), [p.title]);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    writePref(p.preferences, `ek:${p.app}:ribbon`, next ? 'collapsed' : 'open');
  };
  // Density: when the groups do not fit, step down (stack DaFellow actions, fold galleries, drop labels).
  const groupsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = groupsRef.current;
    if (!el) return;
    const fit = () => {
      for (const d of [1, 2, 3]) delete el.dataset[`d${d}`];
      for (const d of [1, 2, 3]) {
        if (el.scrollWidth <= el.clientWidth + 1) break;
        el.dataset[`d${d}`] = '';
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.tab, collapsed]);
  const panel = p.panel;
  const activePanel = panel?.tabs.find((t) => t.id === panel.active) ?? panel?.tabs[0];
  return (
    <div className={`ek-shell is-${p.app}${p.focus ? ' is-focus' : ''}${p.agent?.docked ? ' has-dock' : ''}`}>
      <div className="ek-main">
      {!p.focus && (
        <header className={`ek-ribbon${collapsed ? ' is-collapsed' : ''}`}>
          <div className="ek-topbar">
            <div className="ek-doc">
              {p.onHome ? <button type="button" className="ek-home" aria-label={`${appNames[p.app]} home`} title={`${appNames[p.app]} home`} onClick={p.onHome}><AppIcon app={p.app} /></button> : <span title={appNames[p.app]}><AppIcon app={p.app} /></span>}
              <input className="ek-title" value={draft} aria-label="Title" onChange={(e) => setDraft(e.target.value)} onBlur={() => draft.trim() && draft !== p.title && p.onTitle(draft.trim())} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} size={Math.max(8, Math.min(34, draft.length + 1))} />
              <SaveBadge state={p.save} detail={p.saveDetail} />
            </div>
            <span className="ek-divider" />
            <nav className="ek-tabs" role="tablist">
              {p.tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={p.tab === t.id} className={`ek-tab${t.contextual ? ' is-contextual' : ''}`} onClick={() => { p.onTab(t.id); if (collapsed) toggle(); }}>
                  {t.label}
                </button>
              ))}
            </nav>
            <span className="ek-spacer" />
            <CommandSearch commands={p.commands} onAsk={p.onAsk} />
            {p.action}
            {share.length > 0 && <span className="ek-share-wrap">
              <button type="button" className="ek-pill is-tonal" aria-expanded={shareOpen} onClick={() => setShareOpen((o) => !o)}>
                <Users size={16} /> <span className="ek-share-label">Share</span> <CaretDown size={11} />
              </button>
              <Menu open={shareOpen} onClose={() => setShareOpen(false)} style={{ top: 'calc(100% + 6px)', right: 0, minWidth: 240 }}>
                {share.map((s, i) => (
                  <span key={s.id}>
                    {s.divider && i > 0 && <span className="ek-menu-divider" />}
                    <MenuItem icon={s.icon} label={s.label} hint={s.hint} onClick={() => { setShareOpen(false); s.run(); }} />
                  </span>
                ))}
              </Menu>
            </span>}
            {p.handIn && (
              <button type="button" className="ek-pill is-primary" onClick={p.handIn}>
                <PaperPlaneTilt size={16} /> Hand in
              </button>
            )}
            <button type="button" className="ek-collapse" aria-label={collapsed ? 'Show the full ribbon' : 'Collapse the ribbon'} title={collapsed ? 'Show the full ribbon' : 'Collapse the ribbon'} onClick={toggle}>
              {collapsed ? <CaretDown size={15} /> : <CaretUp size={15} />}
            </button>
          </div>
          <div className="ek-commands" role="tabpanel">
            {collapsed ? <div className="ek-compact">{p.compact}</div> : <div className="ek-groups" ref={groupsRef}>{p.ribbon}</div>}
          </div>
        </header>
      )}
      {(p.save === 'error' || p.save === 'offline') && (
        <div className="ek-savebar" role="alert">
          <WarningCircle size={16} />
          <span>{p.saveDetail ?? 'Not saved.'}</span>
          {p.saveActions?.retry && <button type="button" className="ek-pill is-tonal is-small" onClick={p.saveActions.retry}>Try again</button>}
          {p.saveActions?.reload && <button type="button" className="ek-pill is-tonal is-small" onClick={p.saveActions.reload}>Reload saved version</button>}
        </div>
      )}
      {p.notice && (
        <div className={`ek-notice is-${p.notice.tone}`} role={p.notice.tone === 'error' ? 'alert' : 'status'}>
          <span><strong>{p.notice.text}</strong>{p.notice.detail && <> {p.notice.detail}</>}</span>
          {p.notice.words && <input className="ek-notice-words" readOnly value={p.notice.words} aria-label="Your words" onFocus={(e) => e.target.select()} />}
          <button type="button" className="ek-icon-btn" aria-label="Dismiss" onClick={p.notice.onDismiss}><X size={14} /></button>
        </div>
      )}
      <div className="ek-body">
        {panel && !p.focus && (
          panel.open ? (
            <aside className="ek-panel" aria-label="Document panel" style={panelWidth ? { width: panelWidth } : undefined}>
              <PanelGrip width={panelWidth} onWidth={setPanelWidth} preferences={p.preferences} />
              <div className="ek-panel-head">
                <nav className="ek-seg" role="tablist">
                  {panel.tabs.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={activePanel?.id === t.id} onClick={() => panel.onActive(t.id)}>
                      {t.label}
                      {!!t.badge && <span className="ek-badge">{t.badge}</span>}
                    </button>
                  ))}
                </nav>
                <button type="button" className="ek-icon-btn" aria-label="Collapse panel" title="Collapse panel" onClick={() => panel.onOpen(false)}>
                  <CaretLeft size={14} />
                </button>
              </div>
              <div className="ek-panel-body">{activePanel?.content}</div>
            </aside>
          ) : (
            <aside className="ek-rail" aria-label="Document panel (collapsed)">
              {panel.tabs.map((t) => (
                <button key={t.id} type="button" className="ek-rail-btn" title={t.label} aria-label={t.label} onClick={() => { panel.onActive(t.id); panel.onOpen(true); }}>
                  {t.icon}
                  {!!t.badge && <span className="ek-rail-badge">{t.badge}</span>}
                </button>
              ))}
            </aside>
          )
        )}
        {p.aside}
        <main className="ek-canvas">
          {p.children}
          {p.status && <footer className="ek-status">{p.status}</footer>}
          {p.agent && !p.agent.docked && <div className="ek-agent-float">{p.agent.node}</div>}
        </main>
      </div>
      </div>
      {p.agent?.docked && <AgentDock preferences={p.preferences}>{p.agent.node}</AgentDock>}
    </div>
  );
}

/**
 * The side panel's outer edge (owner, 1 Nov: "I want to resize the sections"): drag to widen Brief, Review and Outline;
 * the width is kept; a double-click puts it back. The page never goes under it.
 */
const PANEL_MIN = 240, PANEL_MAX = 560, PANEL_DEFAULT = 320;
function PanelGrip({ width, onWidth, preferences }: { width: number | undefined; onWidth: (w: number | undefined) => void; preferences?: ShellPreferences | undefined }) {
  const resize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget, startX = e.clientX, startW = width ?? el.parentElement?.getBoundingClientRect().width ?? PANEL_DEFAULT;
    el.setPointerCapture(e.pointerId);
    document.documentElement.classList.add('ek-resizing');
    let next = startW;
    const move = (ev: PointerEvent) => { next = Math.max(PANEL_MIN, Math.min(PANEL_MAX, startW + ev.clientX - startX)); onWidth(next); };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      document.documentElement.classList.remove('ek-resizing');
      writePref(preferences, 'ek:panel:width', String(Math.round(next)));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const nudge = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.max(PANEL_MIN, Math.min(PANEL_MAX, (width ?? PANEL_DEFAULT) + step));
    onWidth(next);
    writePref(preferences, 'ek:panel:width', String(next));
  };
  return <div className="ek-panel-grip" role="separator" aria-orientation="vertical" aria-label="Resize panel" aria-valuemin={PANEL_MIN} aria-valuemax={PANEL_MAX} aria-valuenow={Math.round(width ?? PANEL_DEFAULT)} tabIndex={0} title="Drag to resize · double-click to reset" onPointerDown={resize} onKeyDown={nudge} onDoubleClick={() => { onWidth(undefined); writePref(preferences, 'ek:panel:width', null); }} />;
}

/** The docked DaFellow pane: the full height of the editor, resizable from its inner edge. */
function AgentDock({ children, preferences }: { children: ReactNode; preferences?: ShellPreferences | undefined }) {
  const [width, setWidth] = useState(() => Number(readPref(preferences, 'ek:dock:width')) || 380);
  const resize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX, startW = width;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let next = startW;
    const move = (ev: PointerEvent) => {
      next = Math.max(320, Math.min(620, startW + startX - ev.clientX));
      setWidth(next);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      writePref(preferences, 'ek:dock:width', String(Math.round(next)));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  return (
    <aside className="ek-agent-dock" aria-label="DaFellow" style={{ width }}>
      <div className="ek-dock-resize" role="separator" aria-orientation="vertical" aria-label="Resize DaFellow" title="Drag to resize" onPointerDown={resize} onDoubleClick={() => { setWidth(380); writePref(preferences, 'ek:dock:width', null); }} />
      {children}
    </aside>
  );
}

/** Status bar pieces: text pills on the left, zoom pill on the right. */
export function StatusPill({ children }: { children: ReactNode }) {
  return <div className="ek-status-pill">{children}</div>;
}
export function ZoomPill({ zoom, onZoom, onFit }: { zoom: number; onZoom: (z: number) => void; onFit?: () => void }) {
  return (
    <div className="ek-status-pill is-zoom">
      <button type="button" aria-label="Zoom out" onClick={() => onZoom(zoom - 0.1)}>−</button>
      <button type="button" className="ek-zoom-value" title="Fit width" onClick={onFit}>{Math.round(zoom * 100)}%</button>
      <button type="button" aria-label="Zoom in" onClick={() => onZoom(zoom + 0.1)}>+</button>
    </div>
  );
}
