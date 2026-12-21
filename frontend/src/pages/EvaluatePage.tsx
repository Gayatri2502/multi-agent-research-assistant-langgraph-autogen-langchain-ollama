import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorNote, Score, StatusBadge } from '../components/common';
import { GlassCard, LoadingPage, PageHeader, Segmented, SectionTitle } from '../components/ui';
import { api, pct, type Overview, type RunSummary } from '../lib/api';
import { rise, stagger } from '../lib/motion';
import { chartColors, useTheme } from '../lib/theme';

type Metric = 'support_score' | 'cited_sentence_rate' | 'citation_validity' | 'source_coverage';
const METRICS: { value: Metric; label: string }[] = [
  { value: 'support_score', label: 'Word support' }, { value: 'cited_sentence_rate', label: 'Sentences cited' },
  { value: 'citation_validity', label: 'Valid citations' }, { value: 'source_coverage', label: 'Sources used' },
];

export function EvaluatePage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { void api.overview().then(setData).catch(e => setError(e.message)); }, []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <LoadingPage />;
  const m = data.mean;
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-10">
      <PageHeader eyebrow="Evaluate" title="How reliable are the briefs?">
        Measured across your {data.local_runs} research-team runs. The QA agent’s verdict and the code checks are independent, so disagreement between them is worth a look. Each run’s Quality tab shows the flagged sentences.
      </PageHeader>
      {!data.local_runs ? (
        <GlassCard className="p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold tracking-tight">No research-team runs yet</p>
          <p className="text-ash text-sm">Run the research team a few times to see results here.</p>
          <Link to="/" className="btn btn-primary">Start research</Link>
        </GlassCard>
      ) : (<>
        <motion.section variants={rise}>
          <SectionTitle title="Workflow" />
          <motion.div variants={stagger} className="grid sm:grid-cols-3 gap-4">
            <Score label="QA passed" value={pct(data.qa_pass_rate)} hint="Runs whose final draft passed QA and provenance checks" />
            <Score label="Passed on the first draft" value={pct(data.first_draft_pass_rate)} hint="Lower means the writer relies on revisions" />
            <Score label="Approved by you" value={pct(data.approval_rate)} hint="Of the briefs you decided on" />
          </motion.div>
        </motion.section>
        <motion.section variants={rise}>
          <SectionTitle title="Citations (code checks)" />
          <motion.div variants={stagger} className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Score label="Valid citations" value={pct(m.citation_validity)} tone={(m.citation_validity ?? 1) < 1 ? 'bad' : 'good'} />
            <Score label="Sentences cited" value={pct(m.cited_sentence_rate)} />
            <Score label="Word support" value={pct(m.support_score)} hint="Average share of a cited sentence’s words found in its source" />
            <Score label="Sources used" value={pct(m.source_coverage)} />
            <Score label="Runs with unsourced numbers" value={String(data.runs_with_unverified_numbers)} tone={data.runs_with_unverified_numbers ? 'bad' : 'good'} hint="A number in the brief that no cited abstract contains" />
          </motion.div>
        </motion.section>
        {data.trend.length > 1 && <Trend runs={data.trend} />}
        <motion.section variants={rise}>
          <SectionTitle title="Run by run" />
          <GlassCard className="overflow-x-auto">
            <table className="w-full text-sm num">
              <thead className="text-left text-ash text-xs"><tr className="border-b border-line">
                {['Brief', 'Status', 'Drafts', 'Valid', 'Cited', 'Support', 'Unsourced numbers', 'Settings'].map(h => <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>{data.trend.map(r => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-mist transition-colors">
                  <td className="px-4 py-3 max-w-xs"><Link className="font-semibold tracking-tight hover:underline" to={`/runs/${r.id}`}>{r.title || r.topic}</Link></td>
                  <td className="px-4 py-3"><StatusBadge run={r} /></td>
                  <td className="px-4 py-3">{r.attempts ?? '—'}</td>
                  <td className="px-4 py-3">{pct(r.metrics.citation_validity)}</td>
                  <td className="px-4 py-3">{pct(r.metrics.cited_sentence_rate)}</td>
                  <td className="px-4 py-3"><Bar value={r.metrics.support_score ?? null} /></td>
                  <td className={`px-4 py-3 ${r.metrics.unverified_numbers?.length ? 'text-bad font-semibold' : 'text-ash'}`}>{r.metrics.unverified_numbers?.join(', ') || 'none'}</td>
                  <td className="px-4 py-3 text-xs text-ash whitespace-nowrap">{r.settings ? `${r.settings.limit} papers · temp ${r.settings.temperature} · ${r.settings.max_revisions} rev.${Object.keys(r.settings.instructions ?? {}).length ? ' · custom' : ''}` : ''}</td>
                </tr>))}</tbody>
            </table>
          </GlassCard>
          <p className="text-xs text-ash mt-3">To compare settings, run the same topic twice with different Playground settings and read the two rows side by side.</p>
        </motion.section>
      </>)}
    </motion.div>
  );
}

