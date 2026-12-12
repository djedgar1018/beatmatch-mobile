const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ndash: '-', mdash: '-',
  rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', copy: '(c)',
};

/** Turns server text that may carry HTML tags or entities (&amp;, <b>) into plain display text. */
export function plainText(input: unknown): string {
  if (input === null || input === undefined) return '';
  let s = String(input);
  for (let i = 0; i < 2; i++) { // twice: handles double-encoded "&amp;amp;"
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
  }
  return s.trim();
}
