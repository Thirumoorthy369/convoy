// Dependency audit gate (docs/07 §2 item 4, DECISIONS D-013): fail on High/Critical advisories in
// production dependencies, except reviewed advisories with an expiry date. Run: npm run audit:gate
const { spawnSync } = require('node:child_process');

/**
 * Reviewed exceptions, each `{ id, expires, reason }`. Every entry has an expiry date. Add an entry only when no patched release exists, and record it in DECISIONS.md.
 */
/** @type {{ id: string, expires: string, reason: string }[]} */
const ALLOWLIST = [
  {
    id: 'GHSA-42h4-gpjh-8xhf',
    expires: '2027-01-24',
    reason:
      'domutils 3 via react-native-svg -> css-select 5; no compatible patch; not in the app bundle (D-030)',
  },
  {
    id: 'GHSA-67qx-9g9r-35qr',
    expires: '2027-01-24',
    reason:
      'domutils 3 via react-native-svg -> css-select 5; no compatible patch; not in the app bundle (D-030)',
  },
];

const BLOCKING = new Set(['high', 'critical']);

/** @returns {{id: string, severity: string, name: string, title: string}[]} advisories found in an `npm audit --json` report */
function advisories(report) {
  const seen = new Map();
  for (const vuln of Object.values(report.vulnerabilities ?? {})) {
    for (const via of vuln.via ?? []) {
      if (typeof via !== 'object' || !via.url) continue;
      const id = via.url.split('/').pop();
      seen.set(id, { id, severity: via.severity, name: via.name, title: via.title });
    }
  }
  return [...seen.values()];
}

/** @returns {string[]} problems; empty = gate passes. `today` is an ISO date string. */
function evaluateAudit(
  report,
  allowlist = ALLOWLIST,
  today = new Date().toISOString().slice(0, 10),
) {
  const problems = [];
  for (const adv of advisories(report)) {
    if (!BLOCKING.has(adv.severity)) continue;
    const allowed = allowlist.find((a) => a.id === adv.id);
    if (!allowed) {
      problems.push(`${adv.id} (${adv.severity}) ${adv.name}: ${adv.title}`);
    } else if (today > allowed.expires) {
      problems.push(
        `${adv.id} allowlist entry expired on ${allowed.expires}: re-review it (${adv.name})`,
      );
    }
  }
  return problems;
}

function main() {
  const r = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
    encoding: 'utf8',
    shell: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  let report;
  try {
    report = JSON.parse(r.stdout);
  } catch {
    process.stderr.write('could not parse `npm audit` output (registry unreachable?)\n');
    process.exit(2);
  }
  if (report.error) {
    process.stderr.write(`npm audit error: ${report.error.summary ?? report.error.code}\n`);
    process.exit(2);
  }
  const problems = evaluateAudit(report);
  for (const p of problems) process.stderr.write(`${p}\n`);
  const allowed = advisories(report).filter(
    (a) => BLOCKING.has(a.severity) && ALLOWLIST.some((x) => x.id === a.id),
  );
  process.stdout.write(
    problems.length
      ? 'audit gate FAILED\n'
      : `audit gate OK (${allowed.length} reviewed High advisories allowlisted, see DECISIONS D-013)\n`,
  );
  process.exit(problems.length ? 1 : 0);
}

module.exports = { evaluateAudit, advisories, ALLOWLIST };
if (require.main === module) main();
