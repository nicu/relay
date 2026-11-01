import { describe, expect, it } from 'vitest';
import {
  attachmentNote,
  dateLabel,
  isInlineContent,
  isInlineNode,
  kids,
  mediaName,
  mentionLabel,
  richDoc,
  statusChip,
  str,
  textOf,
} from '../richTextShape';

describe('richDoc', () => {
  it('takes a document, and nothing else', () => {
    const doc = { type: 'doc', content: [] };
    expect(richDoc(doc)).toBe(doc);
    expect(richDoc({ type: 'paragraph', content: [] })).toBeNull();
    expect(richDoc({ type: 'doc' })).toBeNull();
    expect(richDoc('text')).toBeNull();
    expect(richDoc(undefined)).toBeNull();
  });
});

describe('reading nodes', () => {
  it('leaves out what isn’t a node', () => {
    const node = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Hi' }, null, 'stray'],
    } as never;
    expect(kids(node)).toHaveLength(1);
  });

  it('gathers the text under nested nodes', () => {
    const nodes = [
      { type: 'text', text: 'a' },
      { type: 'x', content: [{ type: 'text', text: 'b' }] },
    ];
    expect(textOf(nodes)).toBe('ab');
  });

  it('reads an attribute as text', () => {
    expect(str(3)).toBe('3');
    expect(str('x')).toBe('x');
    expect(str({})).toBe('');
  });
});

describe('statusChip', () => {
  it('capitalises and maps Jira’s colours to the app’s tones', () => {
    expect(statusChip({ text: 'done', color: 'green' })).toEqual({
      label: 'DONE',
      tone: 'ok',
    });
  });

  it('stays neutral for a colour it doesn’t know', () => {
    expect(statusChip({ text: 'x', color: 'neutral' })?.tone).toBeUndefined();
  });

  it('draws nothing without a label', () => {
    expect(statusChip({ color: 'red' })).toBeNull();
  });
});

describe('dateLabel', () => {
  it('reads a day in UTC, as Jira stores it', () => {
    expect(dateLabel(Date.UTC(2026, 9, 5))).toContain('2026');
  });

  it('draws nothing for what isn’t a time', () => {
    expect(dateLabel('soon')).toBeNull();
    expect(dateLabel(0)).toBeNull();
  });
});

describe('labels', () => {
  it('gives a mention one @', () => {
    expect(mentionLabel({ text: '@Ana' })).toBe('@Ana');
    expect(mentionLabel({ text: 'Ana' })).toBe('@Ana');
    expect(mentionLabel({})).toBe('@someone');
  });

  it('finds a file’s name in whichever attribute holds it', () => {
    const node = (attrs: Record<string, unknown>) => ({ type: 'media', attrs });
    expect(mediaName(node({ alt: 'a.png' }))).toBe('a.png');
    expect(mediaName(node({ __fileName: 'b.png' }))).toBe('b.png');
    expect(mediaName(node({ fileName: 'c.png' }))).toBe('c.png');
    expect(mediaName(node({}))).toBe('');
  });

  it('says a nameless file is a file', () => {
    expect(attachmentNote('')).toBe('[attachment: file]');
    expect(attachmentNote('a.png')).toBe('[attachment: a.png]');
  });
});

describe('inline or block', () => {
  it('tells inline content from blocks', () => {
    expect(isInlineContent([{ type: 'text' }, { type: 'mention' }])).toBe(true);
    expect(isInlineContent([{ type: 'text' }, { type: 'paragraph' }])).toBe(
      false,
    );
  });

  it('knows ADF’s inline nodes', () => {
    expect(isInlineNode({ type: 'status' })).toBe(true);
    expect(isInlineNode({ type: 'unknownBlock' })).toBe(false);
  });
});
