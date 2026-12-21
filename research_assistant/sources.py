"""Paper retrieval from arXiv, Semantic Scholar and (with a key) OpenAlex.

Every provider returns the same normalised record:
    {id, title, abstract, url, published, year, authors, venue, doi, arxiv_id,
     citations, provider, providers}
Records are merged across providers by DOI, arXiv ID, or normalised title, so the
same paper found twice becomes one source (with both providers listed).

Rules that protect accuracy:
* Papers without an abstract are dropped: agents may only use text we can show.
* A failed provider never produces substitute sources; its error is reported.
* User input is reduced to plain search words; it is never passed as query syntax.
"""
from __future__ import annotations

import asyncio
import random
import re
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass

import httpx

from . import config

PROVIDERS = {
    'arxiv': {'label': 'arXiv', 'needs_key': False},
    'semantic_scholar': {'label': 'Semantic Scholar', 'needs_key': False},
    'openalex': {'label': 'OpenAlex', 'needs_key': False},  # works without a key; a free key raises the daily budget
}
USER_AGENT = 'ResearchStudio/2.0 (local research assistant' + (f'; mailto:{config.CONTACT_EMAIL}' if config.CONTACT_EMAIL else '') + ')'


class SourceError(ValueError):
    """A provider failed in a way the user should see."""


@dataclass
class Limiter:
    interval: float
    last: float = 0.0

    def __post_init__(self):
        self.lock = asyncio.Lock()

    async def wait(self):
        async with self.lock:
            delay = self.interval - (time.monotonic() - self.last)
            if delay > 0:
                await asyncio.sleep(delay)
            self.last = time.monotonic()


LIMITS = {'arxiv': Limiter(3.0), 'semantic_scholar': Limiter(1.1), 'openalex': Limiter(0.2)}
_CACHE: dict[tuple, tuple[float, list[dict]]] = {}
ATTEMPTS = 4
MAX_WAIT = 20.0


def backoff(attempt: int, response: httpx.Response | None = None) -> float:
    """Seconds to wait before retrying: the server's Retry-After if it sends one, else 2, 4, 8 s plus jitter."""
    retry_after = response.headers.get('retry-after', '') if response is not None else ''
    if retry_after.strip().isdigit():
        return min(float(retry_after), MAX_WAIT)
    return min(2.0 * 2 ** attempt + random.uniform(0, 1), MAX_WAIT)


def rate_limit_message(name: str) -> str:
    if name == 'semantic_scholar' and not config.SEMANTIC_SCHOLAR_API_KEY:
        return ('Semantic Scholar is busy: its free, shared rate limit was reached (HTTP 429) after several retries. '
                'Results come from the other databases. A free SEMANTIC_SCHOLAR_API_KEY in .env gives you your own limit.')
    if name == 'openalex' and not config.OPENALEX_API_KEY:
        return ('OpenAlex is rate-limiting requests (HTTP 429): the keyless daily budget is used up. '
                'A free OPENALEX_API_KEY in .env gives a 10x larger budget.')
    return f'{PROVIDERS[name]["label"]} is rate-limiting requests (HTTP 429) after several retries. Try again in a minute.'


def search_words(topic: str) -> list[str]:
    words = re.findall(r'[\w-]+', topic, flags=re.UNICODE)[:25]
    if not words:
        raise SourceError('Enter a topic containing letters or numbers.')
    return words


def clean(text: str | None) -> str:
    text = re.sub(r'\\(?:textit|textbf|emph|texttt|mathrm)\{([^{}]*)\}', r'\1', text or '')
    text = re.sub(r'\$([^$]{1,40})\$', r'\1', text)
    return ' '.join(text.split())


def record(provider: str, **fields) -> dict:
    base = {'title': '', 'abstract': '', 'url': '', 'published': '', 'year': None, 'authors': [], 'venue': '',
            'doi': '', 'arxiv_id': '', 'citations': None}
    base.update({k: v for k, v in fields.items() if v not in (None, '')})
    base['title'], base['abstract'] = clean(base['title']), clean(base['abstract'])[:6000]
    base['doi'] = base['doi'].lower().removeprefix('https://doi.org/')
    base['provider'], base['providers'] = provider, [provider]
    return base


