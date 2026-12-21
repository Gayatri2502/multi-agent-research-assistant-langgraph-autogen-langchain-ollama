import { motion } from 'motion/react';
import type { Run } from '../lib/api';
import { snappy } from '../lib/motion';

type NodeState = 'idle' | 'active' | 'done' | 'blocked';
const NODES = [
  { id: 'sources', label: 'Sources', sub: 'paper search', x: 60, y: 90 },
  { id: 'researcher', label: 'Researcher', sub: 'findings, limits', x: 230, y: 40 },
  { id: 'analyst', label: 'Analyst', sub: 'reported numbers', x: 230, y: 140 },
  { id: 'writer', label: 'Writer', sub: 'cited brief', x: 400, y: 90 },
  { id: 'qa', label: 'QA', sub: 'checks quotes', x: 560, y: 90 },
  { id: 'you', label: 'You', sub: 'approve or reject', x: 720, y: 90 },
] as const;
const EDGES: [string, string][] = [['sources', 'researcher'], ['sources', 'analyst'], ['researcher', 'writer'], ['analyst', 'writer'], ['writer', 'qa'], ['qa', 'you']];

export const ROLE_INFO: Record<string, string> = {
  sources: 'Searches arXiv and Semantic Scholar (and OpenAlex with a key), merges duplicates and keeps only papers with abstracts.',
  researcher: 'An AutoGen agent that extracts findings, disagreements and limitations, citing each source.',
  analyst: 'An AutoGen agent that runs at the same time as the researcher and lists only explicitly reported numbers and datasets.',
  writer: 'Waits for both specialists, then writes the brief from the original abstracts and their notes.',
  qa: 'LangChain + Ollama compare every claim with numbered abstract passages. Python then checks every citation and passage ID. Failures go back to the writer.',
  you: 'LangGraph pauses here. Nothing is exportable as approved until you decide.',
};

function states(run: Run | null): Record<string, NodeState> {
  const s: Record<string, NodeState> = Object.fromEntries(NODES.map(n => [n.id, 'idle']));
  if (!run) return s;
  const roles = new Set(run.events.filter(e => e.seconds !== undefined).map(e => e.role ?? e.stage));
  const started = new Set(run.events.map(e => e.role ?? ''));
  if (run.sources.length || roles.has('collecting')) s.sources = 'done';
  else if (run.stage === 'collecting') s.sources = 'active';
  for (const role of ['researcher', 'analyst'] as const) s[role] = roles.has(role) ? 'done' : started.has(role) ? 'active' : 'idle';
  if (run.stage === 'writing') s.writer = 'active'; else if (roles.has('writer')) s.writer = 'done';
  if (run.stage === 'reviewing') s.qa = 'active'; else if (roles.has('qa')) s.qa = run.audit && !run.audit.passed ? 'blocked' : 'done';
  if (run.status === 'awaiting_approval') s.you = 'active';
  if (run.status === 'completed' && run.mode === 'local') s.you = 'done';
  if (run.status === 'rejected') s.you = 'blocked';
  if (run.status === 'failed' || run.status === 'cancelled') for (const k in s) if (s[k] === 'active') s[k] = 'blocked';
  if (run.mode === 'extractive') { for (const k of ['researcher', 'analyst', 'writer', 'qa', 'you']) s[k] = 'idle'; }
  return s;
}

export function AgentGraph({ run, selected, onSelect }: { run: Run | null; selected?: string; onSelect?: (id: string) => void }) {
  const st = states(run);
  const revisions = Math.max(0, (run?.attempts ?? run?.events.filter(e => e.role === 'writer' && e.seconds !== undefined).length ?? 0) - 1);
  const pos = Object.fromEntries(NODES.map(n => [n.id, n]));
  return (
    <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
      <svg viewBox="0 0 800 190" className="min-w-[640px] w-full h-auto" role="group" aria-label="Research team workflow">
        <defs>
          <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" style={{ fill: 'var(--text-3)' }} /></marker>
          <filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#000" floodOpacity=".22" /></filter>
        </defs>
        {EDGES.map(([a, b]) => {
          const done = st[a] === 'done' && st[b] !== 'idle';
          return <line key={a + b} x1={pos[a].x + 52} y1={pos[a].y} x2={pos[b].x - 56} y2={pos[b].y} style={{ stroke: done ? 'var(--text)' : 'var(--border-strong)', transition: 'stroke .4s' }} strokeWidth={done ? 1.6 : 1.2} markerEnd="url(#arrow)" />;
        })}
        <path d="M560 118 C 540 175, 420 175, 400 118" fill="none" style={{ stroke: revisions ? 'var(--text)' : 'var(--border-strong)' }} strokeDasharray="4 4" markerEnd="url(#arrow)" />
        <text x="480" y="182" textAnchor="middle" fontSize="11" style={{ fill: 'var(--text-2)' }}>{revisions ? `${revisions} revision${revisions > 1 ? 's' : ''}` : 'revise if QA fails'}</text>
        {NODES.map(n => {
          const s = st[n.id];
          const fill = s === 'active' ? 'var(--inverse)' : s === 'done' ? 'var(--surface-sunk)' : 'var(--surface-2)';
          const text = s === 'active' ? 'var(--on-inverse)' : s === 'idle' ? 'var(--text-3)' : 'var(--text)';
          const stroke = s === 'blocked' ? 'var(--bad)' : selected === n.id ? 'var(--text)' : s === 'idle' ? 'var(--border)' : s === 'active' ? 'transparent' : 'var(--border-strong)';
          return (
            <motion.g key={n.id} tabIndex={0} role="button" aria-label={`${n.label}: ${s}`} aria-pressed={selected === n.id} onClick={() => onSelect?.(n.id)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(n.id); } }}
              whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }} transition={snappy}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }} className="cursor-pointer outline-none [&:focus-visible>rect]:[stroke:var(--text)] [&:focus-visible>rect]:[stroke-width:2.5]">
              <rect x={n.x - 54} y={n.y - 26} width={108} height={52} rx={26} filter={s === 'active' ? 'url(#glow)' : undefined}
                style={{ fill, stroke, transition: 'fill .4s, stroke .4s' }}
                strokeWidth={selected === n.id || s === 'blocked' ? 2 : 1} strokeDasharray={s === 'blocked' ? '5 3' : undefined}>
                {s === 'active' && <animate attributeName="opacity" values="1;.8;1" dur="1.6s" repeatCount="indefinite" />}
              </rect>
              <text x={n.x} y={n.y - 2} textAnchor="middle" fontSize="13" fontWeight="650" style={{ fill: text }}>{n.label}</text>
              <text x={n.x} y={n.y + 13} textAnchor="middle" fontSize="10.5" style={{ fill: s === 'active' ? 'var(--on-inverse)' : 'var(--text-2)', opacity: s === 'active' ? 0.72 : 1 }}>{n.sub}</text>
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}
