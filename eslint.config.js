const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const security = require('eslint-plugin-security');
const prettier = require('eslint-config-prettier/flat');

const HEX_COLOR = '^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$';
const FN_COLOR = '^(rgb|rgba|hsl|hsla)[(]';

module.exports = defineConfig([
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      'dist/**',
      'coverage/**',
      'supabase/functions/**',
      'android/**',
      'ios/**',
    ],
  },
  expoConfig,
  security.configs.recommended,
  {
    rules: {
      complexity: ['error', 10],
      'no-console': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      // Design tokens only (docs/04 §3): no hardcoded colors outside the token file.
      'no-restricted-syntax': [
        'error',
        {
          selector: `Literal[value=/${HEX_COLOR}/]`,
          message: 'Hardcoded color. Use theme tokens (src/theme/tokens.ts).',
        },
        {
          selector: `Literal[value=/${FN_COLOR}/]`,
          message: 'Hardcoded color. Use theme tokens (src/theme/tokens.ts).',
        },
        // Docs/08 §10: the service-role key must never be referenced by the app.
        {
          selector: 'Literal[value=/service_role/i]',
          message: 'service_role must never appear in app code.',
        },
        {
          selector: 'Identifier[name=/service_?role/i]',
          message: 'service_role must never appear in app code.',
        },
      ],
    },
  },
  { files: ['**/*.{ts,tsx}'], rules: { '@typescript-eslint/no-explicit-any': 'error' } },
  {
    // False positives in app code (D-029): lookups use typed keys, and the only "timing" comparisons are
    // a user matching their own two password fields on their own device.
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    rules: {
      'security/detect-object-injection': 'off',
      'security/detect-possible-timing-attacks': 'off',
    },
  },
  {
    // Token definitions and tests may contain raw colors / the forbidden strings they assert on.
    files: [
      'src/theme/tokens.ts',
      '**/*.test.ts',
      '**/*.test.tsx',
      'scripts/**',
      '*.config.js',
      'app.config.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
      'no-console': 'off',
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
    },
  },
  {
    files: ['scripts/**/*.cjs', '*.config.js', 'jest.setup.ts'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        process: 'readonly',
        require: 'readonly',
        module: 'writable',
        __dirname: 'readonly',
      },
    },
  },
  prettier,
]);
