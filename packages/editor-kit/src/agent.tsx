import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ArrowsOutSimple, CaretDown, ChatCircle, ClipboardText, FileText, FolderSimple, GraduationCap, Lock, Microphone, Minus, Palette, Plus, Quotes, SidebarSimple, Waveform, X } from './icons';
import { FellowGlyph, Menu, MenuItem, MenuLabel } from './primitives';
import { readPref, writePref, type ShellPreferences } from './prefs';

export type AgentThread = { id: string; title: string; when?: string | undefined };

/** One piece of context DaFellow will receive. Shown as a chip when on; the student can remove it or add it back. */
export type ContextKind = 'course' | 'brief' | 'document' | 'selection' | 'files' | 'kit';
export type AgentContext = { id: string; kind: ContextKind; label: string; detail?: string | undefined; on: boolean; locked?: string | undefined };

const contextIcons: Record<ContextKind, (size: number) => ReactNode> = {
  course: (s) => <GraduationCap size={s} />,
  brief: (s) => <ClipboardText size={s} />,
  document: (s) => <FileText size={s} />,
  selection: (s) => <Quotes size={s} />,
  files: (s) => <FolderSimple size={s} />,
  kit: (s) => <Palette size={s} />,
};

export type AgentComposerProps = {
  docked: boolean;
  onDock: (docked: boolean) => void;
  /** What the editor holds: "document", "deck", "sheet". */
  subject: string;
  /** Everything that can go with the next message: course, brief, this document, the selection… */
  context: AgentContext[];
  onContext: (id: string, on: boolean) => void;
  threads: AgentThread[];
  /** Active conversation; null starts a new one. */
  thread: string | null;
  onThread: (id: string | null) => void;
  onSend: (text: string) => void;
  /** Starters shown in an empty docked pane. */
  suggestions?: string[] | undefined;
  /** Increment to open and focus the composer (⌘J, "Add to chat"). */
  wake?: number | undefined;
  /** The active conversation, rendered by the host. Omit when it is empty. */
  children?: ReactNode;
  /** Optional host preference port for the floating position. */
  preferences?: ShellPreferences | undefined;
};

type Pos = { x: number; y: number };
const POS_KEY = 'ek:agent:pos';
const readPos = (prefs: ShellPreferences | undefined): Pos => {
  try {
    const p = JSON.parse(readPref(prefs, POS_KEY) ?? 'null') as Pos | null;
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : { x: 0, y: 0 };
  } catch {
    return { x: 0, y: 0 };
  }
};

/**
 * DaFellow's composer, the same in every app. Floating, it rests as a small mark, opens into a
 * one-line bar, and becomes a conversation card once there is a thread; it can be dragged anywhere
 * over the canvas and collapsed back. Docked, it is a full-height pane beside the canvas.
 */
