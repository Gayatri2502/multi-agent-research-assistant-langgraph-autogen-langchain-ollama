"""Deterministic quality metrics for a research brief.

These run without a model, so they are cheap, repeatable and independent of the QA agent
that wrote the verdict. They are proxies, not proof:

* citation_validity      share of cited IDs that exist among retrieved sources (must be 1.0)
* source_coverage        share of retrieved sources the brief actually cites
* cited_sentence_rate    share of body sentences carrying at least one citation
* support_score          per cited sentence: share of its content words found in the cited
                         abstracts (lexical support; paraphrase lowers it, so read it as a flag,
                         not a verdict). Sentences under 0.25 are listed as weakly supported.
* unverified_numbers     numbers in the brief that appear in none of the cited abstracts —
                         the most direct signal of invented statistics.
"""
from __future__ import annotations

import re

from .graph import cited_ids, split_sentences

STOP = set('''a an and are as at be been but by can could did do does for from had has have how if in into is it its
may might more most not of on or our such than that the their them then there these they this those to was were what
when which while who will with within without would also between both each other over under using use used based
shows show study paper results result approach method methods propose proposed work works new however across'''.split())
NUMBER = re.compile(r'(?<![\w.])(\d+(?:[.,]\d+)?)\s*(%|percent|x|×)?')


def content_words(text: str) -> set[str]:
    words = set()
    for w in re.findall(r'[a-z][a-z0-9-]+', text.lower()):
        if w in STOP or len(w) < 3:
            continue
        words.add(w[:-1] if len(w) > 4 and w.endswith('s') and not w.endswith('ss') else w)
    return words


TRAILING_CITATION = re.compile(r'([.!?])((?:\s*\[S\d+(?:\s*[,;]\s*S\d+)*\])+)')


def body_sentences(report: str) -> list[str]:
    """Sentences of the brief body, one paragraph at a time.

    Models often cite after the full stop ("... works. [S1]"). Those citations are moved in
    front of the punctuation first, so they stay with the sentence they belong to.
    """
    body = report.split('\n## Sources')[0]
    sentences = []
    for line in body.splitlines():
        line = line.strip()
        if not line or line.startswith(('#', '>', '|', '---')):
            continue
        line = TRAILING_CITATION.sub(lambda m: m.group(2) + m.group(1), line.lstrip('-*0123456789. '))
        sentences += [s.strip() for s in split_sentences(line) if len(s.split()) >= 5]
    return sentences


def numbers_in(text: str) -> set[str]:
    found = set()
    for value, unit in NUMBER.findall(text):
        value = value.replace(',', '')
        if re.fullmatch(r'(19|20)\d\d', value) or re.fullmatch(r'S?\d', value):  # years, citation-like digits
            continue
        found.add(value + ('%' if unit in ('%', 'percent') else ''))
    return found


def evaluate_report(report: str, sources: list[dict]) -> dict:
    by_id = {s['id']: s for s in sources}
    cited = cited_ids(report.split('\n## Sources')[0])
    sentences = body_sentences(report)
    rows = []
    for sentence in sentences:
        ids = sorted(cited_ids(sentence) & set(by_id))
        if not ids:
            rows.append({'sentence': sentence, 'sources': [], 'support': None})
            continue
        evidence = ' '.join(by_id[i]['abstract'] for i in ids)
        words = content_words(re.sub(r'\[[^\]]*\]', '', sentence))
        support = len(words & content_words(evidence)) / len(words) if words else 1.0
        evidence_numbers = {n.rstrip('%') for n in numbers_in(evidence)}
        unverified = sorted(n for n in numbers_in(sentence) if n.rstrip('%') not in evidence_numbers)
        rows.append({'sentence': sentence, 'sources': ids, 'support': round(support, 3), 'unverified_numbers': unverified})
    cited_rows = [r for r in rows if r['sources']]
    return {
        'citation_validity': round(len(cited & set(by_id)) / len(cited), 3) if cited else 0.0,
        'invalid_citations': sorted(cited - set(by_id)),
        'source_coverage': round(len(cited & set(by_id)) / len(by_id), 3) if by_id else 0.0,
        'uncited_sources': sorted(set(by_id) - cited),
        'cited_sentence_rate': round(len(cited_rows) / len(rows), 3) if rows else 0.0,
        'support_score': round(sum(r['support'] for r in cited_rows) / len(cited_rows), 3) if cited_rows else None,
        'weak_sentences': [r for r in cited_rows if r['support'] < 0.25][:20],
        'uncited_sentences': [r['sentence'] for r in rows if not r['sources']][:20],
        'unverified_numbers': sorted({n for r in cited_rows for n in r['unverified_numbers']}),
        'sentences': len(rows),
        'words': len(report.split('\n## Sources')[0].split()),
    }


def run_metrics(run: dict) -> dict:
    """Combine report metrics with workflow facts (attempts, QA, timings) for one run."""
    if not run.get('report') or not run.get('sources'):
        return {}
    quality = evaluate_report(run['report'], run['sources'])
    audit = run.get('audit') or {}
    stage_seconds: dict[str, float] = {}
    for event in run.get('events', []):
        if event.get('seconds') is not None:
            key = event.get('role') or event.get('stage')
            stage_seconds[key] = round(stage_seconds.get(key, 0) + event['seconds'], 2)
    return {**quality, 'qa_passed': audit.get('passed'), 'qa_issues': len(audit.get('issues', [])),
            'evidence_passages': len(audit.get('evidence', [])), 'attempts': run.get('attempts'),
            'stage_seconds': stage_seconds}
