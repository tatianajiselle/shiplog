import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import path from 'node:path';
import { normalizeBase } from './build.js';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
};

export interface ServeOptions {
  readonly dir: string;
  readonly port: number;
  readonly host?: string;
  readonly base?: string;
}

export async function resolveRequest(
  dir: string,
  base: string,
  rawUrl: string,
): Promise<string | undefined> {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(rawUrl, 'http://localhost').pathname);
  } catch {
    return undefined;
  }
  if (pathname.includes('\0')) {
    return undefined;
  }
  const prefix = base === '/' ? '/' : base;
  if (!(pathname === prefix.slice(0, -1) || pathname.startsWith(prefix))) {
    return undefined;
  }
  const relative = pathname.slice(prefix.length);
  const target = path.resolve(dir, relative);
  if (target !== dir && !target.startsWith(dir + path.sep)) {
    return undefined;
  }

  for (const candidate of [target, path.join(target, 'index.html')]) {
    try {
      if ((await stat(candidate)).isFile()) {
        return candidate;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

export function serve(options: ServeOptions): Promise<Server> {
  const dir = path.resolve(options.dir);
  const base = normalizeBase(options.base ?? '/');
  const host = options.host ?? '127.0.0.1';

  const server = createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    void (async () => {
      const file = await resolveRequest(dir, base, request.url ?? '/');
      const notFound = file ? undefined : path.join(dir, '404.html');
      const target = file ?? notFound;
      const exists = target
        ? await stat(target).then(
            (s) => s.isFile(),
            () => false,
          )
        : false;
      if (!target || !exists) {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }
      response.writeHead(file ? 200 : 404, {
        'content-type':
          CONTENT_TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
      });
      if (request.method === 'HEAD') {
        response.end();
        return;
      }
      createReadStream(target)
        .on('error', () => response.destroy())
        .pipe(response);
    })().catch(() => {
      if (!response.headersSent) {
        response.writeHead(500);
      }
      response.end();
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
