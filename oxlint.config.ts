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
  rules: {
    'typescript/restrict-template-expressions': ['error', { allowNumber: true }],
    curly: 'off',
    'typescript/array-type': 'off',
    'import/consistent-type-specifier-style': 'off',
    'unicorn/prefer-string-replace-all': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
    'quality/no-known-value-widening': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'unicorn/consistent-function-scoping': 'off',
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
  },
});
