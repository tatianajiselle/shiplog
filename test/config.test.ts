import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig, parseConfig } from '../src/config.js';
import { ShiplogError } from '../src/errors.js';
import { tempDir } from './helpers.js';

describe('config', () => {
  it('fills defaults', () => {
    const config = parseConfig({});
    expect(config).toMatchObject({ title: 'Changelog', entries: 'changelog', basePath: '/' });
    expect(config.ingest.skipLabels).toContain('skip-changelog');
    expect(config.diagrams.script).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/mermaid@11\.\d+\.\d+\//,
    );
  });

  it('rejects unknown keys, bad colors and duplicate areas with readable messages', () => {
    const attempt = (input: unknown) => {
      try {
        parseConfig(input);
      } catch (error) {
        return error instanceof ShiplogError ? error.format() : String(error);
      }
      return 'no error';
    };
    expect(attempt({ tittle: 'x' })).toMatch(/tittle/);
    expect(attempt({ accent: 'red;}' })).toMatch(/accent: must be a #rrggbb color/);
    expect(attempt({ diagrams: { script: 'javascript:alert(1)' } })).toMatch(
      /diagrams\.script: must be an https URL or a relative path/,
    );
    expect(attempt({ diagrams: { script: 'http://cdn.example/m.mjs' } })).toMatch(
      /diagrams\.script/,
    );
    expect(
      attempt({
        areas: [
          { name: 'API', match: ['a/**'] },
          { name: 'api', match: ['b/**'] },
        ],
      }),
    ).toMatch(/duplicate area name/);
  });

  it('loads a missing file as defaults and reports invalid json', async () => {
    const dir = await tempDir();
    expect((await loadConfig(dir)).file).toBeUndefined();
    await writeFile(path.join(dir, 'shiplog.config.json'), '{ nope');
    await expect(loadConfig(dir)).rejects.toThrow(/invalid JSON/);
  });
});
