import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorNote, SourceCard } from '../components/common';
import { Section, useConfig } from '../components/Shell';
import { api, type Provider, type Role, type Settings, type Source } from '../lib/api';
import { loadPlaygroundSettings } from './ResearchPage';

const ROLES: { id: Role; label: string; placeholder: string }[] = [
  { id: 'researcher', label: 'Researcher', placeholder: 'e.g. Pay attention to disagreements between papers.' },
  { id: 'analyst', label: 'Analyst', placeholder: 'e.g. Group numbers by dataset.' },
  { id: 'writer', label: 'Writer', placeholder: 'e.g. Write for a product manager; keep it under 400 words.' },
];

export function PlaygroundPage() {
  const { config } = useConfig();
  const navigate = useNavigate();
  const [s, setS] = useState<Settings>(() => loadPlaygroundSettings(config!.defaults));
  const [topic, setTopic] = useState('');
  const [preview, setPreview] = useState<{ sources: Source[]; errors: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  if (!config) return null;
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setSaved(false); };
  const toggle = (p: Provider) => set({ providers: s.providers.includes(p) ? s.providers.filter(x => x !== p) : [...s.providers, p] });

  async function search() {
    setBusy(true); setError('');
    try { setPreview(await api.previewSources(topic, s.providers, s.limit, s.year_from)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function run() {
    setBusy(true); setError('');
    try { const r = await api.start(topic, 'local', s); navigate(`/runs/${r.id}`); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  function save() { localStorage.setItem('research:settings', JSON.stringify(s)); setSaved(true); }

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-serif text-3xl mb-1">Playground</h1>
        <p className="text-graphite max-w-prose">Test the search before spending model time, tune each agent, and compare runs on the Evaluate page. Saved settings become the defaults for new research.</p>
      </div>

      <Section title="1. Check what the search finds">
        <div className="card p-5 space-y-4">
          <div className="grid md:grid-cols-[1fr_auto_auto] gap-3 items-end">
            <label><span className="label">Topic</span><input className="field" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. hallucination detection in LLMs" /></label>
            <label className="w-32"><span className="label">Published from</span><input className="field num" type="number" min={1900} max={2100} placeholder="any year" value={s.year_from ?? ''} onChange={e => set({ year_from: e.target.value ? +e.target.value : null })} /></label>
            <label className="w-28"><span className="label">Papers</span><input className="field num" type="number" min={1} max={12} value={s.limit} onChange={e => set({ limit: +e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-4 text-sm items-center">
            {(Object.entries(config.providers) as [Provider, { label: string; available: boolean }][]).map(([id, p]) => (
              <label key={id} className="flex gap-1.5 items-center"><input type="checkbox" className="accent-black" checked={s.providers.includes(id)} disabled={!p.available} onChange={() => toggle(id)} />{p.label}{!p.available && <span className="text-ash">(needs key)</span>}</label>
            ))}
            <button className="btn ml-auto" disabled={busy || topic.length < 3 || !s.providers.length} onClick={search}>Preview papers</button>
          </div>
        </div>
        {preview && (<div className="space-y-3">
          {Object.entries(preview.errors).map(([k, v]) => <ErrorNote key={k}>{v}</ErrorNote>)}
          <p className="text-sm text-ash">{preview.sources.length} papers with abstracts after merging duplicates.{preview.sources.some(x => x.providers.length > 1) && ' Papers found by more than one database are listed once.'}</p>
          <div className="grid md:grid-cols-2 gap-3">{preview.sources.map(x => <SourceCard key={x.id} source={x} />)}</div>
        </div>)}
      </Section>

      <Section title="2. Tune the agents">
        <div className="grid lg:grid-cols-[1fr_300px] gap-5">
          <div className="space-y-4">
            {ROLES.map(r => (
              <label key={r.id} className="block card p-4"><span className="label">{r.label} — extra instructions</span>
                <textarea className="field text-sm" rows={2} maxLength={600} placeholder={r.placeholder} value={s.instructions[r.id] ?? ''}
                  onChange={e => set({ instructions: { ...s.instructions, [r.id]: e.target.value } })} />
                <span className="text-xs text-ash">Added after the built-in rules (cite every claim, no invented numbers). They cannot switch those rules off.</span></label>
            ))}
          </div>
          <div className="card p-4 space-y-4 self-start">
            <label className="block"><span className="label">Writer revisions after failed QA: {s.max_revisions}</span><input type="range" min={0} max={3} value={s.max_revisions} onChange={e => set({ max_revisions: +e.target.value })} className="w-full accent-black" /></label>
            <label className="block"><span className="label">Temperature: {s.temperature}</span><input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={e => set({ temperature: +e.target.value })} className="w-full accent-black" />
              <span className="text-xs text-ash">Lower is steadier. QA always runs at 0.</span></label>
            <label className="block"><span className="label">Context window (tokens)</span>
              <select className="field" value={s.num_ctx} onChange={e => set({ num_ctx: +e.target.value })}>{[8192, 16384, 32768].map(n => <option key={n} value={n}>{n.toLocaleString()}</option>)}</select>
              <span className="text-xs text-ash">Larger fits more papers but needs more memory.</span></label>
            <div className="flex gap-2">
              <button className="btn" onClick={save}>{saved ? 'Saved as default' : 'Save as default'}</button>
              <button className="btn" onClick={() => { setS(config.defaults); localStorage.removeItem('research:settings'); }}>Reset</button>
            </div>
          </div>
        </div>
      </Section>

      <Section title="3. Run with these settings">
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-dark" disabled={busy || topic.length < 3 || !config.ollama.ready} onClick={run}>Run research team</button>
          {!config.ollama.ready && <span className="text-sm text-bad">{config.ollama.message}</span>}
          <span className="text-sm text-ash">The run page shows every agent’s notes, each draft and the QA findings.</span>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </Section>
    </div>
  );
}
