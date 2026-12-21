import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, type HTMLMotionProps } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { hover as hoverScale, pop, press, rise, snappy, spring } from '../lib/motion';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/* ------------------------------------------------------------------ cards */

/** Frosted card. Inside a stagger container it rises in turn; `lift` adds the hover elevation. */
export function GlassCard({ className, lift, children, ...rest }: HTMLMotionProps<'div'> & { lift?: boolean }) {
  return (
    <motion.div variants={rise} layout="position" whileHover={lift ? { y: -2, boxShadow: 'inset 0 1px 0 var(--highlight), var(--shadow-lift)' } : undefined}
      transition={spring} className={cx('glass', className)} {...rest}>
      {children}
    </motion.div>
  );
}

export function Kpi({ label, value, hint, tone, icon }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'warn'; icon?: ReactNode }) {
  return (
    <GlassCard lift className="p-4 sm:p-5 flex flex-col gap-1 min-w-0">
      <div className="flex items-center justify-between gap-2 text-ash">
        <span className="text-[0.78rem] font-semibold truncate">{label}</span>
        {icon && <span className="opacity-70 shrink-0">{icon}</span>}
      </div>
      <div className={cx('font-display text-[1.9rem] leading-none font-semibold tracking-tight num mt-1',
        tone === 'good' && 'text-good', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</div>
      {hint && <div className="text-xs text-ash leading-snug mt-1">{hint}</div>}
    </GlassCard>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <motion.header variants={rise} className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="font-display text-[2.1rem] sm:text-[2.6rem] leading-[1.05] font-bold tracking-[-0.035em]">{title}</h1>
        {children && <div className="text-ash text-[1.02rem] leading-relaxed mt-3 max-w-prose">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </motion.header>
  );
}

export function SectionTitle({ title, aside, sub }: { title: string; aside?: ReactNode; sub?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
      <div><h2 className="font-display text-[1.15rem] font-semibold tracking-tight">{title}</h2>{sub && <p className="text-sm text-ash">{sub}</p>}</div>
      {aside}
    </div>
  );
}

/* ---------------------------------------------------------------- buttons */

type ButtonProps = HTMLMotionProps<'button'> & { variant?: 'default' | 'primary' | 'ghost'; icon?: boolean; magnetic?: boolean };

/** Pill button with spring hover and press feedback. `magnetic` makes it lean toward the cursor (primary calls to action only). */
export function Button({ variant = 'default', icon, magnetic, className, children, disabled, ...rest }: ButtonProps) {
  const reduce = useReducedMotion();
  const x = useSpring(useMotionValue(0), snappy as never);
  const y = useSpring(useMotionValue(0), snappy as never);
  const pull = magnetic && !reduce && !disabled;
  return (
    <motion.button
      disabled={disabled}
      whileHover={disabled ? undefined : hoverScale}
      whileTap={disabled ? undefined : press}
      transition={snappy}
      style={pull ? { x, y } : undefined}
      onPointerMove={pull ? e => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set(((e.clientX - r.left) / r.width - 0.5) * 8);
        y.set(((e.clientY - r.top) / r.height - 0.5) * 6);
      } : undefined}
      onPointerLeave={pull ? () => { x.set(0); y.set(0); } : undefined}
      className={cx('btn', variant === 'primary' && 'btn-primary', variant === 'ghost' && 'btn-ghost', icon && 'btn-icon', className)}
      {...rest}
    >{children}</motion.button>
  );
}

/* ------------------------------------------------------- segmented / tabs */

export interface SegmentOption<T extends string> { value: T; label: ReactNode; disabled?: boolean; title?: string }

/** Segmented control with a sliding glass indicator. `kind="tabs"` exposes tab semantics; `radio` for a single choice. */
export function Segmented<T extends string>({ options, value, onChange, kind = 'radio', label, className, size = 'md' }: {
  options: SegmentOption<NoInfer<T>>[]; value: T; onChange(v: NoInfer<T>): void; kind?: 'tabs' | 'radio'; label: string; className?: string; size?: 'sm' | 'md';
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    for (let k = 1; k <= options.length; k++) {
      const j = (i + step * k + options.length) % options.length;
      if (!options[j].disabled) { onChange(options[j].value); refs.current[j]?.focus(); break; }
    }
  }
  return (
    <div role={kind === 'tabs' ? 'tablist' : 'radiogroup'} aria-label={label}
      className={cx('inline-flex items-center gap-0.5 p-1 rounded-full bg-mist border border-line', className)}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button key={o.value} ref={el => { refs.current[i] = el; }} type="button" disabled={o.disabled} title={o.title}
            role={kind === 'tabs' ? 'tab' : 'radio'} aria-selected={kind === 'tabs' ? on : undefined} aria-checked={kind === 'radio' ? on : undefined}
            tabIndex={on ? 0 : -1} onKeyDown={e => onKey(e, i)} onClick={() => onChange(o.value)}
            className={cx('relative rounded-full font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed outline-offset-1',
              size === 'sm' ? 'px-3 py-1 text-[0.8rem]' : 'px-4 py-1.5 text-[0.86rem]', on ? 'text-ink' : 'text-ash hover:text-ink')}>
            {on && <motion.span layoutId={`seg-${id}`} transition={spring} aria-hidden
              className="absolute inset-0 rounded-full bg-sheet border border-line shadow-[inset_0_1px_0_var(--highlight),0_1px_3px_rgba(0,0,0,.1)]" />}
            <span className="relative z-10 inline-flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- toggle */

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange(v: boolean): void; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 py-1.5 text-left disabled:opacity-45 disabled:cursor-not-allowed">
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>{description && <span className="block text-xs text-ash">{description}</span>}</span>
      <span className={cx('relative inline-flex h-[26px] w-[44px] shrink-0 rounded-full border transition-colors duration-300',
        checked ? 'bg-inverse border-transparent' : 'bg-mist border-line')}>
        <motion.span layout transition={snappy} aria-hidden
          className={cx('absolute top-[2px] size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)]', checked ? 'right-[2px] dark:bg-[#0a0a0a]' : 'left-[2px]')} />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ modal */

/** Layered glass modal: blurred backdrop, spring entrance, Escape and backdrop click dismiss, focus is kept inside. */
export function Modal({ open, onClose, title, children, footer, width = 'max-w-md' }: {
  open: boolean; onClose(): void; title: string; children: ReactNode; footer?: ReactNode; width?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>('[data-autofocus], input, button:not([aria-label="Close"]), a')?.focus(), 40);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex="0"]')].filter(x => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const [first, last] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; before?.focus?.(); };
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <motion.div aria-hidden className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-md" onClick={onClose} />
          <motion.div ref={panel} role="dialog" aria-modal="true" aria-label={title}
            initial={{ opacity: 0, scale: 0.94, y: 18 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.18 } }} transition={spring}
            className={cx('glass-strong relative w-full rounded-[26px] p-6', width)}>
            <div className="flex items-start justify-between gap-4 mb-4">
              <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
              <Button variant="ghost" icon aria-label="Close" onClick={onClose} className="-mr-2 -mt-1"><X size={16} /></Button>
            </div>
            <div className="text-sm">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 mt-6">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* -------------------------------------------------------------- dropdown */

/** Glass popover anchored to a trigger. Closes on outside click, Escape, or when an item calls close(). */
export function Popover({ trigger, children, align = 'right', width = 'w-72', label }: {
  trigger: (props: { open: boolean; toggle(): void }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: string; label: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div ref={root} className="relative">
      {trigger({ open, toggle: () => setOpen(o => !o) })}
      <AnimatePresence>
        {open && (
          <motion.div role="menu" aria-label={label} variants={pop} initial="hidden" animate="show" exit="exit"
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            className={cx('glass-strong absolute z-40 mt-2 rounded-[18px] p-1.5', width, align === 'right' ? 'right-0' : 'left-0')}>
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function MenuItem({ children, onSelect, active, href, newTab, disabled }: { children: ReactNode; onSelect?(): void; active?: boolean; href?: string; newTab?: boolean; disabled?: boolean }) {
  const cls = cx('flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-sm text-left transition-colors',
    disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-mist', active && 'font-semibold');
  if (href && !disabled) return <a role="menuitem" className={cls} href={href} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer' : undefined} onClick={onSelect}>{children}</a>;
  return <button role="menuitem" type="button" disabled={disabled} className={cls} onClick={onSelect}>{children}</button>;
}

/* ---------------------------------------------------------------- loading */

export function Skeleton({ className }: { className?: string }) {
  return <motion.div aria-hidden className={cx('rounded-[18px] bg-mist border border-line', className)}
    animate={{ opacity: [0.55, 1, 0.55] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} />;
}

export function LoadingPage() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-12 w-2/3 max-w-lg" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28" />)}</div>
      <Skeleton className="h-64" />
    </div>
  );
}

export { cx };