export function AgentComposer(p: AgentComposerProps) {
  const hasChat = !!p.children;
  const [collapsed, setCollapsed] = useState(!hasChat);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [picker, setPicker] = useState(false);
  const [ctxMenu, setCtxMenu] = useState(false);
  const [pos, setPos] = useState<Pos>(() => readPos(p.preferences));
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const dragged = useRef(false);

  const focusInput = () => requestAnimationFrame(() => input.current?.focus());
  useEffect(() => {
    if (!p.wake) return;
    setCollapsed(false);
    focusInput();
  }, [p.wake]);
  // A conversation that appears (sent, or picked from the list) opens the card.
  useEffect(() => {
    if (hasChat) setCollapsed(false);
  }, [hasChat, p.thread]);

  // Keep the floating composer inside the canvas when it changes size or the window shrinks.
  useLayoutEffect(() => {
    if (p.docked) return;
    const el = root.current, canvas = el?.closest<HTMLElement>('.ek-canvas');
    if (!el || !canvas) return;
    const r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    const dx = r.left < c.left + 8 ? c.left + 8 - r.left : r.right > c.right - 8 ? c.right - 8 - r.right : 0;
    const dy = r.top < c.top + 8 ? c.top + 8 - r.top : r.bottom > c.bottom - 8 ? c.bottom - 8 - r.bottom : 0;
    if (dx || dy) setPos((q) => ({ x: q.x + dx, y: q.y + dy }));
  });

  const startDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (p.docked || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('textarea, input, button:not([data-drag]), [role="menu"]')) return;
    const el = root.current, canvas = el?.closest<HTMLElement>('.ek-canvas');
    if (!el) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY, pos }, base = el.getBoundingClientRect(), bounds = canvas?.getBoundingClientRect();
    let moved = false, last = pos;
    const move = (ev: PointerEvent) => {
      let dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      if (bounds) {
        dx = Math.max(bounds.left + 8 - base.left, Math.min(bounds.right - 8 - base.right, dx));
        dy = Math.max(bounds.top + 8 - base.top, Math.min(bounds.bottom - 8 - base.bottom, dy));
      }
      last = { x: start.pos.x + dx, y: start.pos.y + dy };
      setPos(last);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      if (moved) {
        dragged.current = true;
        writePref(p.preferences, POS_KEY, JSON.stringify(last));
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  const resetPos = () => {
    setPos({ x: 0, y: 0 });
    writePref(p.preferences, POS_KEY, null);
  };

  const send = () => {
    const t = text.trim();
    if (!t) return;
    p.onSend(t);
    setText('');
    if (input.current) input.current.style.height = '';
  };
  const grow = (el: HTMLTextAreaElement, max: number) => {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  };
  // A blank bar folds back to the mark when the student clicks away.
  const onBlur = () => {
    setFocused(false);
    window.setTimeout(() => {
      if (root.current?.contains(document.activeElement) || picker || ctxMenu) return;
      if (!hasChat && !text.trim() && !p.docked) setCollapsed(true);
    }, 160);
  };

  const active = p.threads.find((t) => t.id === p.thread);
  const threadMenu = (
    <Menu open={picker} onClose={() => setPicker(false)} style={p.docked || hasChat ? { top: 'calc(100% + 4px)', left: 0, minWidth: 260 } : { bottom: 'calc(100% + 8px)', right: 0, minWidth: 260 }}>
      <MenuItem icon={<Plus size={15} />} label="New chat" active={!p.thread} onClick={() => { setPicker(false); p.onThread(null); focusInput(); }} />
      {p.threads.length > 0 && <MenuLabel>This {p.subject}</MenuLabel>}
      {p.threads.map((t) => (
        <MenuItem key={t.id} icon={<ChatCircle size={15} />} label={t.title} hint={t.when} active={t.id === p.thread} onClick={() => { setPicker(false); p.onThread(t.id); }} />
      ))}
    </Menu>
  );
  const sendButton = (
    <button type="button" className="ek-ag-send" aria-label={text.trim() ? 'Send' : 'Talk to DaFellow'} onMouseDown={(e) => e.preventDefault()} onClick={send}>
      {text.trim() ? <ArrowUp size={16} weight="bold" /> : <Waveform size={16} />}
    </button>
  );
  // Context chips: what goes with the next message. × leaves a part out; + Context adds it back.
  const shown = p.context.filter((c) => c.on);
  const selection = shown.find((c) => c.kind === 'selection');
  const chips = (
    <span className="ek-ag-chips">
      {shown.map((c) => (
        <span key={c.id} className={`ek-ag-chip is-${c.kind}`} title={c.detail ?? c.label}>
          {contextIcons[c.kind](13)}
          <span className="ek-ag-chip-label">{c.kind === 'selection' ? `“${c.label.length > 40 ? `${c.label.slice(0, 39)}…` : c.label}”` : c.label}</span>
          <button type="button" aria-label={`Leave out ${c.label}`} title="Leave this out" onMouseDown={(e) => e.preventDefault()} onClick={() => p.onContext(c.id, false)}><X size={11} /></button>
        </span>
      ))}
      <span className="ek-ag-ctx-wrap">
        <button type="button" className="ek-ag-ctx-btn" aria-expanded={ctxMenu} onMouseDown={(e) => e.preventDefault()} onClick={() => setCtxMenu((o) => !o)}><Plus size={12} /> Context</button>
        <Menu open={ctxMenu} onClose={() => setCtxMenu(false)} className="ek-ag-ctx-menu" style={{ bottom: 'calc(100% + 6px)', left: 0, minWidth: 300 }}>
          <MenuLabel>Context for this message</MenuLabel>
          {p.context.map((c) => (
            <MenuItem
              key={c.id}
              icon={c.locked ? <Lock size={15} /> : contextIcons[c.kind](15)}
              label={<span className="ek-ag-ctx-item"><strong>{c.kind === 'selection' ? 'Selection' : c.kind === 'brief' ? `Brief · ${c.label}` : c.label}</strong>{c.locked ?? c.detail ? <small>{c.locked ?? c.detail}</small> : null}</span>}
              hint={c.locked ? 'Off' : c.on ? 'On' : 'Off'}
              active={c.on}
              disabled={!!c.locked}
              onClick={() => p.onContext(c.id, !c.on)}
            />
          ))}
        </Menu>
      </span>
    </span>
  );
  const placeholder = selection ? 'What should DaFellow do with this?' : `Give DaFellow a task${p.docked ? '…' : ` for this ${p.subject}…`}`;
  const textarea = (max: number) => (
    <textarea
      ref={input}
      rows={1}
      value={text}
      placeholder={placeholder}
      aria-label="Message DaFellow"
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
      onChange={(e) => { setText(e.target.value); grow(e.target, max); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
        if (e.key === 'Escape') { e.preventDefault(); input.current?.blur(); }
      }}
    />
  );
  // Input for a conversation (floating card and docked pane): text on top, tools below.
  const inputCard = (
    <div className={`ek-ag-input${focused ? ' is-focused' : ''}`} onClick={() => input.current?.focus()}>
      <div className="ek-ag-attach-row">{chips}</div>
      {textarea(180)}
      <div className="ek-ag-tools">
        <button type="button" className="ek-ag-icon" aria-label="Add files or sources"><Plus size={16} /></button>
        <span className="ek-ag-fill" />
        <button type="button" className="ek-ag-icon" aria-label="Dictate"><Microphone size={16} /></button>
        {sendButton}
      </div>
    </div>
  );

  /* ---------------------------------------------------------------- docked */
  if (p.docked) {
    return (
      <div className="ek-ag is-docked" ref={root}>
        <div className="ek-ag-head">
          <FellowGlyph size={18} />
          <span className="ek-ag-thread-wrap">
            <button type="button" className="ek-ag-thread" onClick={() => setPicker((o) => !o)} aria-expanded={picker}>
              {active?.title ?? 'New chat'} <CaretDown size={11} />
            </button>
            {threadMenu}
          </span>
          <span className="ek-ag-fill" />
          <button type="button" className="ek-ag-icon" aria-label="New chat" title="New chat" onClick={() => { p.onThread(null); focusInput(); }}><Plus size={16} /></button>
          <button type="button" className="ek-ag-icon" aria-label="Float over the page" title="Float over the page" onClick={() => p.onDock(false)}><ArrowsOutSimple size={16} /></button>
          <button type="button" className="ek-ag-icon" aria-label="Close" title="Close" onClick={() => { p.onDock(false); setCollapsed(true); }}><X size={16} /></button>
        </div>
        <div className="ek-ag-body">
          {p.children ?? (
            <div className="ek-ag-empty">
              <FellowGlyph size={30} />
              <strong>What should we work on?</strong>
              <span>DaFellow sees this {p.subject}, its brief and your selection. Changes come back as suggestions you accept.</span>
              {p.suggestions?.map((s) => <button key={s} type="button" className="ek-ag-suggest" onClick={() => p.onSend(s)}>{s}</button>)}
            </div>
          )}
        </div>
        <div className="ek-ag-foot">{inputCard}</div>
      </div>
    );
  }

  /* -------------------------------------------------------------- floating */
  const style = { translate: `${pos.x}px ${pos.y}px` };
  if (collapsed) {
    return (
      <div className="ek-ag is-pill" ref={root} style={style}>
        <button
          type="button"
          data-drag
          className="ek-ag-pill"
          aria-label="DaFellow"
          title="DaFellow · drag to move"
          onPointerDown={startDrag}
          onClick={() => {
            if (dragged.current) { dragged.current = false; return; }
            setCollapsed(false);
            if (!hasChat) focusInput();
          }}
        >
          <FellowGlyph size={20} />
          {hasChat && <i className="ek-ag-dot" />}
        </button>
      </div>
    );
  }
  if (!hasChat) {
    return (
      <div className={`ek-ag is-bar${focused || text ? ' is-focused' : ''}`} ref={root} style={style}>
        <span className="ek-ag-grab" title="Drag to move · double-click to reset" onPointerDown={startDrag} onDoubleClick={resetPos} />
        <div className="ek-ag-bar" onPointerDown={startDrag}>
          <span className="ek-ag-mark"><FellowGlyph size={20} /></span>
          {textarea(120)}
          <span className="ek-ag-thread-wrap">
            <button type="button" className="ek-ag-thread" onMouseDown={(e) => e.preventDefault()} onClick={() => setPicker((o) => !o)} aria-expanded={picker}>
              {active?.title ?? 'New chat'} <CaretDown size={11} />
            </button>
            {threadMenu}
          </span>
          {sendButton}
        </div>
        <div className="ek-ag-tray">
          {chips}
          <span className="ek-ag-fill" />
          <button type="button" className="ek-ag-tray-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => p.onDock(true)}><SidebarSimple size={14} /> Dock</button>
        </div>
      </div>
    );
  }
  return (
    <div className="ek-ag is-chat" ref={root} style={style}>
      <span className="ek-ag-grab" title="Drag to move · double-click to reset" onPointerDown={startDrag} onDoubleClick={resetPos} />
      <div className="ek-ag-head" onPointerDown={startDrag}>
        <button type="button" className="ek-ag-icon" aria-label="Collapse" title="Collapse" onClick={() => setCollapsed(true)}><Minus size={16} /></button>
        <span className="ek-ag-thread-wrap">
          <button type="button" className="ek-ag-thread" onClick={() => setPicker((o) => !o)} aria-expanded={picker}>
            {active?.title ?? 'New chat'} <CaretDown size={11} />
          </button>
          {threadMenu}
        </span>
        <span className="ek-ag-fill" />
        <button type="button" className="ek-ag-icon" aria-label="Dock beside the page" title="Dock beside the page" onClick={() => p.onDock(true)}><SidebarSimple size={16} /></button>
      </div>
      <div className="ek-ag-body">{p.children}</div>
      <div className="ek-ag-foot">{inputCard}</div>
    </div>
  );
}

/** Accept or reject a suggested change while it is previewed in place. Same bar in every app. */
export function DecisionBar({ title, detail, onAccept, onReject, onRetry }: { title: string; detail?: string | undefined; onAccept: () => void; onReject: () => void; onRetry?: (() => void) | undefined }) {
  // No global shortcuts: Escape belongs to the top overlay (menus, palette) and ⌘Enter to the host composer.
  // Inside the bar, Escape only returns focus to the page; a decision always needs an explicit button.
  return (
    <div
      className="ek-decide"
      role="region"
      aria-label="Suggested change"
      aria-live="polite"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && e.target instanceof HTMLElement) {
          e.stopPropagation();
          e.target.blur();
        }
      }}
    >
      <FellowGlyph size={18} />
      <span className="ek-decide-text"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      {onRetry && <button type="button" className="ek-pill is-tonal is-small" onClick={onRetry}>Try again</button>}
      <button type="button" className="ek-pill is-tonal is-small" onClick={onReject}>Reject</button>
      <button type="button" className="ek-pill is-primary is-small" onClick={onAccept}>Accept</button>
    </div>
  );
}
