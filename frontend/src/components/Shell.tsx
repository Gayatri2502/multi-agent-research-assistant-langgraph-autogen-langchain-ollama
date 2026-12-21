import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { Bell, ChevronRight, FlaskConical, Gauge, Laptop, Moon, PanelLeftClose, PanelLeftOpen, Search, Server, Settings2, Sparkles, Sun } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { ACTIVE, api, STATUS_TEXT, type Config, type RunSummary } from '../lib/api';
import { page, rise, spring, stagger } from '../lib/motion';
import { useTheme, type ThemeChoice } from '../lib/theme';
import { Button, cx, GlassCard, LoadingPage, MenuItem, Modal, Popover, Segmented } from './ui';

interface Ctx { config: Config | null; reload(): Promise<void>; runs: RunSummary[]; refreshRuns(): Promise<void>; runsError: string; setRuns(r: RunSummary[]): void }
const AppContext = createContext<Ctx>({ config: null, reload: async () => undefined, runs: [], refreshRuns: async () => undefined, runsError: '', setRuns: () => undefined });
export const useConfig = () => useContext(AppContext);
export const useRuns = () => { const { runs, refreshRuns, runsError, setRuns } = useContext(AppContext); return { runs, refreshRuns, runsError, setRuns }; };

const NAV = [
  { to: '/', label: 'Research', icon: Sparkles },
  { to: '/playground', label: 'Playground', icon: FlaskConical },
  { to: '/evaluate', label: 'Evaluate', icon: Gauge },
] as const;

function pageTitle(path: string) {
  if (path.startsWith('/runs/')) return 'Brief';
  return NAV.find(n => n.to !== '/' && path.startsWith(n.to))?.label ?? 'Research';
}

export function Shell() {
  const [config, setConfig] = useState<Config | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsError, setRunsError] = useState('');
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('research:sidebar') === 'collapsed');
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const location = useLocation();
  const outlet = useOutlet();

  const reload = useCallback(async () => {
    try { setConfig(await api.config()); setState('ready'); } catch { setState('offline'); }
  }, []);
  const refreshRuns = useCallback(async () => {
    try { setRuns(await api.runs()); setRunsError(''); } catch (e) { setRunsError((e as Error).message); }
  }, []);
  useEffect(() => { void reload(); const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  const anyActive = runs.some(r => ACTIVE.includes(r.status));
  useEffect(() => {
    if (state !== 'ready') return;
    void refreshRuns();
    const t = setInterval(refreshRuns, anyActive ? 4000 : 20000);
    return () => clearInterval(t);
  }, [state, refreshRuns, anyActive, location.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(o => !o); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  function toggleSidebar() {
    setCollapsed(c => { localStorage.setItem('research:sidebar', c ? 'open' : 'collapsed'); return !c; });
  }

  const ctx = useMemo(() => ({ config, reload, runs, refreshRuns, runsError, setRuns }), [config, reload, runs, refreshRuns, runsError]);
  const status = state === 'offline' ? { tone: 'bg-bad', text: 'Backend offline' } : !config ? { tone: 'bg-fog', text: 'Connecting…' }
    : config.ollama.ready ? { tone: 'bg-good', text: config.ollama.model } : { tone: 'bg-warn', text: 'Model not installed' };

  return (
    <AppContext.Provider value={ctx}>
      <Ambient />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 btn">Skip to content</a>
      <LayoutGroup id="nav">
        <Sidebar collapsed={collapsed} onToggle={toggleSidebar} runs={runs} status={status} />
        <div className="transition-[padding] duration-500 ease-[cubic-bezier(.22,1,.36,1)] lg:pl-[var(--sb)] pb-28 lg:pb-10"
          style={{ ['--sb' as string]: collapsed ? '104px' : '284px' }}>
          <TopBar title={pageTitle(location.pathname)} runs={runs} status={status}
            onSearch={() => setSearchOpen(true)} onSettings={() => setSettingsOpen(true)} />
          <main id="main" className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
            {state === 'offline' ? <Connect onRetry={reload} /> : state === 'loading' ? <LoadingPage /> : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={location.pathname} variants={page} initial="initial" animate="enter" exit="exit">{outlet}</motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>
        <TabBar />
      </LayoutGroup>
      <SearchRuns open={searchOpen} onClose={() => setSearchOpen(false)} runs={runs} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} config={config} state={state} onRetry={reload} />
    </AppContext.Provider>
  );
}

/* Ambient light behind the glass. It follows the cursor a little, and stays still for reduced motion or touch. */
function Ambient() {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 40, damping: 20 }), sy = useSpring(my, { stiffness: 40, damping: 20 });
  const x2 = useTransform(sx, v => -v * 0.6), y2 = useTransform(sy, v => -v * 0.6);
  useEffect(() => {
    if (reduce || window.matchMedia('(pointer: coarse)').matches) return;
    const onMove = (e: PointerEvent) => { mx.set((e.clientX / innerWidth - 0.5) * 40); my.set((e.clientY / innerHeight - 0.5) * 30); };
    addEventListener('pointermove', onMove, { passive: true });
    return () => removeEventListener('pointermove', onMove);
  }, [reduce, mx, my]);
  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
      <motion.div style={{ x: sx, y: sy, background: 'radial-gradient(closest-side, var(--ambient-1), transparent)' }} className="absolute -top-[20vh] left-[8vw] w-[70vw] h-[70vh] rounded-full" />
      <motion.div style={{ x: x2, y: y2, background: 'radial-gradient(closest-side, var(--ambient-2), transparent)' }} className="absolute top-[30vh] -right-[15vw] w-[60vw] h-[70vh] rounded-full" />
      <motion.div style={{ x: sx, y: y2, background: 'radial-gradient(closest-side, var(--ambient-3), transparent)' }} className="absolute -bottom-[25vh] left-[20vw] w-[55vw] h-[55vh] rounded-full" />
      <div className="absolute inset-0 opacity-[0.35] dark:opacity-[0.25] [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
    </div>
  );
}

