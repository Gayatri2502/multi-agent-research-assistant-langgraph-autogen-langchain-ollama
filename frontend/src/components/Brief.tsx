import Markdown from 'react-markdown';
import type { Source } from '../lib/api';

/** Turns [S1] and [S1, S3] into links that the renderer shows as citation chips. */
export function linkCitations(markdown: string): string {
  return markdown.replace(/\[((?:S\d+\s*[,;]?\s*)+)\](?!\()/g, (_, group: string) =>
    group.match(/S\d+/g)!.map(id => `[${id}](#source-${id})`).join(''));
}

export function Brief({ markdown, sources, active, onCite }: { markdown: string; sources: Source[]; active?: string | null; onCite?: (id: string) => void }) {
  const known = new Set(sources.map(s => s.id));
  const body = markdown.split(/\n## Sources\n/)[0];
  return (
    <div className="brief">
      <Markdown
        skipHtml
        components={{
          a({ href, children }) {
            const id = href?.startsWith('#source-') ? href.slice(8) : null;
            if (id) {
              return known.has(id)
                ? <a href={href} className="cite" aria-current={active === id} title={sources.find(s => s.id === id)?.title}
                    onClick={e => { e.preventDefault(); onCite?.(id); document.getElementById(`source-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>{id}</a>
                : <span className="cite !bg-bad/15 !text-bad !border-bad/30" title="Not a retrieved source">{id}?</span>;
            }
            return <a href={href} target="_blank" rel="noreferrer" className="underline">{children}</a>;
          },
        }}
      >{linkCitations(body)}</Markdown>
    </div>
  );
}
