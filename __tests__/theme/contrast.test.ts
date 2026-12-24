import { contrastRatio, findContrastFailures, luminance } from '@/theme/contrast';
import { dark, light } from '@/theme/tokens';

describe('contrast math (WCAG 2.x)', () => {
  it('black on white is 21:1 and identical colors are 1:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
  });

  it('is symmetric and rejects non-hex input', () => {
    expect(contrastRatio('#0A7C66', '#FFFFFF')).toBeCloseTo(contrastRatio('#FFFFFF', '#0A7C66'), 8);
    expect(() => luminance('rgba(0,0,0,.5)')).toThrow(/#RRGGBB/);
  });
});

describe('theme palette contrast gate (docs/04 §2.1, both themes)', () => {
  it('passes for the shipped light and dark tokens', () => {
    const failures = findContrastFailures();
    expect(
      failures.map(
        (f) => `${f.theme}: ${f.req.fg} on ${f.req.bg} = ${f.ratio.toFixed(2)} < ${f.req.min}`,
      ),
    ).toEqual([]);
  });

  it('fails when a text color is made too faint (negative control)', () => {
    const faint = { ...light, textMuted: '#B8C2CE' };
    const failures = findContrastFailures({ light: faint, dark });
    expect(failures.some((f) => f.theme === 'light' && f.req.fg === 'textMuted')).toBe(true);
  });

  it('fails when a UI color drops below 3:1 (negative control)', () => {
    const pale = { ...dark, danger: '#2A3644' };
    const failures = findContrastFailures({ light, dark: pale });
    expect(failures.some((f) => f.theme === 'dark' && f.req.fg === 'danger')).toBe(true);
  });
});
