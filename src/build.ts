import { createHash } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { cp, lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isNotFound, loadConfig } from './config.js';
import type { Config } from './config.js';
import { loadEntries } from './entries.js';
import { ShiplogError } from './errors.js';
import { renderSite } from './render/site.js';
import type { OutputFile } from './render/site.js';
import { VERSION } from './version.js';

export const BUILD_MARKER = '.shiplog';

export interface SiteAssets {
  readonly css: string;
  readonly js: string;
}

export interface BuildOptions {
  readonly root: string;
  readonly out: string;
  readonly entries?: string | undefined;
  readonly base?: string | undefined;
  readonly url?: string | undefined;
  readonly drafts?: boolean | undefined;
  readonly assets?: SiteAssets | undefined;
}

export interface BuildResult {
  readonly out: string;
  readonly entries: number;
  readonly files: number;
  readonly base: string;
  readonly feeds: boolean;
}

export function normalizeBase(base: string): string {
  const trimmed = base.trim().replaceAll(/^\/+|\/+$/g, '');
  if (trimmed && !/^[\w\-./~%]+$/.test(trimmed)) {
    throw new ShiplogError(`Invalid base path "${base}"`);
  }
  return trimmed ? `/${trimmed}/` : '/';
}

export function resolveEntriesDir(root: string, config: Config, override?: string): string {
  return override ? path.resolve(override) : path.resolve(root, config.entries);
}

export async function readBundledAssets(): Promise<SiteAssets> {
  const [css, js] = await Promise.all([
    readFile(new URL('./render/style.css', import.meta.url), 'utf8'),
    readFile(new URL('./client/app.js', import.meta.url), 'utf8'),
  ]);
  return { css, js };
}

async function prepareOutDir(out: string, protectedDirs: ReadonlyArray<string>): Promise<void> {
  const forbidden = new Set([path.parse(out).root, os.homedir(), process.cwd()]);
  if (forbidden.has(out)) {
    throw new ShiplogError(`Refusing to build into ${out}`);
  }
  for (const dir of protectedDirs) {
    if (dir === out || dir.startsWith(out + path.sep)) {
      throw new ShiplogError(`Refusing to build into ${out}: it contains ${dir}`);
    }
  }

  let names: Array<string> = [];
  try {
    if (!(await stat(out)).isDirectory()) {
      throw new ShiplogError(`${out} is not a directory`);
    }
    names = await readdir(out);
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  if (names.length > 0 && !names.includes(BUILD_MARKER)) {
    throw new ShiplogError(`Refusing to overwrite ${out}`, [
      'it is not empty and was not created by shiplog; delete it or choose another --out',
    ]);
  }
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
}

export interface RenderedProject {
  readonly root: string;
  readonly entriesDir: string;
  readonly base: string;
  readonly url: string | undefined;
  readonly entries: number;
  readonly files: Array<OutputFile>;
}

export async function renderProject(
  options: Omit<BuildOptions, 'out' | 'assets'> & { readonly assets: SiteAssets },
): Promise<RenderedProject> {
  const root = path.resolve(options.root);
  const { config } = await loadConfig(root);
  const entriesDir = resolveEntriesDir(root, config, options.entries);
  const base = normalizeBase(options.base ?? config.basePath);
  const trimmedUrl = (options.url ?? config.url)?.replace(/\/+$/, '');
  const url = trimmedUrl === '' ? undefined : trimmedUrl;

  const entries = await loadEntries(entriesDir, { includeDrafts: options.drafts ?? false });
  const version = createHash('sha256')
    .update(VERSION)
    .update(options.assets.css)
    .update(options.assets.js)
    .digest('hex')
    .slice(0, 10);

  const files = renderSite({
    entries,
    config,
    base,
    url,
    version,
    generator: `shiplog ${VERSION}`,
  });
  return { root, entriesDir, base, url, entries: entries.length, files };
}

export async function buildSite(options: BuildOptions): Promise<BuildResult> {
  const out = path.resolve(options.out);
  const assets = options.assets ?? (await readBundledAssets());
  const { root, entriesDir, base, url, entries, files } = await renderProject({
    ...options,
    assets,
  });

  await listMedia(entriesDir);
  await prepareOutDir(out, [root, entriesDir]);
  await Promise.all(
    files.map(async (file) => {
      const target = path.resolve(out, file.path);
      if (!target.startsWith(out + path.sep)) {
        throw new ShiplogError(`Renderer produced a path outside the output: ${file.path}`);
      }
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.content, 'utf8');
    }),
  );

  await mkdir(path.join(out, 'assets'), { recursive: true });
  await Promise.all([
    writeFile(path.join(out, 'assets', 'style.css'), assets.css, 'utf8'),
    writeFile(path.join(out, 'assets', 'app.js'), assets.js, 'utf8'),
    writeFile(path.join(out, BUILD_MARKER), `${VERSION}\n`, 'utf8'),
    cp(new URL('./render/fonts/', import.meta.url), path.join(out, 'assets', 'fonts'), {
      recursive: true,
    }),
    copyMedia(path.join(entriesDir, 'media'), path.join(out, 'media')),
  ]);

  return {
    out,
    entries,
    files: files.length + 3 + FONT_FILES.length,
    base,
    feeds: url !== undefined,
  };
}

export const FONT_FILES = [
  'display.woff2',
  'sans.woff2',
  'mono-400.woff2',
  'mono-500.woff2',
] as const;

export const SITE_ASSETS = [
  'assets/style.css',
  'assets/app.js',
  ...FONT_FILES.map((file) => `assets/fonts/${file}`),
] as const;

export async function listMedia(entriesDir: string): Promise<Array<string>> {
  const root = path.join(entriesDir, 'media');
  const found: Array<string> = [];
  const walk = async (dir: string): Promise<void> => {
    let names: Array<Dirent>;
    try {
      names = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (isNotFound(error)) {
        return;
      }
      throw error;
    }
    for (const entry of names) {
      if (entry.name.startsWith('.')) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        throw new ShiplogError(`${full} is a symbolic link`, [
          'replace it with a regular file; shiplog does not copy links into the site',
        ]);
      }
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        found.push(path.relative(entriesDir, full).split(path.sep).join('/'));
      }
    }
  };
  await walk(root);
  return found.sort();
}

async function copyMedia(from: string, to: string): Promise<void> {
  try {
    await cp(from, to, {
      recursive: true,
      filter: async (source) => {
        if (path.basename(source).startsWith('.')) {
          return false;
        }
        if ((await lstat(source)).isSymbolicLink()) {
          throw new ShiplogError(`${source} is a symbolic link`, [
            'replace it with a regular file; shiplog does not copy links into the site',
          ]);
        }
        return true;
      },
    });
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
}
