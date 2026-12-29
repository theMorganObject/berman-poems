import Markdown from 'react-markdown';
import { verseLine, verseLines } from '@/lib/verse';

export function Verse({ body, format }: { body: string; format: 'markdown' | 'plain' }) {
  const lines = verseLines(body);
  return <div className="verse">
    {lines.map((line, index) => {
      const hasBreak = index < lines.length - 1;
      if (!line && !hasBreak) return null;
      const { indent, text } = verseLine(line, format === 'markdown', hasBreak);
      const inlineMarkup = format === 'markdown' && /[*_`[\\&]/.test(text);
      const trailing = inlineMarkup ? /[ \t]+$/.exec(text)?.[0] ?? '' : '';
      return <div className="verse-line" key={index}>
        {indent}{inlineMarkup
          ? <><Markdown allowedElements={['p', 'em', 'strong', 'code', 'a']} unwrapDisallowed
              components={{ p: ({ children }) => <>{children}</> }}>{trailing ? text.slice(0, -trailing.length) : text}</Markdown>{trailing}</>
          : text}
      </div>;
    })}
  </div>;
}
