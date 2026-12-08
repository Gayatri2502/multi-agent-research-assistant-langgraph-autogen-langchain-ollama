"""Command-line research: python -m research_assistant "topic" [--mode local|extractive]."""
import argparse
import asyncio
from pathlib import Path

from . import agents, sources
from .graph import ResearchError, build_graph, extractive_report
from .metrics import run_metrics


async def research(topic, mode, providers, limit):
    found_errors = {}

    async def search(t):
        result = await sources.search(t, providers, limit)
        found_errors.update(result['errors'])
        return result['sources']

    async def progress(event):
        print(f"[{event['stage']}] {event['message']}")

    if mode == 'extractive':
        found = await search(topic)
        if not found:
            raise ResearchError('No papers matched. ' + ' '.join(found_errors.values()))
        return {'report': extractive_report(topic, found), 'sources': found, 'mode': mode}
    async with agents.runtime() as (agent_call, audit_call):
        result = await build_graph(agent_call, audit_call, search, progress).ainvoke({'topic': topic, 'attempts': 0})
    return {**result, 'mode': mode}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('topic')
    parser.add_argument('--mode', choices=['local', 'extractive'], default='extractive')
    parser.add_argument('--providers', default='arxiv,semantic_scholar')
    parser.add_argument('--sources', type=int, default=5, choices=range(1, 13), metavar='1-12')
    parser.add_argument('--output', type=Path, default=Path('reports/report.md'))
    args = parser.parse_args()
    try:
        result = asyncio.run(research(args.topic, args.mode, args.providers.split(','), args.sources))
    except (ResearchError, sources.SourceError, TimeoutError) as exc:
        parser.exit(1, f'Research failed: {exc}\n')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(result['report'], encoding='utf-8')
    metrics = run_metrics({**result, 'events': []})
    print(f"Report written to {args.output}")
    print(f"Citation validity {metrics['citation_validity']:.2f} · coverage {metrics['source_coverage']:.2f} · "
          f"support {metrics['support_score'] if metrics['support_score'] is not None else 'n/a'} · unverified numbers {metrics['unverified_numbers'] or 'none'}")


if __name__ == '__main__':
    main()
