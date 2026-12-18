import { describe, expect, it } from 'vitest';
import { draftEntry, draftPrompt, extractEntry, loadSkill } from '../src/draft.js';
import { ShiplogError } from '../src/errors.js';
import { pr, tempDir } from './helpers.js';

const ENTRY =
  '---\ntitle: Results appear while you type\nsummary: Before, you pressed Enter.\n---\n';

describe('draft', () => {
  it('puts the skill, the files and the diff in the prompt', async () => {
    const skill = await loadSkill(await tempDir());
    expect(skill).toMatch(/^# generate-shiplog/);
    const prompt = draftPrompt(
      pr({ files: [{ path: 'src/a.ts', additions: 3, deletions: 1 }] }),
      '+const a = 1;',
      skill,
    );
    expect(prompt.startsWith(skill)).toBe(true);
    expect(prompt).toContain('pull request #42');
    expect(prompt).toContain('- src/a.ts (+3 -1)');
    expect(prompt).toContain('<diff>\n+const a = 1;\n</diff>');
  });

  it('cuts the reply down to the entry file', () => {
    expect(extractEntry(`Here it is:\n\n\`\`\`md\n${ENTRY}\`\`\`\n`)).toBe(ENTRY);
    expect(() => extractEntry('I could not do it.')).toThrow(ShiplogError);
  });

  it('checks the entry before returning it', async () => {
    const run = (reply: string) => () => Promise.resolve(reply);
    expect(await draftEntry({ pr: pr(), diff: '', skill: 'S', run: run(ENTRY) })).toBe(ENTRY);
    await expect(
      draftEntry({ pr: pr(), diff: '', skill: 'S', run: run('---\ntype: fix\n---\n') }),
    ).rejects.toThrow(/invalid header/);
  });
});
