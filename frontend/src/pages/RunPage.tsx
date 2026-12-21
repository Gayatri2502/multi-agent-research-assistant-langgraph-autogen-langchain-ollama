import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Check, ChevronDown, Download, FileCode2, Printer, Square, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AgentGraph, ROLE_INFO } from '../components/AgentGraph';
import { Brief } from '../components/Brief';
import { Disclosure, ErrorNote, Score, SourceCard, StatusBadge } from '../components/common';
import { Button, GlassCard, LoadingPage, MenuItem, Popover, Segmented } from '../components/ui';
import { ACTIVE, api, pct, type Run } from '../lib/api';
import { ease, rise, spring, stagger } from '../lib/motion';

const TABS = ['Brief', 'Quality', 'Inside the run'] as const;
type Tab = (typeof TABS)[number];

export function RunPage() {
  const { id } = useParams();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('Brief');
  const [node, setNode] = useState<string | null>(null);
  const [cite, setCite] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await api.run(id!);
        setRun(next);
        if (ACTIVE.includes(next.status)) timer = setTimeout(poll, 1500);
      } catch (e) { setError((e as Error).message); }
    };
    void poll();
    return () => clearTimeout(timer);
  }, [id]);

  if (error && !run) return <ErrorNote>{error}</ErrorNote>;
  if (!run) return <LoadingPage />;
  const active = ACTIVE.includes(run.status);
  const last = run.events.at(-1);
  const evidence = run.audit?.evidence ?? [];
  const canExportBrief = run.mode === 'extractive' ? !!run.report : run.status === 'completed';
  const caption = node ? ROLE_INFO[node] : active ? last?.message ?? 'Starting…' : run.status === 'awaiting_approval' ? 'QA passed. Read the brief and its evidence, then decide.' : last?.message;

  async function decide(approved: boolean) {
    setDeciding(true);
    try { setRun(await api.approve(run!.id, approved)); } catch (e) { setError((e as Error).message); } finally { setDeciding(false); }
  }

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
      <motion.header variants={rise} className="flex flex-wrap items-start gap-4 justify-between">
        <div className="min-w-0">
          <Link to="/" className="inline-flex items-center gap-1 text-sm text-ash hover:text-ink transition-colors"><ArrowLeft size={14} />All research</Link>
          <h1 className="font-display text-[1.9rem] sm:text-[2.3rem] leading-[1.08] font-bold tracking-[-0.03em] mt-2 max-w-[38ch]">{run.title || run.topic}</h1>
          <p className="text-sm text-ash mt-2">“{run.topic}” · {run.mode === 'local' ? 'Research team' : 'Abstracts only'} · {new Date(run.created_at).toLocaleString()}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge run={run} />
          {active && <Button onClick={() => api.remove(run.id).then(() => api.run(run.id)).then(setRun)}><Square size={13} />Stop</Button>}
        </div>
      </motion.header>

      {run.mode === 'local' && (
        <GlassCard className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-1">
            <p className="eyebrow">Agent workflow</p>
            <p className="text-xs text-fog hidden sm:block">Select a step to see what it does</p>
          </div>
          <AgentGraph run={run} selected={node ?? undefined} onSelect={n => setNode(node === n ? null : n)} />
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={caption} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
              className="text-sm text-graphite mt-2 min-h-5" aria-live="polite">{caption}</motion.p>
          </AnimatePresence>
        </GlassCard>
      )}
      {active && run.mode === 'extractive' && <p className="text-ash">Searching paper databases…</p>}
      <ErrorNote>{run.error || error}</ErrorNote>
      {run.errors && Object.keys(run.errors).length > 0 && <p className="text-sm text-warn">Some sources could not be searched: {Object.values(run.errors).join(' ')}</p>}

      <AnimatePresence>
        {run.status === 'awaiting_approval' && (
          <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={spring}
            className="glass-strong rounded-[24px] p-5 flex flex-wrap items-center gap-4 !border-[var(--border-strong)]">
            <div className="flex-1 min-w-64">
              <p className="font-display font-semibold text-lg tracking-tight">Your review is the last step.</p>
              <p className="text-sm text-ash">Check that each cited claim matches its source below. Approving marks the brief final and allows Markdown and HTML export.</p>
            </div>
            <Button variant="primary" magnetic disabled={deciding} onClick={() => decide(true)}><Check size={16} />Approve brief</Button>
            <Button disabled={deciding} onClick={() => decide(false)}><X size={16} />Reject</Button>
          </motion.div>
        )}
      </AnimatePresence>
      {run.status === 'needs_review' && (
        <ErrorNote>QA did not pass the draft after {run.attempts} attempt{run.attempts === 1 ? '' : 's'}, so it cannot be approved. The unresolved issues are under Inside the run. Try fewer sources or a narrower topic.</ErrorNote>
      )}

      {run.report && (<>
        <motion.div variants={rise} className="flex flex-wrap items-center gap-3">
          {run.mode === 'local'
            ? <Segmented kind="tabs" label="Brief views" value={tab} onChange={setTab} options={TABS.map(t => ({ value: t, label: t }))} />
            : <p className="font-display font-semibold">Brief</p>}
          <div className="ml-auto">
            <Popover label="Export" width="w-56" trigger={({ open, toggle }) => (
              <Button onClick={toggle} aria-expanded={open}><Download size={14} />Export<motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="flex"><ChevronDown size={14} /></motion.span></Button>
            )}>
              {close => (<>
                <MenuItem href={api.exportUrl(run.id, 'md')} disabled={!canExportBrief} onSelect={close}><Download size={15} />Markdown</MenuItem>
                <MenuItem href={api.exportUrl(run.id, 'html')} newTab disabled={!canExportBrief} onSelect={close}><Printer size={15} />Print / PDF</MenuItem>
                <MenuItem href={api.exportUrl(run.id, 'bib')} onSelect={close}><FileCode2 size={15} />BibTeX</MenuItem>
                {!canExportBrief && <p className="px-3 py-2 text-xs text-ash">Markdown and PDF unlock once you approve the brief.</p>}
              </>)}
            </Popover>
          </div>
        </motion.div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={ease}>
            {tab === 'Brief' && (
              <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-5 items-start">
                <GlassCard className={`p-6 sm:p-8 ${run.status === 'needs_review' ? 'opacity-70' : ''}`}>
                  <article><Brief markdown={run.report} sources={run.sources} active={cite} onCite={setCite} /></article>
                </GlassCard>
                <motion.aside variants={stagger} initial="hidden" animate="show" className="space-y-3 lg:sticky lg:top-24" aria-label="Sources">
                  <p className="eyebrow px-1">{run.mode === 'local' ? 'Sources and the passages QA checked' : 'Sources'}</p>
                  {run.sources.map(s => <SourceCard key={s.id} source={s} active={cite === s.id} evidence={evidence.filter(e => e.source_id === s.id)} />)}
                </motion.aside>
              </div>
            )}
            {tab === 'Quality' && <Quality run={run} />}
            {tab === 'Inside the run' && <Inside run={run} />}
          </motion.div>
        </AnimatePresence>
      </>)}
    </motion.div>
  );
}

