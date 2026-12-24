const preset = require('jest-expo/jest-preset');

const babelTransform = preset.transform['\\.[jt]sx?$'];

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['<rootDir>/__tests__/**/*.test.{ts,tsx}', '<rootDir>/src/**/*.test.{ts,tsx}'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // MSW pulls in ESM-only helpers (rettime, until-async, ...): compile .mjs and let them through.
  transform: { ...preset.transform, '\\.mjs$': babelTransform },
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|msw|@mswjs|rettime|until-async|outvariant|strict-event-emitter|headers-polyfill|is-node-process|@open-draft|@noble|@expo-google-fonts))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  collectCoverageFrom: [
    'app/**/*.{ts,tsx}',
    'src/**/*.{ts,tsx}',
    '!src/test/**',
    '!**/*.d.ts',
    '!**/*.test.{ts,tsx}',
  ],
  coverageReporters: ['text-summary', 'lcov'],
  // docs/07 §1: >= 85% lines overall. Per-path 90% thresholds for auth / queue / validators are
  // added in the tasks that create those modules (P1-16, P1-20, P4-01); Jest errors on globs that match nothing.
  coverageThreshold: {
    global: { lines: 85, statements: 85, functions: 85, branches: 80 },
    './src/lib/validators.ts': { lines: 90, functions: 90, branches: 90 },
    './src/features/auth/': { lines: 90, functions: 85, branches: 80 },
  },
};
