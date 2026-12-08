"""FastAPI backend: research runs, approval, history, metrics, exports, and the web app."""
from __future__ import annotations

import asyncio
import logging
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from langgraph.types import Command
from pydantic import BaseModel, Field, field_validator

from . import agents, config, sources
from .export import export
from .graph import ResearchError, build_graph, extractive_report
from .metrics import run_metrics
from .store import Store

logger = logging.getLogger(__name__)
store = Store(config.DATA_DIR / 'runs.db')
live: dict[str, dict] = {}
tasks: dict[str, asyncio.Task] = {}
state = {'checkpointer': None}


@asynccontextmanager
async def lifespan(app):
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
    store.mark_interrupted()
    async with AsyncSqliteSaver.from_conn_string(str(config.DATA_DIR / 'checkpoints.db')) as saver:
        state['checkpointer'] = saver
        yield
        for task in list(tasks.values()):
            task.cancel()
        await asyncio.gather(*tasks.values(), return_exceptions=True)
    state['checkpointer'] = None


app = FastAPI(title='Research Studio · Multi-Agent Research Assistant', version='2.0.0', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS, allow_methods=['GET', 'POST', 'DELETE'],
                   allow_headers=['Content-Type'], allow_private_network=True)


@app.middleware('http')
async def origin_guard(request: Request, call_next):
    origin = request.headers.get('origin')
    if origin and request.url.path.startswith('/api') and origin.rstrip('/') not in config.ALLOWED_ORIGINS:
        return JSONResponse({'detail': 'This website may not use the local backend. Add its exact origin to '
                                       'RESEARCH_ALLOWED_ORIGINS and restart.'}, status_code=403)
    return await call_next(request)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


class RunSettings(BaseModel):
    """Everything the Playground can change. Defaults are the App's recommended settings."""
    providers: list[Literal['arxiv', 'semantic_scholar', 'openalex']] = ['arxiv', 'semantic_scholar']
    limit: int = Field(default=5, ge=1, le=12)
    year_from: int | None = Field(default=None, ge=1900, le=2100)
    max_revisions: int = Field(default=2, ge=0, le=3)
    temperature: float = Field(default=0.2, ge=0, le=1)
    num_ctx: int = Field(default=16384, ge=4096, le=65536)
    instructions: dict[Literal['researcher', 'analyst', 'writer'], str] = {}

    @field_validator('instructions')
    @classmethod
    def short_instructions(cls, value):
        return {k: v.strip()[:600] for k, v in value.items() if v.strip()}


class RunRequest(BaseModel):
    topic: str = Field(min_length=3, max_length=500)
    mode: Literal['local', 'extractive'] = 'local'
    settings: RunSettings = RunSettings()

    @field_validator('topic')
    @classmethod
    def trimmed(cls, value):
        value = value.strip()
        if len(value) < 3:
            raise ValueError('Enter a topic of at least 3 characters.')
        return value


def summary(run: dict) -> dict:
    m = run.get('metrics') or {}
    return {k: run.get(k) for k in ('id', 'topic', 'title', 'mode', 'status', 'stage', 'created_at', 'finished_at',
                                    'error', 'attempts', 'approved')} | {
        'source_count': len(run.get('sources') or []), 'settings': run.get('settings'),
        'metrics': {k: m.get(k) for k in ('citation_validity', 'source_coverage', 'cited_sentence_rate',
                                          'support_score', 'unverified_numbers', 'qa_passed', 'words', 'stage_seconds')}}


def find(run_id: str) -> dict:
    run = live.get(run_id) or store.get(run_id)
    if not run:
        raise HTTPException(404, 'Run not found.')
    return run


def finish(run: dict, **fields) -> None:
    run.update(fields)
    run['metrics'] = run_metrics(run)
    title = re.search(r'^#\s+(.+)$', run.get('report') or '', flags=re.M)
    run['title'] = title.group(1).strip()[:200] if title else run['topic']
    run['finished_at'] = now()
    store.save(run)