function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="9" style={{ fill: 'var(--inverse)' }} />
      <g style={{ fill: 'var(--on-inverse)', stroke: 'var(--on-inverse)' }}>
        <circle cx="10" cy="10" r="3" stroke="none" /><circle cx="22" cy="10" r="3" stroke="none" /><circle cx="16" cy="22" r="3.5" stroke="none" />
        <path d="M10 10L16 22L22 10" strokeWidth="1.5" fill="none" />
      </g>
    </svg>
  );
}

type Status = { tone: string; text: string };

function Sidebar({ collapsed, onToggle, runs, status }: { collapsed: boolean; onToggle(): void; runs: RunSummary[]; status: Status }) {
  const recent = runs.slice(0, 5);
  return (
    <motion.aside animate={{ width: collapsed ? 76 : 256 }} transition={spring} aria-label="Sidebar"
      className="glass-strong hidden lg:flex fixed left-3 top-3 bottom-3 z-30 flex-col rounded-[26px] p-3 overflow-hidden">
      <Link to="/" className="flex items-center gap-2.5 h-11 px-[10px] rounded-2xl font-display font-semibold tracking-tight">
        <Logo />
        <AnimatePresence initial={false}>{!collapsed && <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} className="whitespace-nowrap text-[1.02rem]">Research Studio</motion.span>}</AnimatePresence>
      </Link>
      <nav aria-label="Main" className="mt-5 flex flex-col gap-1">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} title={collapsed ? label : undefined}
            className={({ isActive }) => cx('relative flex items-center gap-3 h-11 px-[15px] rounded-2xl text-[0.92rem] font-semibold transition-colors', isActive ? 'text-ink' : 'text-ash hover:text-ink')}>
            {({ isActive }) => (<>
              {isActive && <motion.span layoutId="side-pill" transition={spring} className="absolute inset-0 rounded-2xl bg-mist border border-line shadow-[inset_0_1px_0_var(--highlight)]" />}
              <Icon size={18} className="relative shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
              {!collapsed && <span className="relative whitespace-nowrap">{label}</span>}
            </>)}
          </NavLink>
        ))}
      </nav>
      <AnimatePresence initial={false}>
        {!collapsed && recent.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0 }} className="mt-7 min-h-0 overflow-y-auto no-scrollbar">
            <p className="eyebrow px-[15px] mb-1.5">Recent</p>
            <ul className="space-y-0.5">
              {recent.map(r => (
                <li key={r.id}>
                  <NavLink to={`/runs/${r.id}`} className={({ isActive }) => cx('flex items-center gap-2.5 rounded-xl px-[15px] py-2 text-[0.83rem] transition-colors', isActive ? 'bg-mist text-ink' : 'text-ash hover:text-ink hover:bg-mist')}>
                    <Dot status={r.status} /><span className="truncate">{r.title || r.topic}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-auto pt-3 space-y-1">
        <div title={status.text} className={cx('flex items-center gap-2.5 h-10 rounded-xl text-xs text-ash', collapsed ? 'justify-center' : 'px-[15px]')}>
          <span className="relative flex size-2 shrink-0"><span className={cx('absolute inset-0 rounded-full', status.tone)} /><span className={cx('absolute inset-0 rounded-full animate-ping opacity-50', status.tone)} /></span>
          {!collapsed && <span className="truncate font-medium">{status.text}</span>}
        </div>
        <Button variant="ghost" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
          className={cx('w-full !justify-start h-10 !rounded-xl', collapsed ? '!justify-center !px-0' : '!px-[15px]')}>
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /><span>Collapse</span></>}
        </Button>
      </div>
    </motion.aside>
  );
}

