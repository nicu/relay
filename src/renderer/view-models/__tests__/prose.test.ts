import { describe, expect, it } from 'vitest';
import { markdownBlocks, richBlocks } from '../prose';

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const text = (value: string, marks?: unknown[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

describe('markdownBlocks', () => {
  it('reads a link to an issue as its key, a web link as one', () => {
    const [block] = markdownBlocks(
      '[the bug](https://acme.atlassian.net/browse/PAY-12) and [docs](https://example.com/a)',
    );
    expect(block).toEqual({
      kind: 'paragraph',
      children: [
        { kind: 'issue', key: 'PAY-12' },
        { kind: 'text', text: ' and ', mentions: true },
        {
          kind: 'web',
          href: 'https://example.com/a',
          target: undefined,
          children: [{ kind: 'text', text: 'docs', mentions: true }],
        },
      ],
    });
  });

  it('keeps a key in backticks a key, other code code', () => {
    const [block] = markdownBlocks('`PAY-12` and `npm test`');
    expect(block).toMatchObject({
      children: [
        { kind: 'text', text: 'PAY-12' },
        { kind: 'text' },
        { kind: 'code', text: 'npm test' },
      ],
    });
  });
});

describe('richBlocks', () => {
  it('draws the Markdown without ADF', () => {
    expect(richBlocks(undefined, 'Hello')).toEqual(markdownBlocks('Hello'));
  });

  it('reads marks, mentions and status lozenges off ADF', () => {
    const [block] = richBlocks(
      doc(
        paragraph(
          text('Bold', [{ type: 'strong' }]),
          { type: 'mention', attrs: { text: '@Ana Pop' } },
          { type: 'status', attrs: { text: 'done', color: 'green' } },
        ),
      ),
      'ignored',
    );
    expect(block).toEqual({
      kind: 'paragraph',
      children: [
        { kind: 'strong', children: [{ kind: 'text', text: 'Bold' }] },
        { kind: 'mention', label: '@Ana Pop' },
        { kind: 'chip', testId: 'rich-text-status', label: 'DONE', tone: 'ok' },
      ],
    });
  });

  it('reads a task list as task items, done or not', () => {
    const [list] = richBlocks(
      doc({
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { state: 'DONE' }, content: [text('a')] },
          { type: 'taskItem', attrs: { state: 'TODO' }, content: [text('b')] },
        ],
      }),
      '',
    );
    expect(list).toMatchObject({
      kind: 'list',
      items: [{ task: true }, { task: false }],
    });
  });
});
