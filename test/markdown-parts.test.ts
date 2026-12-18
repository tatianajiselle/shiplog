import { describe, expect, it } from 'vitest';
import { firstParagraph, toPlainText, truncate } from '../src/markdown-parts.js';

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