async def execute(run: dict, request: RunRequest) -> None:
    run.update(status='running', stage='collecting')
    store.save(run)
    s = request.settings
    search_errors: dict[str, str] = {}

    async def progress(event: dict):
        run['stage'] = event['stage']
        run['events'].append({**event, 'time': now()})
        store.save(run)

    async def search(topic: str) -> list[dict]:
        result = await sources.search(topic, s.providers, s.limit, s.year_from)
        search_errors.update(result['errors'])
        run['errors'] = dict(search_errors)
        if not result['sources'] and search_errors:
            raise ResearchError('Paper search failed: ' + ' '.join(search_errors.values()) + ' No substitute sources were invented.')
        return result['sources']

    try:
        async with asyncio.timeout(1800 if request.mode == 'local' else 120):
            if request.mode == 'extractive':
                await progress({'stage': 'collecting', 'message': 'Searching paper databases for abstracts.'})
                found = await search(request.topic)
                if not found:
                    raise ResearchError('No papers with abstracts matched this topic. Try broader terms.')
                finish(run, status='completed', stage='completed', sources=found,
                       report=extractive_report(request.topic, found))
                return
            async with agents.runtime(s.temperature, s.num_ctx) as (agent_call, audit_call):
                graph = build_graph(agent_call, audit_call, search, progress, s.max_revisions, s.instructions,
                                    state['checkpointer'])
                result = await graph.ainvoke({'topic': request.topic, 'attempts': 0},
                                             {'configurable': {'thread_id': run['id']}})
            passed = result['audit']['passed']
            finish(run, status='awaiting_approval' if passed else 'needs_review',
                   stage='awaiting_approval' if passed else 'needs_review', sources=result['sources'],
                   report=result['report'], notes=result['notes'], analysis=result['metrics'],
                   audit=result['audit'], attempts=result['attempts'], drafts=result.get('drafts', []))
    except asyncio.CancelledError:
        finish(run, status='cancelled', stage='cancelled', error='Research cancelled.')
    except (ResearchError, sources.SourceError) as exc:
        finish(run, status='failed', stage='failed', error=str(exc))
    except TimeoutError:
        finish(run, status='failed', stage='failed', error='The run timed out. Use fewer sources or a smaller context.')
    except Exception:
        logger.exception('Run %s failed', run['id'])
        finish(run, status='failed', stage='failed', error='The local model failed. Check that Ollama is running and retry.')
    finally:
        tasks.pop(run['id'], None)
        live.pop(run['id'], None)


# ---------------- routes ----------------
@app.get('/health')
async def health():
    return {'status': 'ok', 'active_runs': len(tasks)}


@app.get('/api/config')
async def get_config():
    return {'backend': 'local', 'version': app.version, 'ollama': await agents.status(),
            'providers': {k: {**v, 'available': not v['needs_key'] or bool(config.OPENALEX_API_KEY)}
                          for k, v in sources.PROVIDERS.items()},
            'defaults': RunSettings().model_dump(), 'max_active': config.MAX_ACTIVE_RUNS}


class SourcePreview(BaseModel):
    topic: str = Field(min_length=3, max_length=500)
    providers: list[Literal['arxiv', 'semantic_scholar', 'openalex']] = ['arxiv', 'semantic_scholar']
    limit: int = Field(default=5, ge=1, le=12)
    year_from: int | None = None


@app.post('/api/sources/search')
async def preview_sources(request: SourcePreview):
    try:
        return await sources.search(request.topic, request.providers, request.limit, request.year_from)
    except sources.SourceError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post('/api/runs', status_code=202)
async def create_run(request: RunRequest):
    if request.mode == 'local':
        model = await agents.status()
        if not model['ready']:
            raise HTTPException(503, model['message'])
    if len(tasks) >= config.MAX_ACTIVE_RUNS:
        raise HTTPException(429, f'{len(tasks)} runs are already active. Wait for one to finish.')
    run = {'id': uuid4().hex, 'topic': request.topic, 'title': request.topic, 'mode': request.mode, 'status': 'queued',
           'stage': 'queued', 'created_at': now(), 'settings': request.settings.model_dump(), 'sources': [],
           'report': '', 'error': None, 'events': [], 'errors': {}}
    live[run['id']] = run
    store.save(run)
    tasks[run['id']] = asyncio.create_task(execute(run, request))
    return run


