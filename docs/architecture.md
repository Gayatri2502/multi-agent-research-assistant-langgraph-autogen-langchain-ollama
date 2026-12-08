# ADR 001 — Local, evidence-led research workflow

Status: Accepted. Date: 2026-11-18.

## Context

The original application collected arXiv abstracts and optionally used OpenAI AutoGen agents sequentially. The goal is a local synthesis workflow with visible evidence, bounded revisions, and real user approval.

## Decision

Use LangGraph for shared state and control flow. After collection, run AutoGen researcher and analyst nodes in parallel, join them before the AutoGen writer, and use LangChain ChatOllama for structured evidence QA. All model calls use the configured local Ollama model. QA receives original sources, never just upstream summaries. Exact quote matching is deterministic; semantic claim support remains a model judgment.

The review router permits an initial draft plus two revisions. Passing QA pauses at a LangGraph interrupt backed by an in-memory checkpointer. Only an explicit user approval resumes to a completed report. Exhausted failures remain unapproved and cannot use final export. Rejection does not publish anything. Approval means local export only, not external publication.

## Alternatives

- OpenAI-only sequential agents: simpler existing code, but requires provider credits and lacks bounded revisions.
- LangGraph plus ChatOllama alone: fewer dependencies and sufficient for fixed tasks, but omits the requested AutoGen agent layer.
- Unrestricted agent chat with web tools: more flexible but harder to bound and inspect, with larger prompt-injection and latency surfaces.

## Consequences

No model API fee for local mode. Topics still leave the machine for arXiv search. Parallel graph scheduling does not guarantee faster inference: Ollama may serialize requests depending on RAM and server configuration. Three frameworks mean more dependencies, so responsibilities stay narrow and explicit. The evidence gate can reject good drafts or accept unsupported interpretations; it is not an independent fact checker.

The service remains loopback-only, single-process, and ephemeral. Checkpoints, jobs, and pending approvals disappear on restart. Persistent storage, authentication, broad web retrieval, full-paper ingestion, and independent evaluation are future work rather than claimed capabilities.

## Free hosted interface

Vercel builds only `dist/index.html` and static assets. The hosted browser connects explicitly to `http://127.0.0.1:8002`; FastAPI remains local and only accepts configured exact origins. Ollama is accessed by FastAPI, not exposed to the website directly. A ten-second frontend request timeout makes blocked local connections visible. Browsers may require local-network permission or disallow this connection; the same complete UI remains available at localhost. No serverless jobs, public tunnel, paid storage, or cloud model service is provisioned. The target team was verified as Hobby before release.

---

# ADR 002 — Application redesign: persistence, more sources, independent quality checks

Status: Accepted. Date: 2026-12-08. Supersedes the "ephemeral" and "OpenAI mode" parts of ADR 001.

## Decisions

- **One workflow.** `workflow.py` (OpenAI) and `local_workflow.py` (Ollama) merged into `graph.py`. Model calls are injected, so the app, the CLI and the tests run the same graph. OpenAI mode was removed; the project is local-only.
- **Persistence.** Runs are stored in SQLite (`store.py`). LangGraph checkpoints use `AsyncSqliteSaver`, so a brief waiting for approval survives a server restart. Runs that were mid-flight when the server stopped are marked failed (model calls cannot be resumed half-way).
- **More sources.** arXiv + Semantic Scholar by default, OpenAlex when `OPENALEX_API_KEY` is set (OpenAlex has required a key since February 2026). Results are merged by DOI, arXiv ID or normalised title. Papers without abstracts are dropped. A failing provider reports an error and never produces substitute sources.
- **Independent quality checks.** `metrics.py` measures every brief in code: citation validity, sentence citation rate, lexical support per cited sentence, source coverage, and numbers that appear in no cited abstract. These are deliberately simple and independent of the QA agent, so the two can disagree; disagreement is the signal.
- **Playground settings.** Users can add per-role instructions, but they are appended after the built-in rules and cannot replace them. Revisions (0–3), temperature and context size are configurable.
- **Export.** Markdown and printable HTML only after approval; BibTeX and JSON at any time.
- **Frontend.** React + Vite + Tailwind in `frontend/`, served by FastAPI locally and deployed as static files to Vercel.

## Consequences

Approval state now outlives the process, which makes the human-in-the-loop step real for daily use. The code checks are lexical, so a faithful paraphrase scores lower than a copied sentence; the UI says so and lists sentences instead of presenting a single score as truth.
