// Just enough Markdown for the legal documents, rendered natively (no WebView, M-14).
export type Block = { type: 'h1' | 'h2' | 'p' | 'li' | 'quote' | 'row'; text: string };

const PREFIXES: [string, Block['type']][] = [
  ['## ', 'h2'],
  ['# ', 'h1'],
  ['- ', 'li'],
  ['> ', 'quote'],
];

function parseLine(line: string): Block | null {
  if (!line) return null;
  if (line.startsWith('|')) {
    if (/^[|\s:-]+$/.test(line)) return null;
    const cells = line
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
    return { type: 'row', text: cells.join(' · ') };
  }
  const match = PREFIXES.find(([prefix]) => line.startsWith(prefix));
  return match ? { type: match[1], text: line.slice(match[0].length) } : { type: 'p', text: line };
}

export const parseMarkdown = (source: string): Block[] =>
  source
    .split('\n')
    .map((line) => parseLine(line.trim()))
    .filter((block): block is Block => block !== null);

export const splitBold = (text: string): { text: string; bold: boolean }[] =>
  text
    .split('**')
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((part) => part.text);
