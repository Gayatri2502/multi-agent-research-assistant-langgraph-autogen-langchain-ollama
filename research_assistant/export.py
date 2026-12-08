"""Export a finished brief as Markdown, BibTeX, printable HTML, or JSON."""
from __future__ import annotations

import html
import json
import re


def bibtex(sources: list[dict]) -> str:
    entries = []
    for s in sources:
        first = (s.get('authors') or ['anon'])[0].split()[-1] if s.get('authors') else 'anon'
        word = next((w for w in re.findall(r'[A-Za-z]+', s['title']) if len(w) > 3), 'paper')
        key = re.sub(r'[^A-Za-z0-9]', '', f"{first}{s.get('year') or ''}{word}").lower() or s['id']
        fields = {'title': '{' + s['title'] + '}', 'author': ' and '.join(s.get('authors') or []),
                  'year': str(s.get('year') or ''), 'url': s.get('url', ''), 'doi': s.get('doi', ''),
                  'eprint': s.get('arxiv_id', ''), 'archivePrefix': 'arXiv' if s.get('arxiv_id') else '',
                  'journal': s.get('venue', ''), 'note': f"Research Studio source {s['id']}"}
        body = ',\n'.join(f'  {k} = {{{v}}}' for k, v in fields.items() if v)
        kind = 'misc' if s.get('arxiv_id') and not s.get('doi') else 'article'
        entries.append(f'@{kind}{{{key},\n{body}\n}}')
    return '\n\n'.join(entries) + '\n'


def markdown_to_html(text: str) -> str:
    """Small, safe Markdown subset: headings, lists, paragraphs, bold, links. Everything is escaped first."""
    out, in_list = [], False
    for line in text.splitlines():
        escaped = html.escape(line)
        escaped = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', escaped)
        escaped = re.sub(r'(https?://[^\s<]+)', r'<a href="\1">\1</a>', escaped)
        escaped = re.sub(r'\[(S\d+)\]', r'<sup>[\1]</sup>', escaped)
        heading = re.match(r'^(#{1,4})\s+(.*)', escaped)
        item = re.match(r'^\s*[-*]\s+(.*)', escaped)
        if not item and in_list:
            out.append('</ul>')
            in_list = False
        if heading:
            level = len(heading.group(1))
            out.append(f'<h{level}>{heading.group(2)}</h{level}>')
        elif item:
            if not in_list:
                out.append('<ul>')
                in_list = True
            out.append(f'<li>{item.group(1)}</li>')
        elif escaped.startswith('&gt;'):
            out.append(f'<blockquote>{escaped[4:].strip()}</blockquote>')
        elif escaped.strip():
            out.append(f'<p>{escaped}</p>')
    if in_list:
        out.append('</ul>')
    return '\n'.join(out)


def printable_html(run: dict) -> str:
    title = html.escape(run.get('title') or run['topic'])
    status = 'Approved by reviewer' if run.get('approved') else f"Status: {run['status']}"
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>
<style>body{{font:15px/1.65 Georgia,serif;max-width:720px;margin:40px auto;padding:0 20px;color:#111}}
h1{{font-size:26px}}h2{{font-size:18px;margin-top:28px}}sup{{color:#555}}blockquote{{color:#555;border-left:3px solid #ccc;margin:0;padding-left:12px}}
.meta{{color:#666;font:12px system-ui;border-bottom:1px solid #ddd;padding-bottom:10px}}@media print{{a{{color:inherit}}}}</style></head>
<body><p class="meta">Research Studio · {status} · Based on paper abstracts only; verify against full papers.</p>
{markdown_to_html(run['report'])}</body></html>'''


def export(run: dict, fmt: str) -> tuple[str, str, str]:
    """Return (content, media type, filename)."""
    slug = re.sub(r'[^a-z0-9]+', '-', run['topic'].lower()).strip('-')[:50] or 'research'
    if fmt == 'md':
        return run['report'], 'text/markdown', f'{slug}.md'
    if fmt == 'bib':
        return bibtex(run['sources']), 'application/x-bibtex', f'{slug}.bib'
    if fmt == 'html':
        return printable_html(run), 'text/html', f'{slug}.html'
    if fmt == 'json':
        keep = ('id', 'topic', 'mode', 'status', 'created_at', 'settings', 'sources', 'report', 'audit', 'metrics', 'approved')
        return json.dumps({k: run.get(k) for k in keep}, indent=2), 'application/json', f'{slug}.json'
    raise ValueError('Unknown export format.')
