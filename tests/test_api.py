import importlib
import time
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient

from tests.test_graph import DRAFT, GOOD, SOURCE


@pytest.fixture()
def app_module(tmp_path, monkeypatch):
    monkeypatch.setenv('RESEARCH_DATA_DIR', str(tmp_path / 'data'))
    from research_assistant import config
    importlib.reload(config)
    from research_assistant import app as module
    module = importlib.reload(module)

    async def fake_search(topic, providers, limit, year_from=None):
        return {'sources': [dict(SOURCE)], 'errors': {}, 'cached': False}

    async def ready():
        return {'running': True, 'ready': True, 'model': 'test', 'installed': ['test'], 'message': 'ok'}

    @asynccontextmanager
    async def runtime(*_):
        async def agent(role, prompt):
            return DRAFT if role == 'writer' else role + ' notes [S1]'

        async def audit(prompt):
            return GOOD
        yield agent, audit
    monkeypatch.setattr(module.sources, 'search', fake_search)
    monkeypatch.setattr(module.agents, 'status', ready)
    monkeypatch.setattr(module.agents, 'runtime', runtime)
    return module


def wait(client, run_id, statuses):
    for _ in range(200):
        run = client.get(f'/api/runs/{run_id}').json()
        if run['status'] in statuses:
            return run
        time.sleep(0.05)
    raise AssertionError(run)


def test_local_run_metrics_approval_survives_restart_and_export(app_module):
    with TestClient(app_module.app) as client:
        run = client.post('/api/runs', json={'topic': 'rag evaluation', 'settings': {'providers': ['arxiv']}}).json()
        run = wait(client, run['id'], {'awaiting_approval', 'failed', 'needs_review'})
        assert run['status'] == 'awaiting_approval', run
        assert run['metrics']['citation_validity'] == 1.0 and run['title'] == 'Research brief'
        assert client.get(f"/api/runs/{run['id']}/export/md").status_code == 409  # not approved yet
        assert client.get(f"/api/runs/{run['id']}/export/bib").status_code == 200
    # New TestClient = app restart: the approval must resume from the SQLite checkpoint.
    with TestClient(app_module.app) as client:
        approved = client.post(f"/api/runs/{run['id']}/approval", json={'approved': True}).json()
        assert approved['status'] == 'completed' and approved['approved'] is True
        md = client.get(f"/api/runs/{run['id']}/export/md")
        assert md.status_code == 200 and 'attachment; filename="rag-evaluation.md"' == md.headers['content-disposition']
        history = client.get('/api/runs').json()
        assert history[0]['id'] == run['id'] and history[0]['metrics']['qa_passed'] is True
        overview = client.get('/api/metrics').json()
        assert overview['local_runs'] == 1 and overview['approval_rate'] == 1.0
        assert client.delete(f"/api/runs/{run['id']}").json() == {'deleted': run['id']}


def test_extractive_mode_completes_without_model(app_module):
    with TestClient(app_module.app) as client:
        run = client.post('/api/runs', json={'topic': 'rag evaluation', 'mode': 'extractive'}).json()
        run = wait(client, run['id'], {'completed', 'failed'})
        assert run['status'] == 'completed' and 'no AI synthesis' in run['report']
        assert client.get(f"/api/runs/{run['id']}/export/html").status_code == 200


def test_validation_origin_guard_and_config(app_module):
    with TestClient(app_module.app) as client:
        assert client.post('/api/runs', json={'topic': 'x'}).status_code == 422
        assert client.post('/api/runs', json={'topic': 'valid topic', 'settings': {'limit': 50}}).status_code == 422
        assert client.get('/api/config', headers={'Origin': 'https://evil.example'}).status_code == 403
        cfg = client.get('/api/config').json()
        assert cfg['providers']['openalex']['available'] is True and 'openalex' in cfg['defaults']['providers'] and cfg['defaults']['max_revisions'] == 2
        assert client.get('/api/runs/nope').status_code == 404