@app.get('/api/runs')
async def list_runs():
    return [summary(r) for r in store.list()]


@app.get('/api/runs/{run_id}')
async def get_run(run_id: str):
    return find(run_id)


@app.delete('/api/runs/{run_id}')
async def delete_run(run_id: str):
    """Cancels an active run; deletes a finished one."""
    find(run_id)
    task = tasks.get(run_id)
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        return store.get(run_id)
    store.delete(run_id)
    return {'deleted': run_id}


class Approval(BaseModel):
    approved: bool


@app.post('/api/runs/{run_id}/approval')
async def approve(run_id: str, request: Approval):
    run = find(run_id)
    if run['status'] != 'awaiting_approval':
        raise HTTPException(409, 'This report is not awaiting approval.')
    run['status'] = 'approving'
    store.save(run)

    async def unused(*_):
        raise ResearchError('No model calls are needed to resume an approval.')
    graph = build_graph(unused, unused, unused, checkpointer=state['checkpointer'])
    try:
        result = await graph.ainvoke(Command(resume=request.approved), {'configurable': {'thread_id': run_id}})
    except Exception as exc:
        logger.exception('Approval failed for %s', run_id)
        run['status'] = 'awaiting_approval'
        store.save(run)
        raise HTTPException(409, 'The saved review session could not be resumed. Run the research again.') from exc
    approved = result.get('approved') is True
    run.update(status='completed' if approved else 'rejected', stage='completed' if approved else 'rejected',
               approved=approved, finished_at=now())
    run['events'].append({'stage': run['status'], 'message': 'You approved the brief.' if approved
                          else 'You rejected the brief.', 'time': now()})
    store.save(run)
    return run


@app.get('/api/runs/{run_id}/export/{fmt}')
async def download(run_id: str, fmt: Literal['md', 'bib', 'html', 'json']):
    run = find(run_id)
    if not run.get('report'):
        raise HTTPException(409, 'This run has no report yet.')
    if fmt in ('md', 'html') and run['mode'] == 'local' and run['status'] != 'completed':
        raise HTTPException(409, 'Approve the brief before exporting it. Sources (BibTeX) and JSON stay available.')
    content, media, filename = export(run, fmt)
    return Response(content, media_type=media, headers={'Content-Disposition': f'attachment; filename="{filename}"'})


@app.get('/api/metrics')
async def aggregate():
    runs = [r for r in store.list(500) if r.get('metrics')]
    local = [r for r in runs if r['mode'] == 'local']

    def mean(key, rows):
        values = [r['metrics'][key] for r in rows if isinstance(r['metrics'].get(key), (int, float))]
        return round(sum(values) / len(values), 3) if values else None
    decided = [r for r in local if r['status'] in ('completed', 'rejected')]
    return {'runs': len(runs), 'local_runs': len(local),
            'qa_pass_rate': round(sum(r['metrics'].get('qa_passed') is True for r in local) / len(local), 3) if local else None,
            'first_draft_pass_rate': round(sum(r.get('attempts') == 1 and r['metrics'].get('qa_passed') is True
                                               for r in local) / len(local), 3) if local else None,
            'approval_rate': round(sum(r['status'] == 'completed' for r in decided) / len(decided), 3) if decided else None,
            'mean': {k: mean(k, local) for k in ('citation_validity', 'source_coverage', 'cited_sentence_rate', 'support_score')},
            'runs_with_unverified_numbers': sum(bool(r['metrics'].get('unverified_numbers')) for r in local),
            'trend': [summary(r) for r in local[:50]]}


@app.get('/{path:path}', include_in_schema=False)
async def frontend(path: str):
    if path.startswith('api/'):
        raise HTTPException(404, 'Unknown API route.')
    dist = config.FRONTEND_DIR
    candidate = (dist / path).resolve()
    if path and candidate.is_file() and dist.resolve() in candidate.parents:
        return FileResponse(candidate)
    if not (dist / 'index.html').exists():
        return JSONResponse({'detail': 'Frontend not built. Run ./run.sh or `npm run build` in frontend/.'}, 503)
    return FileResponse(dist / 'index.html')
