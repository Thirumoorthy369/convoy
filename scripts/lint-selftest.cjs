// Proves the lint rules we rely on actually fire (and clean code passes). Run: npm run lint:selftest
const { ESLint } = require('eslint');

const cases = [
  {
    name: 'hex color',
    code: "export const c = '#FFFFFF';\n",
    file: 'src/x.ts',
    rule: 'no-restricted-syntax',
  },
  {
    name: 'rgba color',
    code: "export const c = 'rgba(0,0,0,.5)';\n",
    file: 'src/x.ts',
    rule: 'no-restricted-syntax',
  },
  {
    name: 'service_role string',
    code: "export const k = 'service_role';\n",
    file: 'src/x.ts',
    rule: 'no-restricted-syntax',
  },
  {
    name: 'service_role identifier',
    code: 'export const serviceRoleKey = 1;\n',
    file: 'src/x.ts',
    rule: 'no-restricted-syntax',
  },
  { name: 'console', code: "console.log('x');\n", file: 'src/x.ts', rule: 'no-console' },
  {
    name: 'any',
    code: 'export const f = (a: any) => a;\n',
    file: 'src/x.ts',
    rule: '@typescript-eslint/no-explicit-any',
  },
  {
    name: 'eval',
    code: 'export const f = (s: string) => eval(s);\n',
    file: 'src/x.ts',
    rule: 'no-eval',
  },
  {
    name: 'complexity > 10',
    code: `export function f(n: number) {\n${Array.from({ length: 11 }, (_, i) => `  if (n === ${i}) return ${i};`).join('\n')}\n  return -1;\n}\n`,
    file: 'src/x.ts',
    rule: 'complexity',
  },
  {
    name: 'dynamic regexp',
    code: 'export const f = (s: string) => new RegExp(s);\n',
    file: 'src/x.ts',
    rule: 'security/detect-non-literal-regexp',
  },
];

(async () => {
  const eslint = new ESLint({ cwd: process.cwd() });
  let failed = 0;
  for (const c of cases) {
    const [res] = await eslint.lintText(c.code, { filePath: c.file });
    const hit = res.messages.some((m) => m.ruleId === c.rule);
    if (!hit) {
      failed++;
      process.stderr.write(
        `FAIL ${c.name}: expected ${c.rule}, got ${JSON.stringify(res.messages.map((m) => m.ruleId))}\n`,
      );
    }
  }
  const [clean] = await eslint.lintText('export const answer = 42;\n', { filePath: 'src/ok.ts' });
  if (clean.messages.length) {
    failed++;
    process.stderr.write(`FAIL clean code produced ${JSON.stringify(clean.messages)}\n`);
  }
  const [tokens] = await eslint.lintText("export const light = { bg: '#F6F8FB' } as const;\n", {
    filePath: 'src/theme/tokens.ts',
  });
  if (tokens.messages.length) {
    failed++;
    process.stderr.write(
      `FAIL tokens file should allow colors: ${JSON.stringify(tokens.messages)}\n`,
    );
  }
  process.stdout.write(
    failed
      ? `${failed} lint self-test(s) FAILED\n`
      : `lint self-test: ${cases.length + 2} checks OK\n`,
  );
  process.exit(failed ? 1 : 0);
})();
