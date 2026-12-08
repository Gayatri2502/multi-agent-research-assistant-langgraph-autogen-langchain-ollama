"""Runtime settings, read from the environment (and .env) once at import."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()
PROJECT_DIR = Path(__file__).resolve().parent.parent

OLLAMA_BASE_URL = os.getenv('OLLAMA_BASE_URL', 'http://127.0.0.1:11434').rstrip('/')
OLLAMA_MODEL = os.getenv('OLLAMA_MODEL', 'nemotron-3-nano:4b')
DATA_DIR = Path(os.getenv('RESEARCH_DATA_DIR', str(PROJECT_DIR / '.research')))
FRONTEND_DIR = Path(os.getenv('RESEARCH_FRONTEND', str(PROJECT_DIR / 'frontend' / 'dist')))
SEMANTIC_SCHOLAR_API_KEY = os.getenv('SEMANTIC_SCHOLAR_API_KEY', '')
OPENALEX_API_KEY = os.getenv('OPENALEX_API_KEY', '')
CONTACT_EMAIL = os.getenv('RESEARCH_CONTACT_EMAIL', '')
ALLOWED_ORIGINS = [o.strip().rstrip('/') for o in os.getenv(
    'RESEARCH_ALLOWED_ORIGINS',
    'http://127.0.0.1:8002,http://localhost:8002,http://127.0.0.1:5173,http://localhost:5173,'
    'https://multi-agent-research-langgraph-autogen-langchain-ollama.vercel.app').split(',') if o.strip()]
MAX_ACTIVE_RUNS = int(os.getenv('RESEARCH_MAX_ACTIVE', '2'))
