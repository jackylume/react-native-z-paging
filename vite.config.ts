import { defineConfig } from 'vite-plus';
import { reactNative } from 'vitest-native';

const merged = process.env.MERGE_COVERAGE === '1';
const platform = process.env.TEST_PLATFORM === 'android' ? 'android' : 'ios';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text', 'json-summary', 'json', 'html', 'lcov'],
      reportsDirectory: 'coverage/' + (merged ? 'combined' : platform),
      thresholds: merged
        ? { lines: 100, functions: 100, statements: 99, branches: 99 }
        : { lines: 97, functions: 97, statements: 96, branches: 94 },
    },
  },
  plugins: [reactNative({ platform })],
  fmt: {
    singleQuote: true,
    ignorePatterns: [
      '**/pnpm-lock.yaml',
      '**/dist',
      'coverage',
      'example/.expo',
      'example/android',
      'example/ios',
      'example/build',
    ],
  },
  lint: {
    ignorePatterns: ['example/**', 'coverage/**'],
    plugins: ['typescript', 'react'],
    categories: { correctness: 'error' },
    options: { typeAware: true, typeCheck: true },
  },
});
