// Runs __tests__/integration against the LOCAL Supabase stack. Keys are read from `supabase status`
// at run time and handed to Jest through the environment; they are never printed or written to disk.
// Needs: npx supabase start. Run: npm run test:integration
const { spawnSync } = require('node:child_process');

function localStatus() {
  const r = spawnSync('npx supabase status -o env', { shell: true, encoding: 'utf8' });
  const env = {};
  for (const line of (r.stdout ?? '').split('\n')) {
    const m = /^([A-Z0-9_]+)="?([^"\r]*)"?/.exec(line);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const status = localStatus();
if (!status.API_URL || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
  process.stderr.write('Local Supabase is not running. Start it with: npx supabase start\n');
  process.exit(1);
}
// Refuse to run against anything that is not this machine: these tests create and modify users.
if (!['127.0.0.1', 'localhost'].includes(new URL(status.API_URL).hostname)) {
  process.stderr.write('Integration tests only run against a local stack.\n');
  process.exit(1);
}

const run = spawnSync('npx jest -c jest.integration.config.js --runInBand', {
  shell: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    IT_API_URL: status.API_URL,
    IT_ANON_KEY: status.ANON_KEY,
    IT_SERVICE_KEY: status.SERVICE_ROLE_KEY,
    IT_MAIL_URL: status.MAILPIT_URL ?? status.INBUCKET_URL,
  },
});
process.exit(run.status ?? 1);
