import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { chmod, cp, mkdir, rm } from 'node:fs/promises';

const out = 'dist-action';

await rm(out, { recursive: true, force: true });
await mkdir(`${out}/render`, { recursive: true });

await build({
  entryPoints: ['src/cli.ts'],
  outfile: `${out}/cli.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  minify: true,
  legalComments: 'none',
  banner: {
    js: "import { createRequire as __shiplogRequire } from 'node:module'; const require = __shiplogRequire(import.meta.url);",
  },
  logLevel: 'warning',
});

execFileSync(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '-p',
    'src/client/tsconfig.json',
    '--outDir',
    `${out}/client`,
  ],
  { stdio: 'inherit' },
);

await cp('src/render/style.css', `${out}/render/style.css`);
await cp('src/render/fonts', `${out}/render/fonts`, { recursive: true });
await chmod(`${out}/cli.mjs`, 0o755);
