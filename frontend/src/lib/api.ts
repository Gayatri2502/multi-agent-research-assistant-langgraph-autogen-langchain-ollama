export type Provider = 'arxiv' | 'semantic_scholar' | 'openalex';
export type Role = 'researcher' | 'analyst' | 'writer';
export type RunStatus = 'queued' | 'running' | 'awaiting_approval' | 'approving' | 'needs_review' | 'completed' | 'rejected' | 'failed' | 'cancelled';

export interface Source {
  id: string; title: string; abstract: string; url: string; published: string; year: number | null; authors: string[];
  venue: string; doi: string; arxiv_id: string; citations: number | null; provider: Provider; providers: Provider[];
}
export interface Settings {
  providers: Provider[]; limit: number; year_from: number | null; max_revisions: number; temperature: number; num_ctx: number;
  instructions: Partial<Record<Role, string>>;
}
export interface RunEvent { stage: string; message: string; time: string; role?: string; seconds?: number; output_chars?: number }
export interface Evidence { source_id: string; quote: string; passage_id: string; claim: string }
export interface Audit { passed: boolean; issues: string[]; evidence: Evidence[] }
export interface QualityRow { sentence: string; sources: string[]; support: number | null; unverified_numbers?: string[] }
export interface Metrics {
  citation_validity: number; invalid_citations: string[]; source_coverage: number; uncited_sources: string[]; cited_sentence_rate: number;
  support_score: number | null; weak_sentences: QualityRow[]; uncited_sentences: string[]; unverified_numbers: string[];
  sentences: number; words: number; qa_passed?: boolean | null; qa_issues?: number; evidence_passages?: number; attempts?: number | null;
  stage_seconds?: Record<string, number>;
}
export interface Run {
  id: string; topic: string; title: string; mode: 'local' | 'extractive'; status: RunStatus; stage: string; created_at: string;
  finished_at?: string | null; error: string | null; settings: Settings; sources: Source[]; report: string; events: RunEvent[];
  errors?: Record<string, string> | null; notes?: string; analysis?: string; audit?: Audit | null; attempts?: number | null;
  approved?: boolean | null; metrics?: Metrics | null; drafts?: { attempt: number; draft: string; audit: Audit }[] | null;
}
export interface RunSummary extends Pick<Run, 'id' | 'topic' | 'title' | 'mode' | 'status' | 'stage' | 'created_at' | 'finished_at' | 'error' | 'attempts' | 'approved' | 'settings'> {
  source_count: number; metrics: Partial<Metrics>;
}
export interface Config {
  backend: 'local'; version: string;
  ollama: { running: boolean; ready: boolean; model: string; installed: string[]; message: string };
  providers: Record<Provider, { label: string; needs_key: boolean; available: boolean }>;
  defaults: Settings; max_active: number;
}
export interface Overview {
  runs: number; local_runs: number; qa_pass_rate: number | null; first_draft_pass_rate: number | null; approval_rate: number | null;
  mean: Record<'citation_validity' | 'source_coverage' | 'cited_sentence_rate' | 'support_score', number | null>;
  runs_with_unverified_numbers: number; trend: RunSummary[];
}

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }

export function backendUrl(): string {
  return localStorage.getItem('research:backend') ?? '';
}

async function call<T>(path: string, init?: RequestInit, base = backendUrl()): Promise<T> {
  let response: Response;
  try { response = await fetch(base + path, init); }
  catch { throw new ApiError('Cannot reach the Research Studio backend. Start it on your computer with ./run.sh.', 0); }
  const isJson = response.headers.get('content-type')?.includes('json');
  // A static host answers unknown paths with the app's index.html (status 200). That is not a backend.
  if (!isJson) throw new ApiError('No Research Studio backend at this address.', response.status === 200 ? 404 : response.status);
  const body = await response.json();
  if (!response.ok) {
    const d = typeof body === 'object' && body ? body.detail : body;
    throw new ApiError(Array.isArray(d) ? d.map((x: { msg: string }) => x.msg).join(' ') : String(d || response.statusText), response.status);
  }
  return body as T;
}
const post = <T,>(path: string, data: unknown) => call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

export const api = {
  config: async (base?: string) => {
    const config = await call<Config>('/api/config', undefined, base);
    if (!config?.ollama || !config.providers) throw new ApiError('No Research Studio backend at this address.', 404);
    return config;
  },
  runs: () => call<RunSummary[]>('/api/runs'),
  run: (id: string) => call<Run>(`/api/runs/${id}`),
  start: (topic: string, mode: Run['mode'], settings: Settings) => post<Run>('/api/runs', { topic, mode, settings }),
  remove: (id: string) => call<Run | { deleted: string }>(`/api/runs/${id}`, { method: 'DELETE' }),
  approve: (id: string, approved: boolean) => post<Run>(`/api/runs/${id}/approval`, { approved }),
  exportUrl: (id: string, fmt: 'md' | 'bib' | 'html' | 'json') => `${backendUrl()}/api/runs/${id}/export/${fmt}`,
  previewSources: (topic: string, providers: Provider[], limit: number, year_from: number | null) =>
    post<{ sources: Source[]; errors: Record<string, string>; cached: boolean }>('/api/sources/search', { topic, providers, limit, year_from }),
  overview: () => call<Overview>('/api/metrics'),
};

export const ACTIVE: RunStatus[] = ['queued', 'running', 'approving'];
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
export const STATUS_TEXT: Record<RunStatus, string> = {
  queued: 'Queued', running: 'Working', awaiting_approval: 'Waiting for your review', approving: 'Saving decision',
  needs_review: 'QA could not pass the draft', completed: 'Approved', rejected: 'Rejected', failed: 'Failed', cancelled: 'Cancelled',
};
