// Rewrites "~x.y.z" / "^x.y.z" ranges in package.json to exact versions (docs/02 §8: pin exact).
// `npx expo install` writes "~" ranges; run `npm run pin` afterwards. `npm run pin -- --check` only verifies.
const fs = require('fs');

const check = process.argv.includes('--check');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const loose = [];
for (const section of ['dependencies', 'devDependencies']) {
  for (const [name, range] of Object.entries(pkg[section] ?? {})) {
    if (/^[~^]/.test(range)) {
      loose.push(`${name}@${range}`);
      pkg[section][name] = range.slice(1);
    }
  }
}
if (check) {
  if (loose.length) {
    process.stderr.write(`Unpinned dependencies:\n  ${loose.join('\n  ')}\n`);
    process.exit(1);
  }
  process.stdout.write('all dependencies pinned\n');
} else if (loose.length) {
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  process.stdout.write(`pinned ${loose.length} dependencies\n`);
}
