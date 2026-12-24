import { ALLOWLIST, advisories, evaluateAudit } from '../../scripts/audit-gate.cjs';

const report = (...vias: unknown[]) => ({ vulnerabilities: { pkg: { via: vias } } });
const adv = (id: string, severity: string) => ({
  name: 'pkg',
  title: 'bad thing',
  severity,
  url: `https://github.com/advisories/${id}`,
});

describe('audit gate', () => {
  it('extracts advisories and ignores transitive string references', () => {
    const found = advisories(report(adv('GHSA-aaaa-bbbb-cccc', 'high'), 'other-package'));
    expect(found).toEqual([
      { id: 'GHSA-aaaa-bbbb-cccc', severity: 'high', name: 'pkg', title: 'bad thing' },
    ]);
  });

  it('fails on an unreviewed High or Critical advisory', () => {
    for (const sev of ['high', 'critical']) {
      expect(
        evaluateAudit(report(adv('GHSA-new1-new2-new3', sev)), ALLOWLIST, '2026-10-23'),
      ).toHaveLength(1);
    }
  });

  it('passes Moderate/Low and an empty report', () => {
    expect(
      evaluateAudit(report(adv('GHSA-mod1-mod2-mod3', 'moderate')), ALLOWLIST, '2026-10-23'),
    ).toEqual([]);
    expect(evaluateAudit({}, ALLOWLIST, '2026-10-23')).toEqual([]);
  });

  it('passes a reviewed advisory until its expiry date and fails after it', () => {
    const allow = [{ id: 'GHSA-rev1-rev2-rev3', expires: '2026-11-23', reason: 'test fixture' }];
    const r = report(adv('GHSA-rev1-rev2-rev3', 'high'));
    expect(evaluateAudit(r, allow, '2026-11-23')).toEqual([]);
    expect(evaluateAudit(r, allow, '2026-11-24')[0]).toMatch(/expired/);
  });

  it('keeps every allowlist entry dated and justified', () => {
    for (const a of ALLOWLIST) {
      expect(a.id).toMatch(/^GHSA-/);
      expect(a.expires).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(a.reason.length).toBeGreaterThan(10);
    }
  });
});