/** Quality over time, oldest run on the left. One metric at a time keeps the chart readable. */
function Trend({ runs }: { runs: RunSummary[] }) {
  const { theme } = useTheme();
  const c = chartColors(theme);
  const [metric, setMetric] = useState<Metric>('support_score');
  const points = useMemo(() => [...runs].reverse().map((r, i) => ({
    n: i + 1, title: r.title || r.topic, value: typeof r.metrics[metric] === 'number' ? Math.round((r.metrics[metric] as number) * 100) : null,
  })), [runs, metric]);
  const label = METRICS.find(x => x.value === metric)!.label;
  return (
    <motion.section variants={rise}>
      <SectionTitle title="Over time" sub="Each point is one research-team run, oldest first." aside={
        <Segmented size="sm" label="Chart metric" value={metric} onChange={setMetric} options={METRICS} />} />
      <GlassCard className="p-4 sm:p-6">
        <div className="h-64" role="img" aria-label={`${label} per run, from ${points[0]?.value ?? '—'}% to ${points.at(-1)?.value ?? '—'}%`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.ink} stopOpacity={theme === 'dark' ? 0.28 : 0.16} /><stop offset="100%" stopColor={c.ink} stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid stroke={c.grid} vertical={false} />
              <XAxis dataKey="n" tickLine={false} axisLine={false} tick={{ fill: c.soft, fontSize: 11 }} tickFormatter={v => `#${v}`} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} tick={{ fill: c.soft, fontSize: 11 }} tickFormatter={v => `${v}%`} />
              <Tooltip cursor={{ stroke: c.muted, strokeDasharray: '3 3' }} content={({ active, payload }) => active && payload?.length ? (
                <div className="glass-strong rounded-2xl px-3 py-2 text-xs max-w-60">
                  <p className="font-semibold truncate">{payload[0].payload.title}</p>
                  <p className="text-ash num">{label}: {payload[0].value ?? '—'}%</p>
                </div>) : null} />
              <Area type="monotone" dataKey="value" stroke={c.ink} strokeWidth={2} fill="url(#trendFill)" connectNulls
                dot={{ r: 3, fill: c.ink, strokeWidth: 0 }} activeDot={{ r: 5, fill: c.ink, stroke: theme === 'dark' ? '#080808' : '#fff', strokeWidth: 2 }} animationDuration={600} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>
    </motion.section>
  );
}

function Bar({ value }: { value: number | null }) {
  if (value === null) return <span>—</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="w-16 h-1.5 bg-mist border border-line rounded-full overflow-hidden">
        <motion.span className="block h-full bg-inverse rounded-full" initial={{ width: 0 }} animate={{ width: `${value * 100}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
      </span>{pct(value)}
    </span>
  );
}