function Dot({ status }: { status: RunSummary['status'] }) {
  const tone = status === 'completed' ? 'bg-good' : ['failed', 'needs_review', 'rejected'].includes(status) ? 'bg-bad' : status === 'awaiting_approval' ? 'bg-inverse' : 'bg-fog';
  return <span className={cx('size-1.5 rounded-full shrink-0', tone, ACTIVE.includes(status) && 'animate-pulse')} aria-label={STATUS_TEXT[status]} />;
}

function TopBar({ title, runs, status, onSearch, onSettings }: { title: string; runs: RunSummary[]; status: Status; onSearch(): void; onSettings(): void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(scrollY > 8); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  return (
    <div className="sticky top-0 z-20 px-3 lg:pl-0 lg:pr-3 pt-3">
      <motion.header animate={{ y: 0, opacity: 1 }} initial={{ y: -12, opacity: 0 }} transition={spring}
        className={cx('mx-auto max-w-[1240px] lg:mx-5 xl:mx-auto flex items-center gap-2 h-14 pl-4 pr-2 rounded-[22px] transition-[background-color,box-shadow,border-color] duration-300',
          scrolled ? 'glass-strong' : 'border border-transparent')}>
        <Link to="/" className="lg:hidden mr-1" aria-label="Research Studio home"><Logo size={26} /></Link>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }}
            className="font-display font-semibold tracking-tight text-[1.02rem]">{title}</motion.span>
        </AnimatePresence>
        <span className="lg:hidden ml-1 flex items-center gap-1.5 text-xs text-ash min-w-0"><span className={cx('size-1.5 rounded-full shrink-0', status.tone)} /><span className="truncate max-w-[9rem] hidden sm:inline">{status.text}</span></span>
        <div className="ml-auto flex items-center gap-1">
          <button onClick={onSearch} className="hidden md:flex items-center gap-2 h-9 pl-3 pr-2 w-60 rounded-full bg-mist border border-line text-sm text-fog hover:text-ash transition-colors">
            <Search size={15} /><span>Search briefs</span><kbd className="ml-auto text-[0.7rem] font-sans font-semibold border border-line rounded-md px-1.5 py-0.5">⌘K</kbd>
          </button>
          <Button variant="ghost" icon className="md:hidden" aria-label="Search briefs" onClick={onSearch}><Search size={17} /></Button>
          <Notifications runs={runs} />
          <ThemeMenu />
          <Button variant="ghost" icon aria-label="Settings" onClick={onSettings}><Settings2 size={17} /></Button>
        </div>
      </motion.header>
    </div>
  );
}

function Notifications({ runs }: { runs: RunSummary[] }) {
  const navigate = useNavigate();
  const waiting = runs.filter(r => r.status === 'awaiting_approval');
  const working = runs.filter(r => ACTIVE.includes(r.status));
  const items = [...waiting, ...working].slice(0, 8);
  return (
    <Popover label="Notifications" width="w-80" trigger={({ open, toggle }) => (
      <Button variant="ghost" icon aria-label={`Notifications${waiting.length ? `, ${waiting.length} waiting for review` : ''}`} aria-expanded={open} onClick={toggle} className="relative">
        <Bell size={17} />
        <AnimatePresence>{waiting.length > 0 && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}
            className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-inverse text-on-inverse text-[0.62rem] font-bold flex items-center justify-center num">{waiting.length}</motion.span>
        )}</AnimatePresence>
      </Button>
    )}>
      {close => (<>
        <p className="px-3 pt-2 pb-1.5 eyebrow">Needs attention</p>
        {!items.length ? <p className="px-3 pb-3 text-sm text-ash">Nothing is waiting for you. Briefs that need your review appear here.</p>
          : items.map(r => (
            <MenuItem key={r.id} onSelect={() => { close(); navigate(`/runs/${r.id}`); }}>
              <Dot status={r.status} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title || r.topic}</span><span className="block text-xs text-ash">{STATUS_TEXT[r.status]}</span></span>
              <ChevronRight size={14} className="text-fog" />
            </MenuItem>
          ))}
      </>)}
    </Popover>
  );
}

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Laptop },
];

