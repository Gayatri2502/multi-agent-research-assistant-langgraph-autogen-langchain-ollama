import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, CheckCircle2, Clock3, FileText, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorNote, StatusBadge } from '../components/common';
import { useConfig, useRuns } from '../components/Shell';
import { Button, GlassCard, Kpi, Modal, Segmented, SectionTitle, Toggle } from '../components/ui';
import { ACTIVE, api, pct, type Provider, type RunSummary, type Settings } from '../lib/api';
import { rise, spring, stagger } from '../lib/motion';

export function loadPlaygroundSettings(defaults: Settings): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('research:settings') ?? '{}') }; } catch { return defaults; }
}

type Filter = 'all' | 'review' | 'approved' | 'issues';
const FILTERS: Record<Filter, (r: RunSummary) => boolean> = {
  all: () => true,
  review: r => r.status === 'awaiting_approval' || ACTIVE.includes(r.status),
  approved: r => r.status === 'completed',
  issues: r => ['failed', 'needs_review', 'rejected', 'cancelled'].includes(r.status),
};

export function ResearchPage() {
  const { config } = useConfig();
  const { runs, refreshRuns, runsError, setRuns } = useRuns();
  const navigate = useNavigate();
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<'local' | 'extractive'>(config?.ollama.ready ? 'local' : 'extractive');
  const [limit, setLimit] = useState(5);
  const [providers, setProviders] = useState<Provider[]>(() => config?.defaults.providers ?? ['arxiv', 'semantic_scholar', 'openalex']);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [pendingDelete, setPendingDelete] = useState<RunSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { void refreshRuns(); }, [refreshRuns]);
  if (!config) return null;

  async function start() {
    setBusy(true); setError('');
    try {
      const settings = { ...loadPlaygroundSettings(config!.defaults), limit, providers };
      const run = await api.start(topic, mode, settings);
      navigate(`/runs/${run.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true);
    try { await api.remove(pendingDelete.id); setRuns(runs.filter(r => r.id !== pendingDelete.id)); setPendingDelete(null); }
    catch (e) { setError((e as Error).message); setPendingDelete(null); }
    finally { setDeleting(false); }
  }
  const shown = runs.filter(r => FILTERS[filter](r) && (r.title + r.topic).toLowerCase().includes(query.toLowerCase()));
  const toggle = (p: Provider) => setProviders(providers.includes(p) ? providers.filter(x => x !== p) : [...providers, p]);
  const local = runs.filter(r => r.mode === 'local');
  const supported = local.map(r => r.metrics?.support_score).filter((v): v is number => typeof v === 'number');
  const counts = { review: runs.filter(FILTERS.review).length, approved: runs.filter(FILTERS.approved).length, issues: runs.filter(FILTERS.issues).length };

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-10">
      <section className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <div className="space-y-6">
          <motion.div variants={rise}>
            <p className="eyebrow mb-3">New brief</p>
            <h1 className="font-display text-[2.3rem] sm:text-[3.1rem] leading-[1.02] font-bold tracking-[-0.04em] max-w-[17ch]">What do you want to understand?</h1>
            <p className="text-ash text-[1.05rem] leading-relaxed max-w-prose mt-4">Name a research question. The team finds papers, reads their abstracts and drafts a cited brief that you check before approving.</p>
          </motion.div>
          <GlassCard className="p-2.5 !rounded-[26px]">
            <form onSubmit={e => { e.preventDefault(); void start(); }}>
              <label htmlFor="topic" className="sr-only">Research topic</label>
              <textarea id="topic" rows={3} value={topic} maxLength={500} onChange={e => setTopic(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (topic.trim().length >= 3) void start(); } }}
                placeholder="e.g. How are retrieval-augmented generation systems evaluated?"
                className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[1.2rem] leading-snug font-display tracking-tight placeholder:text-fog outline-none" />
              <div className="flex flex-wrap items-center gap-3 px-2 pb-1">
                <span className="text-xs text-ash flex items-center gap-1.5"><Clock3 size={13} />{mode === 'local' ? 'Usually 3–10 minutes with a 4B model on a laptop.' : 'Takes a few seconds. No AI.'}</span>
                <span className="ml-auto text-xs text-fog num hidden sm:inline">{topic.length}/500</span>
                <Button variant="primary" magnetic type="submit" disabled={busy || topic.trim().length < 3} className="!px-5">
                  {busy ? 'Starting…' : mode === 'local' ? 'Start research' : 'Collect abstracts'}<ArrowUpRight size={16} />
                </Button>
              </div>
            </form>
          </GlassCard>
          <ErrorNote>{error || runsError}</ErrorNote>
        </div>

        <GlassCard className="p-5 space-y-5 text-sm">
          <div>
            <p className="label">How to work</p>
            <Segmented label="How to work" value={mode} onChange={setMode} className="w-full [&>button]:flex-1"
              options={[{ value: 'local', label: 'Research team', disabled: !config.ollama.ready, title: config.ollama.ready ? undefined : config.ollama.message },
                { value: 'extractive', label: 'Abstracts only' }]} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={mode} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="text-xs text-ash mt-2 min-h-8">
                {mode === 'local' ? `Agents write a cited brief with ${config.ollama.model}.` : config.ollama.ready ? 'Retrieved abstracts side by side, no model.' : `Retrieved abstracts side by side, no model. ${config.ollama.message}`}
              </motion.p>
            </AnimatePresence>
          </div>
          <div>
            <p className="label">Search in</p>
            <div className="well px-3 py-1.5 divide-y divide-line">
              {(Object.entries(config.providers) as [Provider, { label: string; available: boolean }][]).map(([id, p]) => (
                <Toggle key={id} label={p.label} checked={providers.includes(id)} disabled={!p.available} onChange={() => toggle(id)}
                  description={!p.available ? 'Add OPENALEX_API_KEY to enable' : undefined} />
              ))}
            </div>
          </div>
          <label className="block">
            <span className="label flex justify-between"><span>Papers to read</span><span className="num text-ink">{limit}</span></span>
            <input type="range" min={1} max={12} value={limit} onChange={e => setLimit(+e.target.value)} className="w-full" />
            <span className="text-xs text-ash">More papers widen coverage but slow a small local model.</span>
          </label>
          <p className="text-xs text-ash">Agent instructions and model settings are in the <Link className="underline text-ink" to="/playground">Playground</Link>.</p>
        </GlassCard>
      </section>

      {runs.length > 0 && (
        <motion.section variants={stagger} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Kpi label="Briefs" value={String(runs.length)} hint={`${local.length} written by the research team`} icon={<FileText size={16} />} />
          <Kpi label="Needs you" value={String(counts.review)} hint="Waiting for review or still running" icon={<Clock3 size={16} />} />
          <Kpi label="Approved" value={String(counts.approved)} tone={counts.approved ? 'good' : undefined} hint="Final and exportable" icon={<CheckCircle2 size={16} />} />
          <Kpi label="Citation support" value={pct(supported.length ? supported.reduce((a, b) => a + b, 0) / supported.length : null)}
            hint="Average word support, research team runs" icon={<ShieldCheck size={16} />} />
        </motion.section>
      )}

      <motion.section variants={rise}>
        <SectionTitle title="Your research" aside={runs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented size="sm" label="Filter by status" value={filter} onChange={setFilter} options={[
              { value: 'all', label: 'All' }, { value: 'review', label: <>Needs you{counts.review > 0 && <span className="num text-ash">{counts.review}</span>}</> },
              { value: 'approved', label: 'Approved' }, { value: 'issues', label: 'Issues' }]} />
            <label className="relative">
              <span className="sr-only">Filter by title</span>
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fog" />
              <input className="field !w-48 !py-1.5 !pl-8 !rounded-full text-sm" placeholder="Filter" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
          </div>
        )} />
        {!runs.length ? (
          <GlassCard className="p-10 text-center">
            <p className="font-display text-lg font-semibold tracking-tight">No briefs yet</p>
            <p className="text-ash text-sm mt-1">Briefs you start appear here, with their review status and quality scores.</p>
          </GlassCard>
        ) : (
          <GlassCard className="overflow-hidden">
            <ul>
              <AnimatePresence initial={false}>
                {shown.map(r => (
                  <motion.li key={r.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={spring}
                    className="group flex items-center gap-4 px-5 py-3.5 border-b border-line last:border-0 hover:bg-mist transition-colors">
                    <Link to={`/runs/${r.id}`} className="flex-1 min-w-0">
                      <span className="block font-semibold tracking-tight leading-snug truncate">{r.title || r.topic}</span>
                      <span className="text-xs text-ash num">{new Date(r.created_at).toLocaleString()} · {r.source_count} papers
                        {r.mode === 'local' && r.metrics?.support_score != null && <> · citation support {pct(r.metrics.support_score)}</>}
                        {!!r.metrics?.unverified_numbers?.length && <span className="text-bad"> · {r.metrics.unverified_numbers.length} numbers not found in sources</span>}</span>
                    </Link>
                    <StatusBadge run={r} />
                    <Button variant="ghost" icon className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100 hover:!text-bad" aria-label={`Delete ${r.title || r.topic}`} onClick={() => setPendingDelete(r)}><Trash2 size={15} /></Button>
                  </motion.li>
                ))}
              </AnimatePresence>
              {!shown.length && <li className="px-5 py-8 text-center text-sm text-ash">No brief matches this filter.</li>}
            </ul>
          </GlassCard>
        )}
      </motion.section>

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete this brief?"
        footer={<><Button onClick={() => setPendingDelete(null)} data-autofocus>Cancel</Button>
          <Button variant="primary" className="!bg-bad !text-white" disabled={deleting} onClick={remove}><Trash2 size={15} />{deleting ? 'Deleting…' : 'Delete'}</Button></>}>
        <p className="text-ash">“{pendingDelete?.title || pendingDelete?.topic}” and its sources, drafts and approval record will be removed from this computer. This cannot be undone.</p>
      </Modal>
    </motion.div>
  );
}
