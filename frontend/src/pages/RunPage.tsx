import { Check, Download, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AgentGraph, ROLE_INFO } from '../components/AgentGraph';
import { Brief } from '../components/Brief';
import { ErrorNote, Score, SourceCard, StatusBadge } from '../components/common';
import { ACTIVE, api, pct, type Run } from '../lib/api';

const TABS = ['Brief', 'Quality', 'Inside the run'] as const;

export function RunPage() {
  const { id } = useParams();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Brief');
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
  if (!run) return <p className="text-ash">Loading…</p>;
  const active = ACTIVE.includes(run.status);
  const last = run.events.at(-1);
  const evidence = run.audit?.evidence ?? [];
  const canExportBrief = run.mode === 'extractive' ? !!run.report : run.status === 'completed';

  async function decide(approved: boolean) {
    setDeciding(true);
    try { setRun(await api.approve(run!.id, approved)); } catch (e) { setError((e as Error).message); } finally { setDeciding(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3 justify-between">
        <div className="min-w-0">
          <Link to="/" className="text-sm text-ash hover:text-black">← All research</Link>
          <h1 className="font-serif text-3xl leading-tight mt-1 max-w-[40ch]">{run.title || run.topic}</h1>
          <p className="text-sm text-ash mt-1">“{run.topic}” · {run.mode === 'local' ? 'Research team' : 'Abstracts only'} · {new Date(run.created_at).toLocaleString()}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge run={run} />
          {active && <button className="btn" onClick={() => api.remove(run.id).then(() => api.run(run.id)).then(setRun)}>Stop</button>}
        </div>
      </div>

      {run.mode === 'local' && (
        <div className="card p-4">
          <AgentGraph run={run} selected={node ?? undefined} onSelect={n => setNode(node === n ? null : n)} />
          <p className="text-sm text-graphite mt-2 min-h-5" aria-live="polite">
            {node ? ROLE_INFO[node] : active ? last?.message ?? 'Starting…' : run.status === 'awaiting_approval' ? 'QA passed. Read the brief and its evidence, then decide.' : last?.message}
          </p>
        </div>
      )}
      {active && run.mode === 'extractive' && <p className="text-ash">Searching paper databases…</p>}
      <ErrorNote>{run.error || error}</ErrorNote>
      {run.errors && Object.keys(run.errors).length > 0 && <p className="text-sm text-warn">Some sources could not be searched: {Object.values(run.errors).join(' ')}</p>}

      {run.status === 'awaiting_approval' && (
        <div className="bg-black text-white rounded-xl p-5 flex flex-wrap items-center gap-4">
          <div className="flex-1 min-w-64"><p className="font-semibold">Your review is the last step.</p>
            <p className="text-sm text-fog">Check that each cited claim matches its source below. Approving marks the brief final and allows Markdown and HTML export.</p></div>
          <button className="btn !bg-white" disabled={deciding} onClick={() => decide(true)}><Check size={16} />Approve brief</button>
          <button className="btn !bg-transparent !text-white !border-graphite" disabled={deciding} onClick={() => decide(false)}><X size={16} />Reject</button>
        </div>
      )}
      {run.status === 'needs_review' && (
        <ErrorNote>QA did not pass the draft after {run.attempts} attempt{run.attempts === 1 ? '' : 's'}, so it cannot be approved. The unresolved issues are under Inside the run. Try fewer sources or a narrower topic.</ErrorNote>
      )}

      {run.report && (<>
        <div className="flex flex-wrap items-center gap-2 border-b border-line">
          {TABS.filter(t => run.mode === 'local' || t === 'Brief').map(t => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === t ? 'border-black' : 'border-transparent text-ash hover:text-black'}`}>{t}</button>
          ))}
          <div className="ml-auto flex gap-2 pb-2">
            {canExportBrief && <a className="btn" href={api.exportUrl(run.id, 'md')}><Download size={14} />Markdown</a>}
            {canExportBrief && <a className="btn" href={api.exportUrl(run.id, 'html')} target="_blank" rel="noreferrer">Print / PDF</a>}
            <a className="btn" href={api.exportUrl(run.id, 'bib')}>BibTeX</a>
          </div>
        </div>
        {tab === 'Brief' && (
          <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-8">
            <article className={run.status === 'needs_review' ? 'opacity-70' : ''}><Brief markdown={run.report} sources={run.sources} active={cite} onCite={setCite} /></article>
            <aside className="space-y-3" aria-label="Sources">
              <h2 className="text-sm font-semibold text-graphite">{run.mode === 'local' ? 'Sources and the passages QA checked' : 'Sources'}</h2>
              {run.sources.map(s => <SourceCard key={s.id} source={s} active={cite === s.id} evidence={evidence.filter(e => e.source_id === s.id)} />)}
            </aside>
          </div>
        )}
        {tab === 'Quality' && <Quality run={run} />}
        {tab === 'Inside the run' && <Inside run={run} />}
      </>)}
    </div>
  );
}

function Quality({ run }: { run: Run }) {
  const m = run.metrics;
  if (!m) return <p className="text-ash">No measurements yet.</p>;
  return (
    <div className="space-y-6">
      <p className="text-sm text-graphite max-w-prose">These checks run in code, separately from the QA agent. They catch problems the model may miss, but they measure word overlap, not meaning. Read flagged sentences rather than trusting a score.</p>
      <div className="card px-5 grid sm:grid-cols-3 lg:grid-cols-6 divide-x divide-line">
        <Score label="Valid citations" value={pct(m.citation_validity)} tone={m.citation_validity < 1 ? 'bad' : 'good'} hint="Cited IDs that exist" />
        <Score label="Sentences cited" value={pct(m.cited_sentence_rate)} tone={m.cited_sentence_rate < 0.7 ? 'warn' : undefined} hint="Body sentences with a source" />
        <Score label="Word support" value={pct(m.support_score)} tone={(m.support_score ?? 1) < 0.5 ? 'warn' : undefined} hint="Words of a cited sentence found in its source" />
        <Score label="Sources used" value={pct(m.source_coverage)} hint={m.uncited_sources.length ? `Unused: ${m.uncited_sources.join(', ')}` : 'All retrieved papers cited'} />
        <Score label="Numbers not in sources" value={String(m.unverified_numbers.length)} tone={m.unverified_numbers.length ? 'bad' : 'good'} hint={m.unverified_numbers.join(', ') || 'None found'} />
        <Score label="QA attempts" value={String(m.attempts ?? '—')} hint={m.qa_passed ? 'QA passed' : 'QA did not pass'} />
      </div>
      {m.weak_sentences.length > 0 && (
        <section><h3 className="font-bold mb-2">Sentences with little wording from their source</h3>
          <ul className="space-y-2">{m.weak_sentences.map((w, i) => <li key={i} className="card p-3 text-sm"><p className="font-serif text-base">{w.sentence}</p><p className="text-xs text-ash num mt-1">Cites {w.sources.join(', ')} · {pct(w.support)} of its words appear there. May be a fair paraphrase; check it.</p></li>)}</ul></section>
      )}
      {m.uncited_sentences.length > 0 && (
        <section><h3 className="font-bold mb-2">Sentences without a citation</h3>
          <ul className="list-disc pl-5 space-y-1 font-serif">{m.uncited_sentences.map((s, i) => <li key={i}>{s}</li>)}</ul></section>
      )}
      {m.stage_seconds && <p className="text-sm text-ash num">Time per step: {Object.entries(m.stage_seconds).map(([k, v]) => `${k} ${v}s`).join(' · ')}</p>}
    </div>
  );
}

function Inside({ run }: { run: Run }) {
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <section className="space-y-4">
        <details open className="card p-4"><summary className="cursor-pointer font-bold">Researcher notes</summary><pre className="whitespace-pre-wrap font-serif text-[0.95rem] mt-3">{run.notes}</pre></details>
        <details className="card p-4"><summary className="cursor-pointer font-bold">Analyst notes</summary><pre className="whitespace-pre-wrap font-serif text-[0.95rem] mt-3">{run.analysis}</pre></details>
        {(run.drafts ?? []).map(d => (
          <details key={d.attempt} className="card p-4">
            <summary className="cursor-pointer font-bold">Draft {d.attempt} · QA {d.audit.passed ? 'passed' : `found ${d.audit.issues.length} issue${d.audit.issues.length === 1 ? '' : 's'}`}</summary>
            {d.audit.issues.length > 0 && <ul className="list-disc pl-5 text-sm text-bad mt-2">{d.audit.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            <pre className="whitespace-pre-wrap font-serif text-[0.95rem] mt-3 text-graphite">{d.draft}</pre>
          </details>
        ))}
      </section>
      <section>
        <h3 className="font-bold mb-2">Activity</h3>
        <ol className="space-y-1.5 text-sm border-l border-line pl-4">
          {run.events.map((e, i) => (
            <li key={i}><span className="text-ash num">{new Date(e.time).toLocaleTimeString()}</span> {e.message}{e.seconds !== undefined && <span className="text-ash num"> ({e.seconds}s)</span>}</li>
          ))}
        </ol>
        <h3 className="font-bold mt-6 mb-2">Settings used</h3>
        <pre className="text-xs bg-mist rounded-lg p-3 overflow-auto">{JSON.stringify(run.settings, null, 2)}</pre>
      </section>
    </div>
  );
}
