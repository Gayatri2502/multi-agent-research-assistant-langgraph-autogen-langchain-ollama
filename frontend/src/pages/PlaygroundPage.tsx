import { AnimatePresence, motion } from 'motion/react';
import { Play, RotateCcw, Save, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorNote, SourceCard } from '../components/common';
import { useConfig } from '../components/Shell';
import { Button, GlassCard, PageHeader, Segmented, SectionTitle, Toggle } from '../components/ui';
import { api, type Provider, type Role, type Settings, type Source } from '../lib/api';
import { ease, rise, stagger } from '../lib/motion';
import { loadPlaygroundSettings } from './ResearchPage';

const ROLES: { id: Role; label: string; placeholder: string }[] = [
  { id: 'researcher', label: 'Researcher', placeholder: 'e.g. Pay attention to disagreements between papers.' },
  { id: 'analyst', label: 'Analyst', placeholder: 'e.g. Group numbers by dataset.' },
  { id: 'writer', label: 'Writer', placeholder: 'e.g. Write for a product manager; keep it under 400 words.' },
];
const CONTEXTS = ['8192', '16384', '32768'] as const;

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
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-10">
      <PageHeader eyebrow="Experiment" title="Playground">
        Test the search before spending model time, tune each agent, and compare runs on the Evaluate page. Saved settings become the defaults for new research.
      </PageHeader>

      <motion.section variants={rise}>
        <SectionTitle title="1. Check what the search finds" />
        <GlassCard className="p-5 space-y-4">
          <form onSubmit={e => { e.preventDefault(); if (topic.length >= 3 && s.providers.length) void search(); }} className="grid md:grid-cols-[1fr_8rem_7rem] gap-3 items-end">
            <label><span className="label">Topic</span><input className="field" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. hallucination detection in LLMs" /></label>
            <label><span className="label">Published from</span><input className="field num" type="number" min={1900} max={2100} placeholder="any year" value={s.year_from ?? ''} onChange={e => set({ year_from: e.target.value ? +e.target.value : null })} /></label>
            <label><span className="label">Papers</span><input className="field num" type="number" min={1} max={12} value={s.limit} onChange={e => set({ limit: +e.target.value })} /></label>
          </form>
          <div className="flex flex-wrap gap-x-6 gap-y-1 items-center">
            {(Object.entries(config.providers) as [Provider, { label: string; available: boolean }][]).map(([id, p]) => (
              <div key={id} className="w-full sm:w-auto sm:min-w-44"><Toggle label={p.label} description={!p.available ? 'Needs an API key' : undefined} checked={s.providers.includes(id)} disabled={!p.available} onChange={() => toggle(id)} /></div>
            ))}
            <Button className="sm:ml-auto" disabled={busy || topic.length < 3 || !s.providers.length} onClick={search}><Search size={15} />{busy && !preview ? 'Searching…' : 'Preview papers'}</Button>
          </div>
        </GlassCard>
        <AnimatePresence>
          {preview && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease} className="space-y-3 mt-4">
              {Object.entries(preview.errors).map(([k, v]) => <ErrorNote key={k}>{v}</ErrorNote>)}
              <p className="text-sm text-ash">{preview.sources.length} papers with abstracts after merging duplicates.{preview.sources.some(x => x.providers.length > 1) && ' Papers found by more than one database are listed once.'}</p>
              <motion.div variants={stagger} initial="hidden" animate="show" className="grid md:grid-cols-2 gap-3">{preview.sources.map(x => <SourceCard key={x.id} source={x} />)}</motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      <motion.section variants={rise}>
        <SectionTitle title="2. Tune the agents" />
        <div className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
          <motion.div variants={stagger} className="space-y-3">
            {ROLES.map(r => (
              <GlassCard key={r.id} lift className="p-4">
                <label className="block"><span className="label">{r.label} — extra instructions</span>
                  <textarea className="field text-sm" rows={2} maxLength={600} placeholder={r.placeholder} value={s.instructions[r.id] ?? ''}
                    onChange={e => set({ instructions: { ...s.instructions, [r.id]: e.target.value } })} />
                  <span className="text-xs text-ash mt-1.5 block">Added after the built-in rules (cite every claim, no invented numbers). They cannot switch those rules off.</span></label>
              </GlassCard>
            ))}
          </motion.div>
          <GlassCard className="p-5 space-y-5 lg:sticky lg:top-24">
            <label className="block"><span className="label flex justify-between"><span>Writer revisions after failed QA</span><span className="num text-ink">{s.max_revisions}</span></span>
              <input type="range" min={0} max={3} value={s.max_revisions} onChange={e => set({ max_revisions: +e.target.value })} className="w-full" /></label>
            <label className="block"><span className="label flex justify-between"><span>Temperature</span><span className="num text-ink">{s.temperature}</span></span>
              <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={e => set({ temperature: +e.target.value })} className="w-full" />
              <span className="text-xs text-ash">Lower is steadier. QA always runs at 0.</span></label>
            <div><p className="label">Context window (tokens)</p>
              <Segmented size="sm" label="Context window" className="w-full [&>button]:flex-1" value={String(s.num_ctx) as (typeof CONTEXTS)[number]} onChange={v => set({ num_ctx: +v })}
                options={CONTEXTS.map(n => ({ value: n, label: `${+n / 1024}k` }))} />
              <span className="text-xs text-ash mt-1.5 block">Larger fits more papers but needs more memory.</span></div>
            <div className="flex gap-2 pt-1">
              <Button onClick={save}><Save size={14} />{saved ? 'Saved as default' : 'Save as default'}</Button>
              <Button variant="ghost" onClick={() => { setS(config.defaults); localStorage.removeItem('research:settings'); }}><RotateCcw size={14} />Reset</Button>
            </div>
          </GlassCard>
        </div>
      </motion.section>

      <motion.section variants={rise}>
        <SectionTitle title="3. Run with these settings" />
        <GlassCard className="p-5 flex flex-wrap items-center gap-4">
          <Button variant="primary" magnetic disabled={busy || topic.length < 3 || !config.ollama.ready} onClick={run}><Play size={15} />Run research team</Button>
          {!config.ollama.ready ? <span className="text-sm text-bad">{config.ollama.message}</span>
            : <span className="text-sm text-ash">The run page shows every agent’s notes, each draft and the QA findings.</span>}
        </GlassCard>
        <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>
      </motion.section>
    </motion.div>
  );
}
