import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { api, type Config } from '../lib/api';

interface Ctx { config: Config | null; reload(): Promise<void> }
const ConfigContext = createContext<Ctx>({ config: null, reload: async () => undefined });
export const useConfig = () => useContext(ConfigContext);

export function Shell() {
  const [config, setConfig] = useState<Config | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const reload = useCallback(async () => {
    try { setConfig(await api.config()); setState('ready'); } catch { setState('offline'); }
  }, []);
  useEffect(() => { void reload(); const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  return (
    <ConfigContext.Provider value={{ config, reload }}>
      <header className="bg-white border-b border-line sticky top-0 z-10">
        <div className="max-w-[1240px] mx-auto px-5 flex items-center gap-6 h-14">
          <NavLink to="/" className="flex items-center gap-2 font-bold text-[1.05rem] tracking-tight">
            <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="7" /><circle cx="10" cy="10" r="3" fill="#fff" /><circle cx="22" cy="10" r="3" fill="#fff" /><circle cx="16" cy="22" r="3.5" fill="#fff" /><path d="M10 10L16 22L22 10" stroke="#fff" strokeWidth="1.5" fill="none" /></svg>
            Research Studio
          </NavLink>
          <nav className="flex gap-1 text-sm font-semibold" aria-label="Main">
            {[['/', 'Research'], ['/playground', 'Playground'], ['/evaluate', 'Evaluate']].map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `px-3 py-1.5 rounded-full ${isActive ? 'bg-black text-white' : 'text-ash hover:text-black'}`}>{label}</NavLink>
            ))}
          </nav>
          <span className="ml-auto text-xs text-ash hidden sm:flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${state === 'offline' ? 'bg-bad' : config?.ollama.ready ? 'bg-good' : 'bg-warn'}`} aria-hidden />
            {state === 'offline' ? 'Backend offline' : config ? (config.ollama.ready ? config.ollama.model : 'Model not installed') : 'Connecting…'}
          </span>
        </div>
      </header>
      <main className="max-w-[1240px] mx-auto px-5 py-8">
        {state === 'offline' ? <Connect onRetry={reload} /> : state === 'loading' ? <p className="text-ash">Connecting to the backend…</p> : <Outlet />}
      </main>
    </ConfigContext.Provider>
  );
}

function Connect({ onRetry }: { onRetry: () => Promise<void> }) {
  const [url, setUrl] = useState(localStorage.getItem('research:backend') || 'http://127.0.0.1:8002');
  const [error, setError] = useState('');
  const hosted = location.hostname.endsWith('vercel.app');
  async function connect() {
    try { await api.config(url.replace(/\/$/, '')); localStorage.setItem('research:backend', url.replace(/\/$/, '')); setError(''); await onRetry(); }
    catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="grid lg:grid-cols-[1.1fr_1fr] gap-10 items-start">
      <section>
        <h1 className="font-serif text-4xl leading-tight mb-4 max-w-[18ch]">A research team that runs on your own computer.</h1>
        <p className="text-graphite max-w-prose mb-6">Research Studio searches arXiv and Semantic Scholar, has three local AI agents read the abstracts, checks every citation against the original text, and stops for your approval before anything is final. The models run in Ollama on your machine, so this page needs your local backend.</p>
        <ConnectGraphic />
      </section>
      <section className="card p-6 space-y-4">
        <h2 className="font-bold text-lg">{hosted ? 'Connect your local backend' : 'The backend is not running'}</h2>
        <ol className="text-sm space-y-2 list-decimal pl-5 text-graphite">
          <li>Install <a className="underline" href="https://ollama.com" target="_blank" rel="noreferrer">Ollama</a>, then run <code className="bg-mist px-1 rounded">ollama pull nemotron-3-nano:4b</code></li>
          <li>Clone the repository and run <code className="bg-mist px-1 rounded">./run.sh</code></li>
          <li>{hosted ? 'Enter its address below.' : 'Reload this page.'}</li>
        </ol>
        <label className="block"><span className="label">Backend address</span><input className="field font-mono text-sm" value={url} onChange={e => setUrl(e.target.value)} /></label>
        <button className="btn btn-dark" onClick={connect}>Connect</button>
        {error && <p className="text-sm text-bad">{error} If the backend is running, your browser may be blocking local network access for this site; allow it when asked.</p>}
      </section>
    </div>
  );
}

function ConnectGraphic() {
  return (
    <ul className="grid sm:grid-cols-3 gap-3 text-sm">
      {[['Real sources', 'Only retrieved abstracts. A failed search never turns into invented papers.'],
        ['Checked citations', 'Every quote is resolved to the exact source passage by code, not by the model.'],
        ['Your decision', 'The workflow pauses until you approve or reject the brief.']].map(([t, d]) => (
        <li key={t} className="border-t-2 border-black pt-2"><p className="font-semibold">{t}</p><p className="text-ash">{d}</p></li>
      ))}
    </ul>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className="space-y-3"><div className="flex items-baseline justify-between gap-3"><h2 className="font-bold text-lg">{title}</h2>{aside}</div>{children}</section>;
}
