import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ChevronDown, ExternalLink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Evidence, Provider, Run, Source } from '../lib/api';
import { ease, rise, spring } from '../lib/motion';
import { cx, Kpi } from './ui';

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {children && (
        <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={ease}
          className="flex gap-2 items-start text-sm text-bad bg-bad/8 border border-bad/20 rounded-2xl px-3.5 py-2.5 backdrop-blur-xl overflow-hidden">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />{children}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

const PROVIDER_NAME: Record<Provider, string> = { arxiv: 'arXiv', semantic_scholar: 'Semantic Scholar', openalex: 'OpenAlex' };

/** Smoothly expanding disclosure, used instead of <details> so the height animates. */
export function Disclosure({ summary, children, defaultOpen = false, className }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <span className="flex-1 min-w-0">{summary}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="text-fog shrink-0"><ChevronDown size={16} /></motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={ease} className="overflow-hidden">
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SourceCard({ source, evidence = [], active }: { source: Source; evidence?: Evidence[]; active?: boolean }) {
  const authors = source.authors.slice(0, 3).join(', ') + (source.authors.length > 3 ? ' et al.' : '');
  return (
    <motion.article variants={rise} layout="position" id={`source-${source.id}`}
      className={cx('glass p-4 scroll-mt-28 transition-shadow duration-300', active && '!border-[var(--border-strong)] shadow-[inset_0_1px_0_var(--highlight),var(--shadow-lift)]')}>
      <div className="flex gap-3 items-start">
        <span className={cx('text-[0.7rem] font-bold rounded-lg px-1.5 py-0.5 shrink-0 mt-0.5 border transition-colors', active ? 'bg-inverse text-on-inverse border-transparent' : 'bg-mist border-line')}>{source.id}</span>
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug tracking-tight">{source.title}</h3>
          <p className="text-sm text-ash mt-0.5">{[authors, source.year, source.venue].filter(Boolean).join(' · ')}</p>
          <p className="text-xs text-ash mt-1">
            Found in {source.providers.map(p => PROVIDER_NAME[p]).join(' and ')}
            {source.citations !== null && <> · cited {source.citations.toLocaleString()} times</>}
            {source.url && <> · <a className="inline-flex items-center gap-0.5 underline text-ink" href={source.url} target="_blank" rel="noreferrer">Open paper<ExternalLink size={11} /></a></>}
          </p>
        </div>
      </div>
      {evidence.length > 0 && (
        <ul className="mt-3 space-y-2">
          {evidence.map(e => (
            <li key={e.passage_id} className="well px-3 py-2.5">
              <q className="font-serif text-[0.98rem] leading-relaxed">{e.quote}</q>
              <p className="text-xs text-ash mt-1">QA reads this as supporting: {e.claim}</p>
            </li>
          ))}
        </ul>
      )}
      <Disclosure className="mt-3 text-sm" summary={<span className="text-ash font-medium">Full abstract</span>}>
        <p className="font-serif mt-2 leading-relaxed text-graphite">{source.abstract}</p>
      </Disclosure>
    </motion.article>
  );
}

export function StatusBadge({ run }: { run: Pick<Run, 'status' | 'mode'> }) {
  const text = run.status === 'completed' && run.mode === 'extractive' ? 'Ready' : {
    queued: 'Queued', running: 'Working', awaiting_approval: 'Needs your review', approving: 'Saving', needs_review: 'QA failed',
    completed: 'Approved', rejected: 'Rejected', failed: 'Failed', cancelled: 'Cancelled' }[run.status];
  const tone = run.status === 'completed' ? 'bg-good/12 text-good border-good/20' : ['failed', 'needs_review', 'rejected'].includes(run.status) ? 'bg-bad/10 text-bad border-bad/20'
    : run.status === 'awaiting_approval' ? 'bg-inverse text-on-inverse border-transparent' : 'bg-mist text-graphite border-line';
  const live = ['queued', 'running', 'approving'].includes(run.status);
  return (
    <motion.span key={run.status} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}
      className={cx('inline-flex items-center gap-1.5 text-xs font-semibold rounded-full border px-2.5 py-1 whitespace-nowrap', tone)}>
      {live && <span className="size-1.5 rounded-full bg-current animate-pulse" />}{text}
    </motion.span>
  );
}

/** A KPI tile. Kept under its old name so every page reads the same metric component. */
export function Score({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'warn' }) {
  return <Kpi label={label} value={value} hint={hint} tone={tone} />;
}
