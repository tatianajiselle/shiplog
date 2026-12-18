import { describe, expect, it } from 'vitest';
import {
  findImages,
  firstParagraph,
  takeSection,
  toPlainText,
  truncate,
} from '../src/markdown-parts.js';

describe('findImages', () => {
  it('finds markdown and html images in document order', () => {
    const text = `<img alt="one" src="https://x/1.png"> then ![two](https://x/2.png "t") and <img src='/3.png'>`;
    expect(findImages(text).map((image) => [image.alt, image.src])).toEqual([
      ['one', 'https://x/1.png'],
      ['two', 'https://x/2.png'],
      ['', '/3.png'],
    ]);
  });

  it('drops unsafe schemes', () => {
    expect(findImages('![x](javascript:alert(1)) <img src="data:image/png;base64,AA">')).toEqual(
      [],
    );
  });

  it('decodes entities in html attributes', () => {
    expect(findImages('<img alt="a &amp; b" src="https://x/?a=1&amp;b=2">')[0]).toMatchObject({
      alt: 'a & b',
      src: 'https://x/?a=1&b=2',
    });
  });
});

describe('toPlainText', () => {
  it('flattens common markdown', () => {
    expect(toPlainText('**Bold** and _em_ with [a link](https://x) and `code`\n- item')).toBe(
      'Bold and em with a link and code item',
    );
  });

  it('keeps snake_case words intact', () => {
    expect(toPlainText('rename user_id to account_id')).toBe('rename user_id to account_id');
  });
});

describe('firstParagraph', () => {
  it('skips paragraphs that are only images', () => {
    expect(firstParagraph('![x](https://x/1.png)\n\nReal text\nwraps here.\n\nMore')).toBe(
      'Real text wraps here.',
    );
  });

  it('returns only the first item of a list', () => {
    expect(firstParagraph('- Search returns results as you type\n- Results are cached')).toBe(
      'Search returns results as you type',
    );
    expect(firstParagraph('1. First step\n   wraps here.\n2. Second step')).toBe(
      'First step wraps here.',
    );
  });
});

describe('truncate', () => {
  it('cuts on a word boundary and adds an ellipsis', () => {
    expect(truncate('the quick brown fox jumps', 16)).toBe('the quick brown…');
    expect(truncate('short', 16)).toBe('short');
  });
});

describe('takeSection', () => {
  it('removes one section, ending at the next heading of the same level', () => {
    expect(takeSection('# T\n\n## Visuals\n\n### Sub\nx\n\n## Next\ny', ['visuals'])).toEqual({
      content: '### Sub\nx',
      rest: '# T\n\n## Next\ny',
    });
    expect(takeSection('## Why\nz', ['visuals'])).toEqual({ content: '', rest: '## Why\nz' });
  });
});
