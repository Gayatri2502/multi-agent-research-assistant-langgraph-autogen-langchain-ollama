# Research Studio · Multi-Agent Research Assistant
**LangGraph · AutoGen · LangChain · Ollama**

**A local team of AI agents that turns paper abstracts into a cited research brief, checks every citation in code, and waits for your approval.**

Name a question. Research Studio searches arXiv, Semantic Scholar and OpenAlex and keeps only papers with abstracts. A researcher and an analyst read them in parallel, a writer drafts the brief, and QA compares every claim with numbered passages from the original abstracts. Python then checks the citations and measures the brief independently of the model. Nothing is final until you approve it. Every run is saved, so you can come back to it later.

![Starting a new research brief](docs/screenshots/research.png)

## What you can do

| Area | What it is for |
| --- | --- |
| **Research** | Start a brief, follow the live agent graph, read the result with clickable citations next to the exact passages QA used, then approve or reject. Export Markdown, print-ready HTML/PDF and BibTeX. All runs are kept in a searchable history. |
| **Playground** | Preview which papers each database returns before using model time, filter by year, add instructions for each agent, and set revisions, temperature and context size. Every run shows each agent's notes, every draft and the QA findings. |
| **Evaluate** | See across all runs how often QA passes (and on which draft), how often you approve, and how well briefs are cited, with per-run rows to compare settings. |

## The workflow

```mermaid
flowchart LR
    T[Your question] --> C[Search arXiv + Semantic Scholar<br/>+ OpenAlex<br/>merge duplicates]
    C --> R[AutoGen researcher<br/>findings and limits]
    C --> A[AutoGen analyst<br/>reported numbers only]
    R --> W[AutoGen writer<br/>cited brief]
    A --> W
    W --> Q[LangChain + Ollama QA<br/>selects supporting passage IDs]
    Q --> P[Python provenance checks]
    P -->|issues, revisions left| W
    P -->|still failing| N[Needs review: cannot be approved]
    P -->|passes| H[LangGraph interrupt: your decision]
    H -->|approve| E[Approved, exportable]
    H -->|reject| X[Rejected]
```

- **Parallel specialists.** The researcher and the analyst are separate graph nodes that write different state keys; the writer waits for both. (Ollama may still run them one after the other, depending on memory.)
- **QA can't fake evidence.** QA returns passage IDs such as `S2:P3`, never quote text. Code resolves the IDs to the original abstract text, rejects unknown IDs and citations to papers that were not retrieved, and requires a supporting passage for every cited source.
- **Bounded revisions.** One draft plus up to two revisions by default (0–3 in the Playground). A draft that still fails is shown with its issues and cannot be approved.
- **A real pause.** Approval uses LangGraph's `interrupt()` with a SQLite checkpointer, so a brief waiting for review survives a server restart.

## Quality checks that don't trust the model

![Quality tab: code checks flag a number not found in any cited source](docs/screenshots/quality-checks.png)

<sub>This screenshot comes from a test run that used real arXiv papers and a scripted stand-in for the model, which deliberately added an invented "35%". The code checks flagged it, even though the stand-in QA had passed the draft.</sub>

`research_assistant/metrics.py` measures every brief without a model:

| Check | What it catches |
| --- | --- |
| Valid citations | IDs such as `[S9]` that refer to no retrieved paper |
| Sentences cited | factual sentences with no source |
| Word support | cited sentences that share few words with their source (possible drift; a fair paraphrase also scores lower) |
| Sources used | retrieved papers the brief ignores |
| Numbers not in sources | figures that appear in no cited abstract, the clearest sign of an invented statistic |

Because these checks run apart from the QA agent, the two can disagree, and a disagreement is worth reading. The Quality tab lists the flagged sentences rather than a single score.

## Run it on your computer

Requirements: Python 3.11+, Node.js 20+ (once, to build the interface), and [Ollama](https://ollama.com).

```bash
ollama pull nemotron-3-nano:4b
cp .env.example .env        # optional: API keys, contact email, model
./run.sh                    # builds the interface once, then serves everything
```

Open <http://127.0.0.1:8002>. History and approval checkpoints are stored in `.research/`.

| Setting | Variable | Notes |
| --- | --- | --- |
| Model | `OLLAMA_MODEL` | default `nemotron-3-nano:4b`; any Ollama chat model with JSON output |
| Semantic Scholar key | `SEMANTIC_SCHOLAR_API_KEY` | optional but recommended; without it you share a busy public rate limit and may see HTTP 429 ([free key](https://www.semanticscholar.org/product/api#api-key-form)) |
| OpenAlex key | `OPENALEX_API_KEY` | optional; OpenAlex works without one, a free key ([openalex.org](https://openalex.org/settings/api)) raises the daily budget 10x |
| Allowed origins | `RESEARCH_ALLOWED_ORIGINS` | exact origins that may call the backend |

Command line, without the interface:

```bash
python -m research_assistant "retrieval augmented generation evaluation" --mode local --sources 5
```

**Hosted interface:** the Vercel deployment is the same React app as static files. It connects to the backend on your computer (enter its address on the start screen). The models never run in the cloud.

## Tests

```bash
pip install -r requirements-dev.txt && pytest -q          # 19 tests, no model needed
cd frontend && npm ci && npm run typecheck && npm test
```

The tests cover source parsing and de-duplication for all three providers; the parallel join, the approval interrupt and resuming it after a restart; revision limits; user instructions that cannot override the rules; fail-closed QA checks; the metrics (invented numbers, citations placed after the full stop); export escaping; and cross-origin protection.

## Limits

- Abstracts only: no full text, so methods and negative results are often missing. Briefs say so.
- A 4B local model takes several minutes per brief and can misread an abstract. QA and the code checks reduce this; they don't eliminate it.
- The code checks are lexical. They flag sentences to read; they don't decide truth.
- arXiv listings are not proof of peer review.

## Project layout

```
research_assistant/
  graph.py     LangGraph workflow, provenance checks
  agents.py    AutoGen agents + LangChain ChatOllama QA (Ollama)
  sources.py   arXiv, Semantic Scholar, OpenAlex; merge and de-duplicate
  metrics.py   model-independent quality checks
  store.py     SQLite run history
  export.py    Markdown, BibTeX, printable HTML, JSON
  app.py       FastAPI API + serves the built interface
frontend/      React + Vite + Tailwind (Research, Playground, Evaluate)
docs/          architecture decisions
```
