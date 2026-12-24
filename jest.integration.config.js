// Real HTTP against the local Supabase stack (npm run test:integration). Not part of `npm run verify`.
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['<rootDir>/__tests__/integration/**/*.itest.ts'],
  testTimeout: 60000,
};
