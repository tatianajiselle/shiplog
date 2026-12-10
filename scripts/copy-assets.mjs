import { cp, chmod } from 'node:fs/promises';

await cp('src/render/style.css', 'dist/render/style.css');
await cp('src/render/fonts', 'dist/render/fonts', { recursive: true });
await chmod('dist/cli.js', 0o755);
