import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [
    ...cloudflare.ignorePatterns,
    'dist/**',
    'dist-action/**',
    'site/**',
    'coverage/**',
  ],
  overrides: [
    {
      files: ['test/**'],
      rules: {
        'typescript/no-unsafe-type-assertion': 'off',
        'unicorn/consistent-function-scoping': 'off',
      },
    },
  ],
  rules: {
    'typescript/restrict-template-expressions': ['error', { allowNumber: true }],
    'quality/no-array-filter-map': 'off',
    'unicorn/prefer-number-properties': 'off',
    'unicorn/prefer-top-level-await': 'off',
    'unicorn/prefer-string-raw': 'off',
    'unicorn/prefer-set-has': 'off',
    'unicorn/no-typeof-undefined': 'off',
    'unicorn/catch-error-name': 'off',
    'quality/no-unknown-returns': 'off',
    'no-promise-executor-return': 'off',
    '@nkzw/no-instanceof': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'quality/no-known-value-widening': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
  },
});
