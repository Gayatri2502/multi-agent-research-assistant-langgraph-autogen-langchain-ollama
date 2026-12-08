import { AlertCircle, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Evidence, Provider, Run, Source } from '../lib/api';

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="flex gap-2 items-start text-sm text-bad bg-bad/5 border border-bad/20 rounded-lg px-3 py-2"><AlertCircle size={16} className="mt-0.5 shrink-0" />{children}</p>;
}

const PROVIDER_NAME: Record<Provider, string> = { arxiv: 'arXiv', semantic_scholar: 'Semantic Scholar', openalex: 'OpenAlex' };

export function SourceCard({ source, evidence = [], active }: { source: Source; evidence?: Evidence[]; active?: boolean }) {
  const authors = source.authors.slice(0, 3).join(', ') + (source.authors.length > 3 ? ' et al.' : '');
  return (
    <article id={`source-${source.id}`} className={`card p-4 scroll-mt-24 ${active ? 'ring-2 ring-black' : ''}`}>
      <div className="flex gap-3 items-baseline">
        <span className="text-xs font-bold bg-mist rounded px-1.5 py-0.5 shrink-0">{source.id}</span>
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">{source.title}</h3>
          <p className="text-sm text-ash">{[authors, source.year, source.venue].filter(Boolean).join(' · ')}</p>
          <p className="text-xs text-ash mt-1">
            Found in {source.providers.map(p => PROVIDER_NAME[p]).join(' and ')}
            {source.citations !== null && <> · cited {source.citations.toLocaleString()} times</>}
            {source.url && <> · <a className="inline-flex items-center gap-0.5 underline text-black" href={source.url} target="_blank" rel="noreferrer">Open paper<ExternalLink size={11} /></a></>}
          </p>
        </div>
      </div>
      {evidence.length > 0 && (
        <ul className="mt-3 space-y-2">
          {evidence.map(e => (
            <li key={e.passage_id} className="border-l-2 border-black pl-3">
              <q className="font-serif text-[0.98rem] leading-relaxed">{e.quote}</q>
              <p className="text-xs text-ash mt-0.5">QA reads this as supporting: {e.claim}</p>
            </li>
          ))}
        </ul>
      )}
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-ash">Full abstract</summary><p className="font-serif mt-2 leading-relaxed">{source.abstract}</p></details>
    </article>
  );
}

export function StatusBadge({ run }: { run: Pick<Run, 'status' | 'mode'> }) {
  const text = run.status === 'completed' && run.mode === 'extractive' ? 'Ready' : {
    queued: 'Queued', running: 'Working', awaiting_approval: 'Needs your review', approving: 'Saving', needs_review: 'QA failed',
    completed: 'Approved', rejected: 'Rejected', failed: 'Failed', cancelled: 'Cancelled' }[run.status];
  const tone = run.status === 'completed' ? 'bg-good/10 text-good' : ['failed', 'needs_review', 'rejected'].includes(run.status) ? 'bg-bad/10 text-bad'
    : run.status === 'awaiting_approval' ? 'bg-black text-white' : 'bg-mist text-graphite';
  return <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap ${tone}`}>{text}</span>;
}

export function Score({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'warn' }) {
  return (
    <div className="py-3 pr-4">
      <div className={`text-2xl font-semibold num ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : ''}`}>{value}</div>
      <div className="text-sm font-semibold">{label}</div>
      {hint && <div className="text-xs text-ash max-w-[28ch]">{hint}</div>}
    </div>
  );
}
