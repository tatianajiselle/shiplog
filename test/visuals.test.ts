import { describe, expect, it } from 'vitest';
import { parseVisuals } from '../src/visuals.js';

describe('parseVisuals', () => {
  it('pairs Before/After table columns into a compare visual with the row caption', () => {
    const visuals = parseVisuals(
      [
        '| Screen | Before | After |',
        '| --- | --- | --- |',
        '| Dashboard | ![old](https://x/b.png) | <img alt="new" src="https://x/a.png"> |',
      ].join('\n'),
    );
    expect(visuals).toEqual([
      { before: 'https://x/b.png', after: 'https://x/a.png', alt: 'new', caption: 'Dashboard' },
    ]);
  });

  it('treats tables without before/after headers as single images', () => {
    const visuals = parseVisuals(
      '| Desktop | Mobile |\n|---|---|\n| ![d](/d.png) | ![m](/m.png) |',
    );
    expect(visuals).toEqual([
      { src: '/d.png', alt: 'd' },
      { src: '/m.png', alt: 'm' },
    ]);
  });

  it('pairs images that follow Before: and After: labels', () => {
    const visuals = parseVisuals(
      '**Before**\n![](https://x/1.png)\n\n**After:**\n![after](https://x/2.png)',
    );
    expect(visuals).toEqual([
      { before: 'https://x/1.png', after: 'https://x/2.png', alt: 'after' },
    ]);
  });

  it('pairs inline labels on the same line', () => {
    expect(parseVisuals('Before: ![](/1.png)\nAfter: ![](/2.png)')).toEqual([
      { before: '/1.png', after: '/2.png' },
    ]);
  });

  it('keeps a dangling before image as a single image', () => {
    expect(parseVisuals('Before: ![a](/1.png)\n\nsome text')).toEqual([
      { src: '/1.png', alt: 'a' },
    ]);
  });

  it('removes duplicates', () => {
    expect(parseVisuals('![a](/1.png)\n![a](/1.png)')).toHaveLength(1);
  });

  it('turns a mermaid block into a diagram', () => {
    expect(parseVisuals('```mermaid\nflowchart LR\n  A --> B\n```')).toEqual([
      { diagram: 'flowchart LR\n  A --> B' },
    ]);
  });

  it('pairs mermaid blocks under Before: and After: labels', () => {
    const section = [
      'Before:',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> Q --> B',
      '```',
      '',
      '**After:**',
      '',
      '~~~mermaid',
      'flowchart LR',
      '  A --> B',
      '~~~',
    ].join('\n');
    expect(parseVisuals(section)).toEqual([
      { diagram: { before: 'flowchart LR\n  A --> Q --> B', after: 'flowchart LR\n  A --> B' } },
    ]);
  });

  it('ignores images and tables inside other code blocks', () => {
    expect(parseVisuals('```md\n![a](/1.png)\n| Before | After |\n```\n![b](/2.png)')).toEqual([
      { src: '/2.png', alt: 'b' },
    ]);
  });

  it('does not pair an image with a diagram', () => {
    const section = 'Before: ![a](/1.png)\n\nAfter:\n\n```mermaid\ngraph TD\n  A\n```';
    expect(parseVisuals(section)).toEqual([
      { src: '/1.png', alt: 'a' },
      { diagram: 'graph TD\n  A' },
    ]);
  });
});
