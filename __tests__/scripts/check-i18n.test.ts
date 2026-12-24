import { checkTree, findMissingKeys, usedKeys } from '../../scripts/check-i18n.cjs';

describe('i18n key check', () => {
  it('extracts literal t() keys from source text', () => {
    const src = "t('a.b') + t(\"c.d\", { n: 1 }) + format('x.y') + other.t('e.f')";
    expect(usedKeys(src).sort()).toEqual(['a.b', 'c.d']);
  });

  it('reports keys that are not defined', () => {
    expect(findMissingKeys(['a.b', 'z.z'], { 'a.b': 'x' })).toEqual(['z.z']);
  });

  it('passes for the real source tree', () => {
    const { missing } = checkTree();
    expect(missing).toEqual([]);
  });
});