# ---------------- arXiv ----------------
def parse_arxiv(xml: str) -> list[dict]:
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise SourceError('arXiv returned an unreadable response.') from exc
    ns = {'a': 'http://www.w3.org/2005/Atom', 'arxiv': 'http://arxiv.org/schemas/atom'}

    def value(entry, name):
        node = entry.find(name, ns)
        return clean(''.join(node.itertext())) if node is not None else ''

    results = []
    for entry in root.findall('a:entry', ns):
        url = value(entry, 'a:id')
        if 'api/errors' in url:
            raise SourceError('arXiv could not parse that search. Use a short plain-language topic.')
        match = re.match(r'https?://arxiv\.org/abs/([\w./-]+?)(v\d+)?$', url)
        if not match:
            continue
        published = value(entry, 'a:published')[:10]
        results.append(record(
            'arxiv', title=value(entry, 'a:title'), abstract=value(entry, 'a:summary'),
            url=f'https://arxiv.org/abs/{match.group(1)}', published=published,
            year=int(published[:4]) if published[:4].isdigit() else None, arxiv_id=match.group(1),
            authors=[value(a, 'a:name') for a in entry.findall('a:author', ns)][:12],
            doi=value(entry, 'arxiv:doi'), venue=value(entry, 'arxiv:journal_ref') or 'arXiv preprint'))
    return [r for r in results if r['title'] and r['abstract']]


async def arxiv(client: httpx.AsyncClient, topic: str, limit: int, year_from: int | None) -> list[dict]:
    query = ' AND '.join(f'all:"{w}"' for w in search_words(topic))
    response = await client.get('https://export.arxiv.org/api/query', params={
        'search_query': query, 'start': 0, 'max_results': limit * 2 if year_from else limit, 'sortBy': 'relevance'})
    response.raise_for_status()
    return parse_arxiv(response.text)


# ---------------- Semantic Scholar ----------------
S2_FIELDS = 'title,abstract,url,year,publicationDate,venue,authors,externalIds,citationCount'


def parse_semantic_scholar(payload: dict) -> list[dict]:
    results = []
    for paper in payload.get('data') or []:
        ids = paper.get('externalIds') or {}
        arxiv_id = ids.get('ArXiv') or ''
        results.append(record(
            'semantic_scholar', title=paper.get('title'), abstract=paper.get('abstract'),
            url=f'https://arxiv.org/abs/{arxiv_id}' if arxiv_id else paper.get('url'),
            published=paper.get('publicationDate') or (str(paper['year']) if paper.get('year') else ''),
            year=paper.get('year'), venue=paper.get('venue'), doi=ids.get('DOI') or '', arxiv_id=arxiv_id,
            authors=[a.get('name', '') for a in paper.get('authors') or []][:12],
            citations=paper.get('citationCount')))
    return [r for r in results if r['title'] and r['abstract']]


async def semantic_scholar(client: httpx.AsyncClient, topic: str, limit: int, year_from: int | None) -> list[dict]:
    params = {'query': ' '.join(search_words(topic)), 'limit': min(limit * 2, 100), 'fields': S2_FIELDS}
    if year_from:
        params['year'] = f'{year_from}-'
    headers = {'x-api-key': config.SEMANTIC_SCHOLAR_API_KEY} if config.SEMANTIC_SCHOLAR_API_KEY else {}
    response = await client.get('https://api.semanticscholar.org/graph/v1/paper/search', params=params, headers=headers)
    response.raise_for_status()
    return parse_semantic_scholar(response.json())


# ---------------- OpenAlex ----------------
def inverted_to_text(index: dict | None) -> str:
    if not index:
        return ''
    positions = [(pos, word) for word, places in index.items() for pos in places]
    return ' '.join(word for _, word in sorted(positions))


def parse_openalex(payload: dict) -> list[dict]:
    results = []
    for work in payload.get('results') or []:
        ids = work.get('ids') or {}
        location = work.get('primary_location') or {}
        source = location.get('source') or {}
        doi = (work.get('doi') or ids.get('doi') or '')
        results.append(record(
            'openalex', title=work.get('display_name') or work.get('title'),
            abstract=inverted_to_text(work.get('abstract_inverted_index')),
            url=doi or location.get('landing_page_url') or work.get('id'), published=work.get('publication_date'),
            year=work.get('publication_year'), venue=source.get('display_name'), doi=doi,
            authors=[(a.get('author') or {}).get('display_name', '') for a in work.get('authorships') or []][:12],
            citations=work.get('cited_by_count')))
    return [r for r in results if r['title'] and r['abstract']]


