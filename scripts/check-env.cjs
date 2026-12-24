// Validates the *names* (and safety) of environment variables WITHOUT printing values.
// Usage: npm run check:env [-- --file .env] [-- --require EXPO_PUBLIC_SUPABASE_URL,EXPO_PUBLIC_SUPABASE_ANON_KEY]
const fs = require('node:fs');

const DEFAULT_REQUIRED = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];
const FORBIDDEN_PUBLIC_NAME = /secret|service|pepper|pass|private|token(?!izer)/i;

function parseEnv(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    env[line.slice(0, eq).trim()] = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
  }
  return env;
}

function jwtRole(value) {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

const LOCAL_HOST = /^(localhost|127.0.0.1|10.0.2.2|192.168.[0-9.]+|10.[0-9.]+)$/;

function publicVarProblems(env) {
  const problems = [];
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('EXPO_PUBLIC_')) continue;
    if (FORBIDDEN_PUBLIC_NAME.test(name.slice('EXPO_PUBLIC_'.length))) {
      problems.push(
        `${name}: EXPO_PUBLIC_* values are shipped in the app bundle; secret-like names are not allowed`,
      );
    }
    if (value.startsWith('sb_secret_') || jwtRole(value) === 'service_role') {
      problems.push(
        `${name} holds a service-role/secret key. Use the public (anon/publishable) key only`,
      );
    }
  }
  return problems;
}

function urlProblems(url) {
  if (!url || url.startsWith('https://')) return [];
  let host = '';
  try {
    const u = new URL(url);
    host = u.protocol === 'http:' ? u.hostname : '';
  } catch {
    host = '';
  }
  return LOCAL_HOST.test(host)
    ? []
    : ['EXPO_PUBLIC_SUPABASE_URL must be https:// (http only for local development hosts)'];
}

/** @returns {string[]} problems (names only, never values) */
function checkEnv(env, required = DEFAULT_REQUIRED) {
  const missing = required
    .filter((name) => !env[name])
    .map((name) => `${name} is missing or empty`);
  return [...missing, ...publicVarProblems(env), ...urlProblems(env.EXPO_PUBLIC_SUPABASE_URL)];
}

function main() {
  const args = process.argv.slice(2);
  const arg = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const file = arg('--file') ?? '.env';
  const required = arg('--require')?.split(',') ?? DEFAULT_REQUIRED;
  const fromFile = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
  const problems = checkEnv({ ...process.env, ...fromFile }, required);
  for (const p of problems) process.stderr.write(`${p}\n`);
  process.stdout.write(
    problems.length
      ? 'env check FAILED\n'
      : `env check OK (${required.length} required names present)\n`,
  );
  process.exit(problems.length ? 1 : 0);
}

module.exports = { parseEnv, checkEnv, jwtRole };
if (require.main === module) main();
