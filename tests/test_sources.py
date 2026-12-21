import asyncio

import httpx

from research_assistant import sources

ARXIV = '''<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
<entry><id>http://arxiv.org/abs/2309.15217v2</id><published>2023-09-26T00:00:00Z</published>
<title>RAGAS: Automated Evaluation of
 Retrieval Augmented Generation</title><summary>We introduce a framework for reference-free evaluation.</summary>
<author><name>Shahul Es</name></author><author><name>Jithin James</name></author></entry>
<entry><id>http://arxiv.org/abs/9999.00001v1</id><title>No abstract</title><summary></summary></entry>
</feed>'''

S2 = {'data': [
    {'title': 'RAGAS: Automated evaluation of retrieval augmented generation', 'abstract': 'A longer abstract about '
     'reference-free evaluation of RAG pipelines.', 'year': 2023, 'venue': 'EACL', 'citationCount': 400,
     'externalIds': {'ArXiv': '2309.15217', 'DOI': '10.18653/v1/2024.eacl-demo.16'}, 'authors': [{'name': 'Shahul Es'}]},
    {'title': 'Benchmarking RAG', 'abstract': None, 'year': 2024, 'externalIds': {}},
    {'title': 'ARES: An Automated Evaluation Framework', 'abstract': 'ARES evaluates RAG systems with judges.',
     'year': 2023, 'url': 'https://www.semanticscholar.org/paper/abc', 'externalIds': {'DOI': '10.1/ares'}, 'authors': []},
]}


def test_arxiv_parse_normalises_ids_and_drops_empty_abstracts():
    [paper] = sources.parse_arxiv(ARXIV)
    assert paper['arxiv_id'] == '2309.15217' and paper['url'] == 'https://arxiv.org/abs/2309.15217'
    assert paper['title'] == 'RAGAS: Automated Evaluation of Retrieval Augmented Generation'
    assert paper['authors'] == ['Shahul Es', 'Jithin James'] and paper['year'] == 2023


def test_semantic_scholar_skips_papers_without_abstracts():
    papers = sources.parse_semantic_scholar(S2)
    assert [p['title'][:5] for p in papers] == ['RAGAS', 'ARES:']
    assert papers[0]['url'] == 'https://arxiv.org/abs/2309.15217' and papers[0]['citations'] == 400


def test_openalex_rebuilds_inverted_abstract():
    work = {'display_name': 'Paper', 'abstract_inverted_index': {'evaluation': [1], 'RAG': [0], 'matters': [2]},
            'publication_year': 2024, 'doi': 'https://doi.org/10.5/x', 'authorships': [{'author': {'display_name': 'A B'}}]}
    [paper] = sources.parse_openalex({'results': [work]})
    assert paper['abstract'] == 'RAG evaluation matters' and paper['doi'] == '10.5/x'


def test_merge_deduplicates_across_providers_and_numbers_sources():
    arxiv = sources.parse_arxiv(ARXIV)
    s2 = sources.parse_semantic_scholar(S2)
    merged = sources.merge([arxiv, s2], limit=5)
    assert [p['id'] for p in merged] == ['S1', 'S2']
    assert merged[0]['providers'] == ['arxiv', 'semantic_scholar']
    assert merged[0]['doi'] == '10.18653/v1/2024.eacl-demo.16'  # filled in from the second provider
    assert 'longer abstract' in merged[0]['abstract']


def test_year_filter_and_limit():
    s2 = sources.parse_semantic_scholar(S2)
    assert sources.merge([s2], limit=1)[0]['title'].startswith('RAGAS')
    assert sources.merge([s2], limit=5, year_from=2024) == []


def test_failed_provider_reports_error_without_inventing_sources(monkeypatch):
    async def broken(*_):
        raise sources.SourceError('OpenAlex needs a free API key')

    async def working(*_):
        return sources.parse_arxiv(ARXIV)
    monkeypatch.setitem(sources.FETCHERS, 'openalex', broken)
    monkeypatch.setitem(sources.FETCHERS, 'arxiv', working)
    monkeypatch.setattr(sources, 'LIMITS', {k: sources.Limiter(0) for k in sources.FETCHERS})
    result = asyncio.run(sources.search('rag evaluation unique-1', ['arxiv', 'openalex'], 3))
    assert len(result['sources']) == 1 and 'API key' in result['errors']['openalex']


def _rate_limited(retry_after=None):
    request = httpx.Request('GET', 'https://api.semanticscholar.org/graph/v1/paper/search')
    headers = {'retry-after': retry_after} if retry_after else {}
    response = httpx.Response(429, request=request, headers=headers)
    return httpx.HTTPStatusError('429', request=request, response=response)


def test_rate_limit_retries_with_backoff_then_succeeds(monkeypatch):
    calls, waits = [], []

    async def flaky(client, topic, limit, year_from):
        calls.append(1)
        if len(calls) < 3:
            raise _rate_limited('3' if len(calls) == 1 else None)
        return sources.parse_semantic_scholar(S2)

    async def no_sleep(seconds):
        waits.append(seconds)
    monkeypatch.setitem(sources.FETCHERS, 'semantic_scholar', flaky)
    monkeypatch.setattr(sources.asyncio, 'sleep', no_sleep)
    monkeypatch.setattr(sources, 'LIMITS', {k: sources.Limiter(0) for k in sources.LIMITS})
    sources._CACHE.clear()
    result = asyncio.run(sources.search('rag evaluation retry', ['semantic_scholar'], 5))
    assert result['errors'] == {} and result['sources'] and len(calls) == 3
    assert waits[0] == 3.0 and 4.0 <= waits[1] <= 5.0  # Retry-After honoured, then exponential backoff


def test_persistent_rate_limit_explains_the_free_key(monkeypatch):
    async def always_limited(client, topic, limit, year_from):
        raise _rate_limited()

    async def no_sleep(seconds):
        return None
    monkeypatch.setitem(sources.FETCHERS, 'semantic_scholar', always_limited)
    monkeypatch.setattr(sources.asyncio, 'sleep', no_sleep)
    monkeypatch.setattr(sources, 'LIMITS', {k: sources.Limiter(0) for k in sources.LIMITS})
    monkeypatch.setattr(sources.config, 'SEMANTIC_SCHOLAR_API_KEY', '')
    sources._CACHE.clear()
    result = asyncio.run(sources.search('rag evaluation limited', ['semantic_scholar'], 5))
    assert 'SEMANTIC_SCHOLAR_API_KEY' in result['errors']['semantic_scholar']


def test_openalex_works_without_a_key(monkeypatch):
    seen = {}

    def handler(request):
        seen.update(request.url.params)
        return httpx.Response(200, json={'results': []})
    monkeypatch.setattr(sources.config, 'OPENALEX_API_KEY', '')

    async def call():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await sources.openalex(client, 'rag evaluation', 3, 2022)
    assert asyncio.run(call()) == []
    assert 'api_key' not in seen and seen['filter'] == 'has_abstract:true,from_publication_date:2022-01-01'
    assert sources.PROVIDERS['openalex']['needs_key'] is False
