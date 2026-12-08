from research_assistant.export import bibtex, export, printable_html
from research_assistant.metrics import evaluate_report

SOURCES = [
    {'id': 'S1', 'title': 'Retrieval evaluation', 'abstract': 'Hybrid retrieval improved recall by 12% on BEIR benchmarks.',
     'authors': ['Ada Lovelace', 'Alan Turing'], 'year': 2024, 'url': 'https://arxiv.org/abs/2401.00001',
     'arxiv_id': '2401.00001', 'doi': '', 'venue': 'arXiv preprint'},
    {'id': 'S2', 'title': 'Unused source', 'abstract': 'Something else entirely.', 'authors': [], 'year': 2023, 'url': ''},
]
REPORT = ('# Brief\n\n## Findings\nHybrid retrieval improved recall by 12% on BEIR benchmarks [S1]. '
          'Hybrid retrieval improved recall by 40% on every dataset [S1]. '
          'Quantum annealing transforms protein folding pipelines dramatically [S1]. '
          'This sentence has no citation at all here.\n\n## Sources\n- [S1] Retrieval evaluation')


def test_metrics_flag_invented_numbers_weak_support_and_coverage():
    m = evaluate_report(REPORT, SOURCES)
    assert m['citation_validity'] == 1.0
    assert m['source_coverage'] == 0.5 and m['uncited_sources'] == ['S2']
    assert m['unverified_numbers'] == ['40%']
    assert any('Quantum' in row['sentence'] for row in m['weak_sentences'])
    assert m['cited_sentence_rate'] == 0.75
    assert m['uncited_sentences'] == ['This sentence has no citation at all here.']


def test_invalid_citations_are_counted():
    m = evaluate_report('# B\n\nA claim about recall [S9] and more words here.', SOURCES)
    assert m['citation_validity'] == 0.0 and m['invalid_citations'] == ['S9']


def test_bibtex_and_html_export_escape_content():
    bib = bibtex(SOURCES)
    assert '@misc{lovelace2024retrieval' in bib and 'eprint = {2401.00001}' in bib
    page = printable_html({'topic': 't', 'title': '<script>x</script>', 'status': 'completed', 'approved': True,
                           'report': '# Title <img src=x onerror=alert(1)>\n\nText [S1]'})
    assert '<script>' not in page and '<img' not in page and '<sup>[S1]</sup>' in page


def test_export_formats():
    run = {'topic': 'RAG eval!', 'report': REPORT, 'sources': SOURCES, 'status': 'completed', 'mode': 'local'}
    content, media, name = export(run, 'md')
    assert name == 'rag-eval.md' and media == 'text/markdown'
    assert export(run, 'json')[0].startswith('{')


def test_citation_after_full_stop_belongs_to_the_previous_sentence():
    report = ('# B\n\nHybrid retrieval improved recall by 12% on BEIR benchmarks. [S1]\n\n'
              'Hybrid retrieval improved recall on BEIR. [S1] Something else entirely here too. [S2]')
    m = evaluate_report(report, SOURCES)
    assert m['cited_sentence_rate'] == 1.0 and m['support_score'] > 0.85
    assert [r['sources'] for r in m['weak_sentences']] == []