function ThemeMenu() {
  const { choice, theme, setChoice } = useTheme();
  return (
    <Popover label="Appearance" width="w-44" trigger={({ open, toggle }) => (
      <Button variant="ghost" icon aria-label="Appearance" aria-expanded={open} onClick={toggle}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.25 }} className="flex">
            {theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}
          </motion.span>
        </AnimatePresence>
      </Button>
    )}>
      {close => THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <MenuItem key={value} active={choice === value} onSelect={() => { setChoice(value); close(); }}>
          <Icon size={15} /><span className="flex-1">{label}</span>{choice === value && <span className="size-1.5 rounded-full bg-inverse" />}
        </MenuItem>
      ))}
    </Popover>
  );
}

/* Floating tab bar for phones and tablets. */
function TabBar() {
  return (
    <nav aria-label="Main" className="lg:hidden fixed bottom-4 inset-x-0 z-30 flex justify-center px-4">
      <div className="glass-strong flex items-center gap-1 p-1.5 rounded-full">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('relative flex items-center gap-2 h-11 px-4 rounded-full text-sm font-semibold transition-colors', isActive ? 'text-ink' : 'text-ash')}>
            {({ isActive }) => (<>
              {isActive && <motion.span layoutId="tab-pill" transition={spring} className="absolute inset-0 rounded-full bg-mist border border-line" />}
              <Icon size={18} className="relative" />
              <span className="relative">{label}</span>
            </>)}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function SearchRuns({ open, onClose, runs }: { open: boolean; onClose(): void; runs: RunSummary[] }) {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  useEffect(() => { if (open) setQ(''); }, [open]);
  const hits = runs.filter(r => (r.title + ' ' + r.topic).toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  function go(id: string) { onClose(); navigate(`/runs/${id}`); }
  return (
    <Modal open={open} onClose={onClose} title="Search briefs" width="max-w-lg">
      <form onSubmit={e => { e.preventDefault(); if (hits[0]) go(hits[0].id); }}>
        <label className="relative block">
          <span className="sr-only">Search by title or question</span>
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fog" />
          <input data-autofocus className="field !pl-10 !rounded-2xl text-[0.95rem]" placeholder="Title or research question" value={q} onChange={e => setQ(e.target.value)} />
        </label>
      </form>
      <motion.ul variants={stagger} initial="hidden" animate="show" className="mt-3 space-y-0.5 max-h-[50vh] overflow-y-auto">
        {!hits.length && <li className="text-ash px-2 py-3">{runs.length ? 'No brief matches.' : 'No briefs yet. Start one on the Research page.'}</li>}
        {hits.map(r => (
          <motion.li key={r.id} variants={rise}>
            <button onClick={() => go(r.id)} className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-mist transition-colors">
              <Dot status={r.status} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title || r.topic}</span>
                <span className="block text-xs text-ash">{STATUS_TEXT[r.status]} · {new Date(r.created_at).toLocaleDateString()}</span></span>
              <ChevronRight size={14} className="text-fog" />
            </button>
          </motion.li>
        ))}
      </motion.ul>
    </Modal>
  );
}

function SettingsPanel({ open, onClose, config, state, onRetry }: { open: boolean; onClose(): void; config: Config | null; state: string; onRetry(): Promise<void> }) {
  const { choice, setChoice } = useTheme();
  return (
    <Modal open={open} onClose={onClose} title="Settings" width="max-w-lg">
      <div className="space-y-5">
        <section>
          <p className="label">Appearance</p>
          <Segmented label="Appearance" value={choice} onChange={setChoice}
            options={THEME_OPTIONS.map(({ value, label, icon: Icon }) => ({ value, label: <><Icon size={14} />{label}</> }))} />
        </section>
        <section className="well p-4 space-y-2">
          <p className="flex items-center gap-2 font-semibold"><Server size={15} />Local workspace</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-ash">Backend</dt><dd className="font-mono text-xs self-center truncate">{localStorage.getItem('research:backend') || location.origin}</dd>
            <dt className="text-ash">Status</dt><dd>{state === 'ready' ? 'Connected' : state === 'offline' ? 'Offline' : 'Connecting…'}{config && ` · v${config.version}`}</dd>
            {config && <><dt className="text-ash">Model</dt><dd>{config.ollama.ready ? config.ollama.model : config.ollama.message}</dd>
              <dt className="text-ash">Databases</dt><dd>{Object.values(config.providers).map(p => `${p.label}${p.available ? '' : ' (needs key)'}`).join(' · ')}</dd></>}
          </dl>
          <p className="text-xs text-ash pt-1">Runs, briefs and approval checkpoints stay in <code className="font-mono">.research/</code> on the computer running the backend.</p>
        </section>
        <BackendForm onConnected={async () => { await onRetry(); onClose(); }} />
      </div>
    </Modal>
  );
}

function BackendForm({ onConnected }: { onConnected(): Promise<void> }) {
  const [url, setUrl] = useState(localStorage.getItem('research:backend') || 'http://127.0.0.1:8002');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try { await api.config(url.replace(/\/$/, '')); localStorage.setItem('research:backend', url.replace(/\/$/, '')); setError(''); await onConnected(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); void connect(); }}>
      <label className="block"><span className="label">Backend address</span>
        <div className="flex gap-2"><input className="field font-mono text-sm" value={url} onChange={e => setUrl(e.target.value)} /><Button variant="primary" type="submit" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</Button></div>
      </label>
      {error && <p className="text-sm text-bad">{error} If the backend is running, your browser may be blocking local network access for this site; allow it when asked.</p>}
    </form>
  );
}

