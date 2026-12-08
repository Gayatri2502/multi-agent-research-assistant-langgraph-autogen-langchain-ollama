import asyncio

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
