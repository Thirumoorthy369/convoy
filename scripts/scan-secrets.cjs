// Secret scan (docs/08 §10, docs/07 §2). Uses gitleaks when installed, plus this built-in fallback
// so the gate never silently disappears. Run: npm run scan:secrets
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');

/** [id, regex, description] - matches are reported WITHOUT echoing the secret value. */
const RULES = [
  [
    'service-role',
    /service_?role/i,
    'service_role referenced outside the allowed server-side paths',
  ],
  ['jwt', /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT-looking token'],
  ['supabase-secret-key', /sb_secret_[A-Za-z0-9_-]{16,}/, 'Supabase secret key'],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, 'private key block'],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/, 'AWS access key id'],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  ['sentry-dsn', /https:\/\/[a-f0-9]{32}@[a-z0-9.]*ingest[a-z0-9.]*\/\d+/, 'Sentry DSN'],
  [
    'assigned-secret',
    /(?:password|passwd|secret|api[_-]?key|token|pepper)\s*[:=]\s*['"](?!env\()[^'"\s$]{8,}['"]/i,
    'hardcoded credential assignment',
  ],
];

/** Paths where a rule is legitimately allowed (everything else is scanned). */
const ALLOW = {
  '*': [
    /^docs\//,
    /\.md$/,
    /^package-lock\.json$/,
    /^scripts\/scan-secrets\.cjs$/,
    /^__tests__\/scripts\//,
  ],
  'service-role': [
    /^supabase\/functions\//,
    /^supabase\/\.env\.example$/,
    /^supabase\/(?:config\.toml|migrations\/|tests\/)/,
    /^eslint\.config\.js$/,
    /^__tests__\//,
    /^scripts\//,
  ],
};

const SKIP_BINARY = /\.(png|jpg|jpeg|gif|webp|ico|ttf|otf|woff2?|keystore|jks)$/i;

function isAllowed(rule, path) {
  return [...ALLOW['*'], ...(ALLOW[rule] ?? [])].some((re) => re.test(path));
}

/** @returns {{rule: string, path: string, line: number, description: string}[]} */
function scanText(path, text) {
  const findings = [];
  const lines = text.split(/\r?\n/);
  for (const [rule, re, description] of RULES) {
    if (isAllowed(rule, path)) continue;
    lines.forEach((line, i) => {
      if (re.test(line)) findings.push({ rule, path, line: i + 1, description });
    });
  }
  return findings;
}

function listFiles() {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split('\n').filter(Boolean);
}

function scanRepo() {
  const findings = [];
  for (const path of listFiles()) {
    if (SKIP_BINARY.test(path) || !fs.existsSync(path)) continue;
    findings.push(...scanText(path, fs.readFileSync(path, 'utf8')));
  }
  return findings;
}

function gitleaksAvailable() {
  const r = spawnSync('gitleaks', ['version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
}

function main() {
  let failed = false;
  if (gitleaksAvailable()) {
    const r = spawnSync('gitleaks', ['detect', '--no-banner', '--redact'], { stdio: 'inherit' });
    if (r.status !== 0) failed = true;
  } else {
    process.stdout.write('gitleaks not installed (task P0-12): using built-in pattern scan only\n');
  }
  const findings = scanRepo();
  for (const f of findings)
    process.stderr.write(`${f.path}:${f.line} [${f.rule}] ${f.description}\n`);
  if (findings.length) failed = true;
  process.stdout.write(failed ? 'secret scan FAILED\n' : 'secret scan: clean\n');
  process.exit(failed ? 1 : 0);
}

module.exports = { scanText, scanRepo, RULES };
if (require.main === module) main();