function Quality({ run }: { run: Run }) {
  const m = run.metrics;
  if (!m) return <p className="text-ash">No measurements yet.</p>;
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
      <p className="text-sm text-ash max-w-prose">These checks run in code, separately from the QA agent. They catch problems the model may miss, but they measure word overlap, not meaning. Read flagged sentences rather than trusting a score.</p>
      <motion.div variants={stagger} className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <Score label="Valid citations" value={pct(m.citation_validity)} tone={m.citation_validity < 1 ? 'bad' : 'good'} hint="Cited IDs that exist" />
        <Score label="Sentences cited" value={pct(m.cited_sentence_rate)} tone={m.cited_sentence_rate < 0.7 ? 'warn' : undefined} hint="Body sentences with a source" />
        <Score label="Word support" value={pct(m.support_score)} tone={(m.support_score ?? 1) < 0.5 ? 'warn' : undefined} hint="Words of a cited sentence found in its source" />
        <Score label="Sources used" value={pct(m.source_coverage)} hint={m.uncited_sources.length ? `Unused: ${m.uncited_sources.join(', ')}` : 'All retrieved papers cited'} />
        <Score label="Numbers not in sources" value={String(m.unverified_numbers.length)} tone={m.unverified_numbers.length ? 'bad' : 'good'} hint={m.unverified_numbers.join(', ') || 'None found'} />
        <Score label="QA attempts" value={String(m.attempts ?? '—')} hint={m.qa_passed ? 'QA passed' : 'QA did not pass'} />
      </motion.div>
      {m.weak_sentences.length > 0 && (
        <section><h3 className="font-display font-semibold tracking-tight mb-3">Sentences with little wording from their source</h3>
          <motion.ul variants={stagger} className="space-y-2">{m.weak_sentences.map((w, i) => (
            <GlassCard key={i} className="p-4 text-sm"><p className="font-serif text-base leading-relaxed">{w.sentence}</p>
              <p className="text-xs text-ash num mt-1.5">Cites {w.sources.join(', ')} · {pct(w.support)} of its words appear there. May be a fair paraphrase; check it.</p></GlassCard>))}
          </motion.ul></section>
      )}
      {m.uncited_sentences.length > 0 && (
        <GlassCard className="p-5"><h3 className="font-display font-semibold tracking-tight mb-2">Sentences without a citation</h3>
          <ul className="list-disc pl-5 space-y-1 font-serif">{m.uncited_sentences.map((s, i) => <li key={i}>{s}</li>)}</ul></GlassCard>
      )}
      {m.stage_seconds && <p className="text-sm text-ash num">Time per step: {Object.entries(m.stage_seconds).map(([k, v]) => `${k} ${v}s`).join(' · ')}</p>}
    </motion.div>
  );
}

