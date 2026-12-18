import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveRequest, serve } from '../src/serve.js';
import { tempDir } from './helpers.js';

async function site() {
  const dir = await tempDir();
  await mkdir(path.join(dir, 'entries', 'a'), { recursive: true });
  await writeFile(path.join(dir, 'index.html'), 'home');
  await writeFile(path.join(dir, '404.html'), 'missing');
  await writeFile(path.join(dir, 'entries', 'a', 'index.html'), 'entry');
  await writeFile(path.join(dir, 'entries', 'a.md'), '# entry');
  await writeFile(path.join(dir, 'llms.txt'), '# log');
  return dir;
}

describe('resolveRequest', () => {
  it('maps directories to index.html and respects the base path', async () => {
    const dir = await site();
    expect(await resolveRequest(dir, '/', '/')).toBe(path.join(dir, 'index.html'));
    expect(await resolveRequest(dir, '/', '/entries/a/?x=1')).toBe(
      path.join(dir, 'entries', 'a', 'index.html'),
    );
    expect(await resolveRequest(dir, '/repo/', '/repo/entries/a/')).toBe(
      path.join(dir, 'entries', 'a', 'index.html'),
    );
    expect(await resolveRequest(dir, '/repo/', '/entries/a/')).toBeUndefined();
  });

  it('blocks traversal and malformed urls', async () => {
    const dir = await site();
    expect(await resolveRequest(dir, '/', '/../../etc/passwd')).toBeUndefined();
    expect(await resolveRequest(dir, '/', '/%2e%2e/%2e%2e/etc/passwd')).toBeUndefined();
    expect(await resolveRequest(dir, '/', '/%E0%A4%A')).toBeUndefined();
    expect(await resolveRequest(dir, '/', '/a%00b')).toBeUndefined();
  });
});

describe('serve', () => {
  it('serves files with content types and a 404 page', async () => {
    const dir = await site();
    const server = await serve({ dir, port: 0 });
    try {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('no address');
      }
      const base = `http://127.0.0.1:${address.port}`;
      const home = await fetch(`${base}/`);
      expect(home.status).toBe(200);
      expect(home.headers.get('content-type')).toContain('text/html');
      expect(await home.text()).toBe('home');
      const markdown = await fetch(`${base}/entries/a.md`);
      expect(markdown.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
      expect((await fetch(`${base}/llms.txt`)).headers.get('content-type')).toContain('text/plain');
      const missing = await fetch(`${base}/nope`);
      expect(missing.status).toBe(404);
      expect(await missing.text()).toBe('missing');
      expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
    } finally {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
  });
});