async def openalex(client: httpx.AsyncClient, topic: str, limit: int, year_from: int | None) -> list[dict]:
    params = {'search': ' '.join(search_words(topic)), 'per_page': min(limit * 2, 100), 'filter': 'has_abstract:true',
              'select': 'id,doi,ids,display_name,publication_year,publication_date,primary_location,authorships,'
                        'cited_by_count,abstract_inverted_index'}
    if config.OPENALEX_API_KEY:
        params['api_key'] = config.OPENALEX_API_KEY
    if year_from:
        params['filter'] += f',from_publication_date:{year_from}-01-01'
    response = await client.get('https://api.openalex.org/works', params=params)
    response.raise_for_status()
    return parse_openalex(response.json())


FETCHERS = {'arxiv': arxiv, 'semantic_scholar': semantic_scholar, 'openalex': openalex}


# ---------------- merge ----------------
def title_key(title: str) -> str:
    return re.sub(r'[^a-z0-9]', '', title.lower())[:120]


def merge(groups: list[list[dict]], limit: int, year_from: int | None = None) -> list[dict]:
    """Interleave providers (round-robin keeps each provider's best results) and de-duplicate."""
    merged: list[dict] = []
    index: dict[str, dict] = {}
    for rank in range(max((len(g) for g in groups), default=0)):
        for group in groups:
            if rank >= len(group):
                continue
            paper = group[rank]
            if year_from and paper.get('year') and paper['year'] < year_from:
                continue
            keys = [k for k in (paper['doi'] and 'doi:' + paper['doi'], paper['arxiv_id'] and 'arxiv:' + paper['arxiv_id'],
                                'title:' + title_key(paper['title'])) if k]
            existing = next((index[k] for k in keys if k in index), None)
            if existing:
                for field in ('doi', 'arxiv_id', 'venue', 'citations', 'year'):
                    if not existing.get(field) and paper.get(field):
                        existing[field] = paper[field]
                if paper['provider'] not in existing['providers']:
                    existing['providers'].append(paper['provider'])
                if len(paper['abstract']) > len(existing['abstract']):
                    existing['abstract'] = paper['abstract']
            elif len(merged) < limit:
                existing = dict(paper)
                merged.append(existing)
            else:
                continue
            for key in keys:
                index[key] = existing
    for number, paper in enumerate(merged, 1):
        paper['id'] = f'S{number}'
    return merged


async def search(topic: str, providers: list[str], limit: int = 5, year_from: int | None = None) -> dict:
    """Search the chosen providers concurrently. Returns {'sources': [...], 'errors': {provider: message}}."""
    providers = [p for p in dict.fromkeys(providers) if p in FETCHERS] or ['arxiv']
    key = (topic.strip().lower(), tuple(providers), limit, year_from)
    cached = _CACHE.get(key)
    if cached and time.monotonic() - cached[0] < 900:
        return {'sources': [dict(s, providers=list(s['providers'])) for s in cached[1]], 'errors': {}, 'cached': True}
    errors: dict[str, str] = {}

    async def run(name):
        label = PROVIDERS[name]['label']
        for attempt in range(ATTEMPTS):
            await LIMITS[name].wait()
            try:
                async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={'User-Agent': USER_AGENT}) as client:
                    return await FETCHERS[name](client, topic, limit, year_from)
            except SourceError as exc:
                errors[name] = str(exc)
                return []
            except httpx.HTTPStatusError as exc:
                status = exc.response.status_code
                if status not in (429, 500, 502, 503, 504) or attempt == ATTEMPTS - 1:
                    errors[name] = rate_limit_message(name) if status == 429 else f'{label} returned HTTP {status}.'
                    return []
                await asyncio.sleep(backoff(attempt, exc.response))
            except (httpx.TimeoutException, httpx.NetworkError, ValueError):
                if attempt == ATTEMPTS - 1:
                    errors[name] = f'{label} is unreachable.'
                    return []
                await asyncio.sleep(backoff(attempt))
        return []

    groups = await asyncio.gather(*(run(p) for p in providers))
    sources = merge(list(groups), limit, year_from)
    if sources and not errors:
        if len(_CACHE) >= 128:
            _CACHE.pop(next(iter(_CACHE)))
        _CACHE[key] = (time.monotonic(), sources)
    return {'sources': sources, 'errors': errors, 'cached': False}
