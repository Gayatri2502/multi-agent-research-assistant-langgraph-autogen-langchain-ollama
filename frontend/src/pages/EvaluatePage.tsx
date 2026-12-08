import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorNote, Score, StatusBadge } from '../components/common';
import { Section } from '../components/Shell';
import { api, pct, type Overview } from '../lib/api';

export function EvaluatePage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { void api.overview().then(setData).catch(e => setError(e.message)); }, []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <p className="text-ash">Loading…</p>;
  const m = data.mean;
  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-serif text-3xl mb-1">How reliable are the briefs?</h1>
        <p className="text-graphite max-w-prose">Measured across your {data.local_runs} research-team runs. The QA agent’s verdict and the code checks are independent, so disagreement between them is worth a look. Each run’s Quality tab shows the flagged sentences.</p>
      </div>
      {!data.local_runs ? <p className="text-ash">Run the research team a few times to see results here. <Link className="underline" to="/">Start research</Link></p> : (<>
        <Section title="Workflow">
          <div className="card px-5 grid sm:grid-cols-3 divide-x divide-line">
            <Score label="QA passed" value={pct(data.qa_pass_rate)} hint="Runs whose final draft passed QA and provenance checks" />
            <Score label="Passed on the first draft" value={pct(data.first_draft_pass_rate)} hint="Lower means the writer relies on revisions" />
            <Score label="Approved by you" value={pct(data.approval_rate)} hint="Of the briefs you decided on" />
          </div>
        </Section>
        <Section title="Citations (code checks)">
          <div className="card px-5 grid sm:grid-cols-2 lg:grid-cols-5 divide-x divide-line">
            <Score label="Valid citations" value={pct(m.citation_validity)} tone={(m.citation_validity ?? 1) < 1 ? 'bad' : 'good'} />
            <Score label="Sentences cited" value={pct(m.cited_sentence_rate)} />
            <Score label="Word support" value={pct(m.support_score)} hint="Average share of a cited sentence’s words found in its source" />
            <Score label="Sources used" value={pct(m.source_coverage)} />
            <Score label="Runs with unsourced numbers" value={String(data.runs_with_unverified_numbers)} tone={data.runs_with_unverified_numbers ? 'bad' : 'good'} hint="A number in the brief that no cited abstract contains" />
          </div>
        </Section>
        <Section title="Run by run">
          <div className="card overflow-x-auto">
            <table className="w-full text-sm num">
              <thead className="text-left text-graphite"><tr className="border-b border-line">
                <th className="p-3">Brief</th><th className="p-3">Status</th><th className="p-3">Drafts</th><th className="p-3">Valid</th><th className="p-3">Cited</th><th className="p-3">Support</th><th className="p-3">Unsourced numbers</th><th className="p-3">Settings</th></tr></thead>
              <tbody>{data.trend.map(r => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="p-3 max-w-xs"><Link className="font-serif text-base hover:underline" to={`/runs/${r.id}`}>{r.title || r.topic}</Link></td>
                  <td className="p-3"><StatusBadge run={r} /></td>
                  <td className="p-3">{r.attempts ?? '—'}</td>
                  <td className="p-3">{pct(r.metrics.citation_validity)}</td>
                  <td className="p-3">{pct(r.metrics.cited_sentence_rate)}</td>
                  <td className="p-3"><Bar value={r.metrics.support_score ?? null} /></td>
                  <td className={`p-3 ${r.metrics.unverified_numbers?.length ? 'text-bad font-semibold' : ''}`}>{r.metrics.unverified_numbers?.join(', ') || 'none'}</td>
                  <td className="p-3 text-xs text-ash">{r.settings ? `${r.settings.limit} papers · temp ${r.settings.temperature} · ${r.settings.max_revisions} rev.${Object.keys(r.settings.instructions ?? {}).length ? ' · custom' : ''}` : ''}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <p className="text-xs text-ash">To compare settings, run the same topic twice with different Playground settings and read the two rows side by side.</p>
        </Section>
      </>)}
    </div>
  );
}

function Bar({ value }: { value: number | null }) {
  if (value === null) return <span>—</span>;
  return <span className="flex items-center gap-2"><span className="w-16 h-2 bg-mist rounded-full overflow-hidden"><span className="block h-full bg-black" style={{ width: `${value * 100}%` }} /></span>{pct(value)}</span>;
}
