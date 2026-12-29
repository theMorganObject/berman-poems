/** Split source without trimming indentation, trailing spaces, or blank lines. */
export function verseLines(source: string): string[] {
  return source.split(/\r\n|\n|\r/);
}

export function verseLine(line: string, markdown: boolean, hasBreak = true) {
  if (!markdown) return { indent: '', text: line };
  const escapes = /\\+$/.exec(line)?.[0].length ?? 0;
  const source = hasBreak && escapes % 2 === 1 ? line.slice(0, -1) : line;
  const indent = /^[ \t]*/.exec(source)?.[0] ?? '';
  const text = source.slice(indent.length);
  return {
    indent,
    text: text.replace(/&(nbsp|ensp|emsp);/g, (_, name: string) =>
      name === 'emsp' ? '\u2003' : name === 'ensp' ? '\u2002' : '\u00a0'),
  };
}
