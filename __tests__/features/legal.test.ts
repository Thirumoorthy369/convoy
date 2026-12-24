import fs from 'node:fs';

import { privacy, terms, LEGAL_VERSION } from '@/features/legal/content';
import { parseMarkdown, splitBold } from '@/features/legal/markdown';
import { pointAt, riderPositions } from '@/features/demo/path';

import { build, TARGET } from '../../scripts/gen-legal.cjs';

describe('bundled legal documents (F-19, PRIV-10)', () => {
  it('match docs/12 and docs/13 (run npm run gen:legal after editing them)', () => {
    expect(fs.readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n')).toBe(build());
  });

  it('carry the version the server seeds in app_config', () => {
    const migration = fs.readFileSync('supabase/migrations/20261023110000_core_tables.sql', 'utf8');
    expect(migration).toContain(`{"privacy": "${LEGAL_VERSION}", "terms": "${LEGAL_VERSION}"}`);
  });

  it('parse into headings, paragraphs, lists and table rows with no leftover markup', () => {
    for (const source of [privacy, terms]) {
      const blocks = parseMarkdown(source);
      expect(blocks[0]).toMatchObject({ type: 'h1' });
      expect(blocks.some((b) => b.type === 'h2')).toBe(true);
      expect(blocks.filter((b) => /^(#|\||> )/.test(b.text))).toEqual([]);
    }
    expect(parseMarkdown(privacy).some((b) => b.type === 'row')).toBe(true);
    expect(parseMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toEqual([
      { type: 'row', text: 'a · b' },
      { type: 'row', text: '1 · 2' },
    ]);
    expect(splitBold('a **b** c')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c', bold: false },
    ]);
  });
});

describe('demo route (S02, local only)', () => {
  it('moves from start to end and wraps around', () => {
    expect(pointAt(0)).toEqual(pointAt(1));
    expect(pointAt(0.25).x).toBeGreaterThan(pointAt(0).x);
    expect(pointAt(-0.75)).toEqual(pointAt(0.25));
  });

  it('keeps four riders spread out along the route', () => {
    const riders = riderPositions(0);
    expect(riders.map((r) => r.initial)).toEqual(['R', 'M', 'S', 'A']);
    expect(new Set(riders.map((r) => `${r.x},${r.y}`)).size).toBe(4);
  });
});
