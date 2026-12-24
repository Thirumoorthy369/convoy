// Writes the git-ignored .env for running the app against the LOCAL Supabase stack. Only the public
// key is used. Run: npm run setup:app-env            (web or emulator on this PC)
//                   npm run setup:app-env -- --lan   (a phone on the same Wi-Fi)
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const lanAddress = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal && /^(192\.168|10)\./.test(i.address))
    ?.address;

const output =
  spawnSync('npx supabase status -o env', { shell: true, encoding: 'utf8' }).stdout ?? '';
const anonKey = /^ANON_KEY="?([^"\r\n]+)"?/m.exec(output)?.[1];
if (!anonKey) {
  process.stderr.write('Local Supabase is not running. Start it with: npx supabase start\n');
  process.exit(1);
}
const lan = process.argv.includes('--lan');
const host = lan ? lanAddress() : '127.0.0.1';
if (!host) {
  process.stderr.write('No local network address found.\n');
  process.exit(1);
}
if (fs.existsSync('.env') && !/^# local stack/.test(fs.readFileSync('.env', 'utf8'))) {
  process.stderr.write('.env exists and was not created by this script; leaving it alone.\n');
  process.exit(1);
}
fs.writeFileSync(
  '.env',
  `# local stack (generated; public values only)\nEXPO_PUBLIC_SUPABASE_URL=http://${host}:54321\nEXPO_PUBLIC_SUPABASE_ANON_KEY=${anonKey}\n`,
);
process.stdout.write(`.env written for http://${host}:54321 (key not shown)\n`);
