"""SQLite persistence for runs, so history, metrics and pending approvals survive restarts."""
from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path

JSON_FIELDS = ('settings', 'sources', 'audit', 'events', 'metrics', 'drafts', 'errors')
COLUMNS = ('id', 'topic', 'mode', 'status', 'stage', 'created_at', 'finished_at', 'error', 'report', 'notes',
           'analysis', 'attempts', 'approved', 'title') + JSON_FIELDS


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.lock = threading.Lock()
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute(f"CREATE TABLE IF NOT EXISTS runs ({', '.join(c + ' TEXT' for c in COLUMNS)}, PRIMARY KEY(id))")
        self.db.commit()

    def save(self, run: dict) -> None:
        row = {c: run.get(c) for c in COLUMNS}
        for field in JSON_FIELDS:
            row[field] = json.dumps(run.get(field) if run.get(field) is not None else None)
        row['attempts'] = run.get('attempts')
        row['approved'] = None if run.get('approved') is None else int(bool(run['approved']))
        with self.lock:
            self.db.execute(f"INSERT OR REPLACE INTO runs ({', '.join(COLUMNS)}) VALUES ({', '.join('?' * len(COLUMNS))})",
                            [row[c] for c in COLUMNS])
            self.db.commit()

    def _decode(self, row) -> dict:
        run = dict(row)
        for field in JSON_FIELDS:
            run[field] = json.loads(run[field]) if run[field] else None
        run['attempts'] = int(run['attempts']) if run['attempts'] not in (None, '') else None
        run['approved'] = None if run['approved'] in (None, '') else bool(int(run['approved']))
        run['events'] = run['events'] or []
        run['sources'] = run['sources'] or []
        return run

    def get(self, run_id: str) -> dict | None:
        with self.lock:
            row = self.db.execute('SELECT * FROM runs WHERE id = ?', (run_id,)).fetchone()
        return self._decode(row) if row else None

    def list(self, limit: int = 200) -> list[dict]:
        with self.lock:
            rows = self.db.execute('SELECT * FROM runs ORDER BY created_at DESC LIMIT ?', (limit,)).fetchall()
        return [self._decode(r) for r in rows]

    def delete(self, run_id: str) -> None:
        with self.lock:
            self.db.execute('DELETE FROM runs WHERE id = ?', (run_id,))
            self.db.commit()

    def mark_interrupted(self) -> None:
        """Runs that were mid-flight when the server stopped cannot resume their model calls."""
        with self.lock:
            self.db.execute("UPDATE runs SET status='failed', stage='failed', error='The server stopped during this run. "
                            "Start it again.' WHERE status IN ('queued', 'running', 'approving')")
            self.db.commit()
