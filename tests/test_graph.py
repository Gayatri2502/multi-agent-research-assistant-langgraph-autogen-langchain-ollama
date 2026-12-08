import asyncio

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from research_assistant.graph import PassageAudit, build_graph, check_audit, cited_ids, passage_context

SOURCE = {'id': 'S1', 'title': 'Evidence study', 'url': 'https://arxiv.org/abs/2309.15217', 'year': 2023,
          'abstract': 'Evaluation requires checking retrieval quality and faithful use of evidence. Abstracts omit detailed experimental methods.'}
DRAFT = ('# Research brief\n\n' + ('Evaluation requires checking retrieval quality and faithful use of evidence [S1]. ' * 9) +
         '\n\n## Limitations\nAbstracts omit detailed experimental methods [S1].')
GOOD = {'passed': True, 'issues': [], 'evidence': [{'passage_id': 'S1:P1', 'claim': 'Evaluation needs evidence checks.'}]}


async def search(_):
    return [dict(SOURCE)]


def test_cited_ids_handles_grouped_citations():
    assert cited_ids('A [S1, S3] and [S2; S4] but not [Fig 2]') == {'S1', 'S2', 'S3', 'S4'}


def test_parallel_branches_join_then_real_interrupt_and_resume():
    async def scenario():
        started, both, calls = set(), asyncio.Event(), []

        async def agent(role, prompt):
            calls.append(role)
            if role in ('researcher', 'analyst'):
                started.add(role)
                if len(started) == 2:
                    both.set()
                await asyncio.wait_for(both.wait(), 1)  # proves the two branches run concurrently
                return role + ' notes [S1]'
            assert 'researcher notes' in prompt and 'analyst notes' in prompt
            return DRAFT

        async def audit(prompt):
            assert 'S1:P1' in prompt
            return GOOD
        graph = build_graph(agent, audit, search, checkpointer=InMemorySaver())
        config = {'configurable': {'thread_id': 't'}}
        result = await graph.ainvoke({'topic': 'evaluation', 'attempts': 0}, config)
        assert result['__interrupt__'] and 'approved' not in result
        assert result['drafts'][0]['audit']['passed']
        final = await graph.ainvoke(Command(resume=True), config)
        assert final['approved'] is True and calls.count('writer') == 1
    asyncio.run(scenario())


def test_failing_qa_stops_after_configured_revisions():
    for revisions in (0, 2):
        async def scenario():
            calls = []

            async def agent(role, prompt):
                calls.append(role)
                return DRAFT if role == 'writer' else 'Notes [S1]'

            async def audit(_):
                return {'passed': False, 'issues': ['Unsupported comparison.'], 'evidence': []}
            result = await build_graph(agent, audit, search, max_revisions=revisions).ainvoke({'topic': 'x', 'attempts': 0})
            assert calls.count('writer') == revisions + 1
            assert not result['audit']['passed'] and '__interrupt__' not in result
            assert len(result['drafts']) == revisions + 1
        asyncio.run(scenario())


def test_user_instructions_are_appended_not_replacing_rules():
    seen = {}

    async def agent(role, prompt):
        seen[role] = prompt
        return DRAFT if role == 'writer' else 'n [S1]'

    async def audit(_):
        return GOOD
    asyncio.run(build_graph(agent, audit, search, instructions={'writer': 'Use British spelling.'},
                            checkpointer=InMemorySaver()).ainvoke({'topic': 'x', 'attempts': 0}, {'configurable': {'thread_id': 'i'}}))
    assert 'Use British spelling.' in seen['writer'] and 'Do not invent statistics' in seen['writer']
    assert 'British' not in seen['researcher']


def test_audit_fails_closed_on_bad_passages_and_unknown_citations():
    _, passages = passage_context([SOURCE])
    ok = check_audit(PassageAudit.model_validate(GOOD), passages, DRAFT, [SOURCE])
    assert ok['passed'] and ok['evidence'][0]['quote'].startswith('Evaluation requires')
    fake = check_audit(PassageAudit.model_validate({**GOOD, 'evidence': [{'passage_id': 'S1:P9', 'claim': 'x'}]}),
                       passages, DRAFT, [SOURCE])
    assert not fake['passed']
    assert not check_audit(PassageAudit.model_validate(GOOD), passages, DRAFT + ' [S7]', [SOURCE])['passed']
    assert not check_audit(PassageAudit.model_validate({**GOOD, 'evidence': []}), passages, DRAFT, [SOURCE])['passed']