function Connect({ onRetry }: { onRetry: () => Promise<void> }) {
  const hosted = location.hostname.endsWith('vercel.app');
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="grid lg:grid-cols-[1.15fr_1fr] gap-8 lg:gap-12 items-start pt-4">
      <motion.section variants={rise}>
        <p className="eyebrow mb-3">LangGraph · AutoGen · LangChain · Ollama</p>
        <h1 className="font-display text-[2.4rem] sm:text-[3.2rem] leading-[1.02] font-bold tracking-[-0.04em] mb-5 max-w-[16ch]">A research team that runs on your own computer.</h1>
        <p className="text-ash text-[1.05rem] leading-relaxed max-w-prose mb-8">Research Studio searches arXiv, Semantic Scholar and OpenAlex, has three local AI agents read the abstracts, checks every citation against the original text, and stops for your approval before anything is final. The models run in Ollama on your machine, so this page needs your local backend.</p>
        <motion.ul variants={stagger} className="grid sm:grid-cols-3 gap-3 text-sm">
          {[['Real sources', 'Only retrieved abstracts. A failed search never turns into invented papers.'],
            ['Checked citations', 'Every quote is resolved to the exact source passage by code, not by the model.'],
            ['Your decision', 'The workflow pauses until you approve or reject the brief.']].map(([t, d]) => (
            <GlassCard key={t} lift className="p-4"><p className="font-semibold mb-1">{t}</p><p className="text-ash leading-snug">{d}</p></GlassCard>
          ))}
        </motion.ul>
      </motion.section>
      <GlassCard className="p-6 sm:p-7 space-y-5">
        <h2 className="font-display font-semibold text-xl tracking-tight">{hosted ? 'Connect your local backend' : 'The backend is not running'}</h2>
        <ol className="text-sm space-y-3 text-graphite">
          {[<>Install <a className="underline" href="https://ollama.com" target="_blank" rel="noreferrer">Ollama</a>, then run <code className="bg-mist border border-line px-1.5 py-0.5 rounded-md font-mono text-xs">ollama pull nemotron-3-nano:4b</code></>,
            <>Clone the repository and run <code className="bg-mist border border-line px-1.5 py-0.5 rounded-md font-mono text-xs">./run.sh</code></>,
            <>{hosted ? 'Enter its address below.' : 'Reload this page.'}</>].map((step, i) => (
            <li key={i} className="flex gap-3"><span className="size-6 shrink-0 rounded-full bg-mist border border-line text-xs font-bold flex items-center justify-center num">{i + 1}</span><span className="pt-0.5">{step}</span></li>
          ))}
        </ol>
        <BackendForm onConnected={onRetry} />
      </GlassCard>
    </motion.div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <motion.section variants={rise} className="space-y-3"><div className="flex flex-wrap items-end justify-between gap-3"><h2 className="font-display font-semibold text-[1.15rem] tracking-tight">{title}</h2>{aside}</div>{children}</motion.section>;
}
