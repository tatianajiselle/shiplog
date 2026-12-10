import { cp, chmod } from 'node:fs/promises';

await cp('src/render/style.css', 'dist/render/style.css');
await chmod('dist/cli.js', 0o755);
