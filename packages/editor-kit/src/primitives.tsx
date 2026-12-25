import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CaretDown } from './icons';

/**
 * DaFellow mark. Provenance: dafellow-platform packages/ui/src/fellow-mark.tsx.
 * Replace with the platform UI kit export once published.
 */
export function FellowGlyph({ size = 16, cutout = '#fcfbf7' }: { size?: number; cutout?: string }) {
  return (
    <svg viewBox="0 0 88 88" width={size} height={size} aria-hidden="true">
      <path transform="translate(4.99 7.98)" fill="currentColor" d="M45.35 0l-39.82 0c-3.1 0-5.53 2.31-5.53 5.57l0 60.9c0 3.16 2.43 5.53 5.53 5.53l39.71 0c17.68 0 32.94-15.19 32.94-35.88 0-22.19-14.96-36.12-32.83-36.12" />
      <path transform="translate(20.28 22.5)" fill={cutout} d="M34.34 0l-31.75 0c-1.52 0-2.59 1.12-2.59 2.6l0 5.67c0 1.48 1.11 2.5 2.59 2.5l6.82 0c1.56 0 2.66 1.1 2.66 2.53l0 9.02c0 1.61-1.24 2.71-2.77 2.71l-5.82 0c-1.55 0-2.61 1.16-2.61 2.53l0 13.88c0 1.51 1.2 2.62 2.66 2.62l28.62 0c12.47 0 21.87-9.63 21.87-22.43 0.08-13.68-9.11-21.63-19.68-21.63" />
      <path transform="translate(39.5 37.29)" fill="currentColor" d="M4.26005 15.23c-1.13053 0.00803-2.21723-0.43683-3.01759-1.23532-0.80037-0.79848-1.24778-1.88413-1.24241-3.01468l0-6.64c0-2.43 1.83-4.34 4.26-4.34 2.43 0 4.26 1.85 4.26 4.13l0 6.79c0 2.37-1.98 4.31-4.26 4.31m17.33 0c-2.43 0-4.29-1.94-4.29-4.31l0-6.58c0-2.43 1.86-4.34 4.29-4.34 2.4 0 4.26 1.85 4.26001 4.18l0 6.71c0 2.4-2.03 4.34-4.26001 4.34" />
    </svg>
  );
}

/** Close a popover on outside pointer-down or Escape. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open, onClose]);
  return ref;
}

export function Menu({ open, onClose, children, style, className }: { open: boolean; onClose: () => void; children: ReactNode; style?: CSSProperties; className?: string }) {
  const ref = useDismiss(open, onClose);
  if (!open) return null;
  return (
    <div ref={ref} className={`ek-menu${className ? ` ${className}` : ''}`} role="menu" style={style} data-keep-editing>
      {children}
    </div>
  );
}

export function MenuItem({ icon, label, hint, onClick, active, disabled }: { icon?: ReactNode; label: ReactNode; hint?: ReactNode; onClick?: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" role="menuitem" className="ek-menu-item" data-active={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {icon && <span className="ek-menu-icon">{icon}</span>}
      <span className="ek-menu-label">{label}</span>
      {hint && <small>{hint}</small>}
    </button>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="ek-menu-group">{children}</p>;
}

export function Swatches({ colors, value, onPick, allowNone }: { colors: Record<string, string>; value?: string | undefined; onPick: (token: string | null) => void; allowNone?: boolean }) {
  return (
    <div className="ek-swatches">
      {allowNone && <button type="button" className="ek-swatch is-none" title="None" aria-label="None" aria-pressed={!value} onClick={() => onPick(null)} />}
      {Object.entries(colors).map(([name, hex]) => (
        <button key={name} type="button" className="ek-swatch" title={name} aria-label={name} aria-pressed={value === `$${name}`} style={{ background: hex }} onClick={() => onPick(`$${name}`)} />
      ))}
    </div>
  );
}

/** A labelled dropdown that keeps the editor selection while open. */
export function Drop({ label, value, children, width, align = 'left', title }: { label?: string; value: ReactNode; children: (close: () => void) => ReactNode; width?: number; align?: 'left' | 'right'; title?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="ek-drop-wrap">
      {label && <span className="ek-drop-label">{label}</span>}
      <button type="button" className="ek-drop" style={width ? { width } : undefined} aria-expanded={open} title={title} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        <span className="ek-drop-value">{value}</span>
        <CaretDown size={11} />
      </button>
      <Menu open={open} onClose={() => setOpen(false)} style={{ top: 'calc(100% + 6px)', [align]: 0 }}>
        {children(() => setOpen(false))}
      </Menu>
    </span>
  );
}