function Inside({ run }: { run: Run }) {
  const panel = (title: ReactNode, body: string | undefined, open = false, extra?: ReactNode) => (
    <GlassCard className="p-4 sm:p-5">
      <Disclosure defaultOpen={open} summary={<span className="font-display font-semibold tracking-tight">{title}</span>}>
        {extra}
        <pre className="whitespace-pre-wrap font-serif text-[0.95rem] leading-relaxed mt-3 text-graphite">{body || '—'}</pre>
      </Disclosure>
    </GlassCard>
  );
  return (
    <div className="grid lg:grid-cols-2 gap-5 items-start">
      <motion.section variants={stagger} initial="hidden" animate="show" className="space-y-3">
        {panel('Researcher notes', run.notes, true)}
        {panel('Analyst notes', run.analysis)}
        {(run.drafts ?? []).map(d => (
          <div key={d.attempt}>{panel(<>Draft {d.attempt} <span className={d.audit.passed ? 'text-good' : 'text-bad'}>· QA {d.audit.passed ? 'passed' : `found ${d.audit.issues.length} issue${d.audit.issues.length === 1 ? '' : 's'}`}</span></>, d.draft, false,
            d.audit.issues.length > 0 && <ul className="list-disc pl-5 text-sm text-bad mt-3">{d.audit.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>)}</div>
        ))}
      </motion.section>
      <GlassCard className="p-5">
        <h3 className="font-display font-semibold tracking-tight mb-3">Activity</h3>
        <ol className="relative space-y-2.5 text-sm pl-5 before:absolute before:left-[5px] before:top-1 before:bottom-1 before:w-px before:bg-line">
          {run.events.map((e, i) => (
            <li key={i} className="relative"><span className="absolute -left-5 top-1.5 size-[11px] rounded-full bg-sheet border border-line" />
              <span className="text-ash num text-xs">{new Date(e.time).toLocaleTimeString()}</span> <span>{e.message}</span>{e.seconds !== undefined && <span className="text-ash num"> ({e.seconds}s)</span>}</li>
          ))}
        </ol>
        <h3 className="font-display font-semibold tracking-tight mt-6 mb-2">Settings used</h3>
        <pre className="well text-xs p-3 overflow-auto font-mono">{JSON.stringify(run.settings, null, 2)}</pre>
      </GlassCard>
    </div>
  );
}
