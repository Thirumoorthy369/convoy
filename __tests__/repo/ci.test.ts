import fs from 'node:fs';

import { parse } from 'yaml';

// docs/11 §5 (CI pipeline), §4 (PR checklist), docs/08 §7 item 11 (GitHub hygiene), docs/07 §2 (gates).
type Job = { name?: string; needs?: string | string[]; steps?: { uses?: string; run?: string }[] };
type Workflow = {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
};

const load = (path: string) => parse(fs.readFileSync(path, 'utf8')) as Workflow;
const ci = load('.github/workflows/ci.yml');
const allRuns = () =>
  Object.values(ci.jobs)
    .flatMap((j) => j.steps ?? [])
    .map((s) => s.run ?? '')
    .join('\n');

describe('CI workflow', () => {
  it('runs on pull requests and pushes to main, never pull_request_target', () => {
    expect(Object.keys(ci.on)).toEqual(expect.arrayContaining(['pull_request', 'push']));
    expect(Object.keys(ci.on)).not.toContain('pull_request_target');
  });

  it('defaults to read-only token permissions', () => {
    expect(ci.permissions).toEqual({ contents: 'read' });
  });

  it('defines the required merge jobs: verify, security, db, functions', () => {
    expect(Object.keys(ci.jobs)).toEqual(
      expect.arrayContaining(['verify', 'security', 'db', 'functions']),
    );
  });

  it('pins every third-party action to a full commit SHA (supply chain, M2)', () => {
    const uses = Object.values(ci.jobs)
      .flatMap((j) => j.steps ?? [])
      .map((s) => s.uses)
      .filter((u): u is string => Boolean(u));
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u.split(' ')[0]).toMatch(/@[0-9a-f]{40}$/);
  });

  it('runs the documented gates', () => {
    const runs = allRuns();
    for (const cmd of [
      'npm ci',
      'npm run verify',
      'npm run audit:gate',
      'gitleaks',
      'semgrep',
      'supabase db reset',
      'supabase test db',
      'deno test',
      'deno lint',
    ]) {
      expect(runs).toContain(cmd);
    }
  });

  it('never echoes secrets or uses service_role', () => {
    const text = fs.readFileSync('.github/workflows/ci.yml', 'utf8').toLowerCase();
    expect(text).not.toContain('service_role');
    expect(text).not.toMatch(/echo .*secrets\./);
  });
});

describe('repository hygiene files', () => {
  it('PR template carries the doc 11 §4 checklist', () => {
    const t = fs.readFileSync('.github/pull_request_template.md', 'utf8');
    for (const item of [
      'RLS policy + pgTAP',
      'Security impact',
      'Both themes',
      'No secrets',
      'forward-only',
    ]) {
      expect(t).toContain(item);
    }
  });

  it('CODEOWNERS covers supabase, auth and CI', () => {
    const t = fs.readFileSync('.github/CODEOWNERS', 'utf8');
    for (const p of ['/supabase/', '/src/features/auth/', '/.github/']) expect(t).toContain(p);
  });

  it('dependabot updates npm and github-actions weekly', () => {
    const d = parse(fs.readFileSync('.github/dependabot.yml', 'utf8')) as {
      updates: { 'package-ecosystem': string; schedule: { interval: string } }[];
    };
    const eco = Object.fromEntries(
      d.updates.map((u) => [u['package-ecosystem'], u.schedule.interval]),
    );
    expect(eco).toMatchObject({ npm: 'weekly', 'github-actions': 'weekly' });
  });

  it('has a security policy and a security.txt template', () => {
    expect(fs.readFileSync('SECURITY.md', 'utf8')).toMatch(/90 days/);
    expect(fs.readFileSync('docs/security.txt.template', 'utf8')).toContain('Contact: mailto:');
  });
});
