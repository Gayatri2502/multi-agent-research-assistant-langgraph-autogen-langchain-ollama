import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorNote, StatusBadge } from '../components/common';
import { Section, useConfig } from '../components/Shell';
import { api, pct, type Provider, type RunSummary, type Settings } from '../lib/api';

export function loadPlaygroundSettings(defaults: Settings): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('research:settings') ?? '{}') }; } catch { return defaults; }
}

export function ResearchPage() {
  const { config } = useConfig();
  const navigate = useNavigate();
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<'local' | 'extractive'>(config?.ollama.ready ? 'local' : 'extractive');
  const [limit, setLimit] = useState(5);
  const [providers, setProviders] = useState<Provider[]>(['arxiv', 'semantic_scholar']);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  useEffect(() => { void api.runs().then(setRuns).catch(e => setError(e.message)); }, []);
  if (!config) return null;

  async function start() {
    setBusy(true); setError('');
    try {
      const settings = { ...loadPlaygroundSettings(config!.defaults), limit, providers };
      const run = await api.start(topic, mode, settings);
      navigate(`/runs/${run.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  async function remove(id: string) {
    if (!confirm('Delete this run and its brief?')) return;
    await api.remove(id); setRuns(runs.filter(r => r.id !== id));
  }
  const shown = runs.filter(r => (r.title + r.topic).toLowerCase().includes(filter.toLowerCase()));
  const toggle = (p: Provider) => setProviders(providers.includes(p) ? providers.filter(x => x !== p) : [...providers, p]);

  return (
    <div className="space-y-12">
      <section className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
        <div>
          <h1 className="font-serif text-[2.6rem] leading-[1.1] mb-3 max-w-[20ch]">What do you want to understand?</h1>
          <p className="text-graphite max-w-prose mb-5">Name a research question. The team finds papers, reads their abstracts and drafts a cited brief that you check before approving.</p>
          <form onSubmit={e => { e.preventDefault(); void start(); }} className="space-y-3">
            <label htmlFor="topic" className="sr-only">Research topic</label>
            <textarea id="topic" rows={2} value={topic} maxLength={500} onChange={e => setTopic(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (topic.trim().length >= 3) void start(); } }}
              placeholder="e.g. How are retrieval-augmented generation systems evaluated?"
              className="field !rounded-xl !p-4 font-serif text-xl resize-none" />
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-dark" disabled={busy || topic.trim().length < 3}>{busy ? 'Starting…' : mode === 'local' ? 'Start research' : 'Collect abstracts'}</button>
              <span className="text-sm text-ash">{mode === 'local' ? 'Usually 3–10 minutes with a 4B model on a laptop.' : 'Takes a few seconds. No AI.'}</span>
            </div>
            <ErrorNote>{error}</ErrorNote>
          </form>
        </div>
        <aside className="card p-5 space-y-4 text-sm">
          <fieldset>
            <legend className="label">How to work</legend>
            <label className="flex gap-2 items-start py-1"><input type="radio" name="mode" className="mt-1 accent-black" checked={mode === 'local'} disabled={!config.ollama.ready} onChange={() => setMode('local')} />
              <span><strong>Research team</strong><span className="block text-ash">{config.ollama.ready ? `Agents write a cited brief with ${config.ollama.model}.` : config.ollama.message}</span></span></label>
            <label className="flex gap-2 items-start py-1"><input type="radio" name="mode" className="mt-1 accent-black" checked={mode === 'extractive'} onChange={() => setMode('extractive')} />
              <span><strong>Abstracts only</strong><span className="block text-ash">Retrieved abstracts side by side, no model.</span></span></label>
          </fieldset>
          <fieldset>
            <legend className="label">Search in</legend>
            {(Object.entries(config.providers) as [Provider, Config['providers'][Provider]][]).map(([id, p]) => (
              <label key={id} className="flex gap-2 items-center py-0.5">
                <input type="checkbox" className="accent-black" checked={providers.includes(id)} disabled={!p.available} onChange={() => toggle(id)} />
                {p.label}{!p.available && <span className="text-ash">(add OPENALEX_API_KEY)</span>}
              </label>
            ))}
          </fieldset>
          <label className="block"><span className="label">Papers to read: {limit}</span><input type="range" min={1} max={12} value={limit} onChange={e => setLimit(+e.target.value)} className="w-full accent-black" />
            <span className="text-xs text-ash">More papers widen coverage but slow a small local model.</span></label>
          <p className="text-xs text-ash">Agent instructions and model settings are in the <Link className="underline" to="/playground">Playground</Link>.</p>
        </aside>
      </section>

      <Section title="Your research" aside={runs.length > 4 && <input className="field !w-56 text-sm" placeholder="Filter" value={filter} onChange={e => setFilter(e.target.value)} />}>
        {!runs.length ? <p className="text-ash text-sm">Briefs you start appear here, with their review status and quality scores.</p> : (
          <ul className="card divide-y divide-line">
            {shown.map(r => (
              <li key={r.id} className="flex items-center gap-4 px-4 py-3">
                <Link to={`/runs/${r.id}`} className="flex-1 min-w-0">
                  <span className="block font-serif text-lg leading-snug truncate">{r.title || r.topic}</span>
                  <span className="text-xs text-ash num">{new Date(r.created_at).toLocaleString()} · {r.source_count} papers
                    {r.mode === 'local' && r.metrics?.support_score != null && <> · citation support {pct(r.metrics.support_score)}</>}
                    {!!r.metrics?.unverified_numbers?.length && <span className="text-bad"> · {r.metrics.unverified_numbers.length} numbers not found in sources</span>}</span>
                </Link>
                <StatusBadge run={r} />
                <button className="btn !p-2 !border-transparent text-ash hover:text-bad" aria-label="Delete run" onClick={() => remove(r.id)}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

type Config = NonNullable<ReturnType<typeof useConfig>['config']>;
