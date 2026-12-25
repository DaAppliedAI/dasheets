import { useState, type ReactNode } from 'react';
import { CaretDown } from './icons';
import { FellowGlyph, Menu } from './primitives';

/**
 * One labelled ribbon group. Groups are separated by hairlines; the DaFellow group is tinted.
 * Groups with `fold` collapse into a single menu button when the window is too narrow (as in Word).
 */
export function Group({ label, children, fellow, fold }: { label: string; children: ReactNode; fellow?: boolean; fold?: { icon: ReactNode; menu: (close: () => void) => ReactNode } }) {
  return (
    <div className={`ek-group${fellow ? ' is-fellow' : ''}${fold ? ' can-fold' : ''}`} role="group" aria-label={label}>
      <div className="ek-group-body">{children}</div>
      {fold && <div className="ek-group-folded"><Big icon={fold.icon} label={label} menu={fold.menu} /></div>}
      <span className="ek-group-label">{label}</span>
    </div>
  );
}

type ButtonProps = { icon: ReactNode; label: string; onClick?: (() => void) | undefined; disabled?: boolean | undefined; pressed?: boolean | undefined; title?: string | undefined };

/** Icon above label for primary commands. */
export function Big({ icon, label, onClick, disabled, pressed, title, menu }: ButtonProps & { menu?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="ek-big-wrap">
      <button type="button" className="ek-big" onMouseDown={(e) => e.preventDefault()} onClick={menu ? () => setOpen((o) => !o) : onClick} disabled={disabled} aria-pressed={pressed} aria-expanded={menu ? open : undefined} title={title ?? label}>
        <span className="ek-big-icon">{icon}</span>
        <span className="ek-big-label">
          {label}
          {menu && <CaretDown size={9} style={{ marginLeft: 3 }} />}
        </span>
      </button>
      {menu && (
        <Menu open={open} onClose={() => setOpen(false)} style={{ top: 'calc(100% + 4px)', left: 0 }}>
          {menu(() => setOpen(false))}
        </Menu>
      )}
    </span>
  );
}

/** A DaFellow action: round tile, same in every app. */
export function Fellow({ icon, label, onClick, disabled, title, kbd, mark }: ButtonProps & { kbd?: string; mark?: boolean }) {
  return (
    <button type="button" className={`ek-fellow${mark ? ' is-mark' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={onClick} disabled={disabled} title={title ?? label}>
      <span className="ek-fellow-icon">{icon}</span>
      <span className="ek-big-label">
        {label}
        {kbd && <small> {kbd}</small>}
      </span>
    </button>
  );
}

export function FellowMarkTile() {
  return <FellowGlyph size={22} cutout="#fcfbf7" />;
}

/** Dense icon button (B, I, U, alignment). */
export function Tool({ icon, label, onClick, disabled, pressed }: ButtonProps) {
  return (
    <button type="button" className="ek-tool" onMouseDown={(e) => e.preventDefault()} onClick={onClick} disabled={disabled} aria-pressed={pressed} aria-label={label} title={label}>
      {icon}
    </button>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <div className="ek-rows">{children}</div>;
}
export function Row({ children }: { children: ReactNode }) {
  return <div className="ek-row">{children}</div>;
}

/** A gallery card (styles, themes, layouts). */
export function Card({ label, children, pressed, onClick, title, width }: { label: string; children: ReactNode; pressed?: boolean; onClick: () => void; title?: string; width?: number }) {
  return (
    <button type="button" className="ek-card" aria-pressed={pressed} onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={title ?? label} style={width ? { width } : undefined}>
      <span className="ek-card-sample">{children}</span>
      <span className="ek-card-label">{label}</span>
    </button>
  );
}
