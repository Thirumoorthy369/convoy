// Fails when source code calls t('some.key') with a key missing from src/i18n/en.ts (docs/07 §2 item 7).
// Run: npm run check:i18n
const fs = require('node:fs');
const path = require('node:path');

const T_CALL = /(?<![\w.$])t\(\s*(['"])([A-Za-z0-9_.]+)\1/g;
const SOURCE_DIRS = ['app', 'src'];
const SOURCE_EXT = /\.(ts|tsx)$/;

function usedKeys(text) {
  return [...text.matchAll(T_CALL)].map((m) => m[2]);
}

function findMissingKeys(keys, dictionary) {
  return [...new Set(keys)].filter((k) => !Object.prototype.hasOwnProperty.call(dictionary, k));
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : SOURCE_EXT.test(e.name) ? [p] : [];
  });
}

/** Loads the dictionary keys from en.ts without a TS runtime: parses `'key': '...'` entries. */
function dictionaryKeys() {
  const text = fs.readFileSync('src/i18n/en.ts', 'utf8');
  const keys = {};
  for (const m of text.matchAll(/^\s*'([A-Za-z0-9_.]+)':/gm)) keys[m[1]] = true;
  return keys;
}

function checkTree() {
  const dictionary = dictionaryKeys();
  const used = SOURCE_DIRS.flatMap(walk)
    .filter((f) => !f.includes('i18n'))
    .flatMap((f) => usedKeys(fs.readFileSync(f, 'utf8')));
  return { missing: findMissingKeys(used, dictionary), used: new Set(used).size };
}

function main() {
  const { missing, used } = checkTree();
  for (const k of missing) process.stderr.write(`missing i18n key: ${k}\n`);
  process.stdout.write(
    missing.length ? 'i18n check FAILED\n' : `i18n check OK (${used} keys used)\n`,
  );
  process.exit(missing.length ? 1 : 0);
}

module.exports = { usedKeys, findMissingKeys, checkTree };
if (require.main === module) main();
