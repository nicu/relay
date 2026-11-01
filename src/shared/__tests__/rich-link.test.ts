import { describe, expect, it } from 'vitest';
import { richLink } from '../rich-link';

describe('richLink', () => {
  it('reads a link to an issue as its key', () => {
    expect(richLink('https://x.atlassian.net/browse/ONE-12', 'x')).toEqual({
      kind: 'issue',
      key: 'ONE-12',
    });
    expect(richLink('https://x.atlassian.net/browse/ONE-12?a=1', 'x')).toEqual({
      kind: 'issue',
      key: 'ONE-12',
    });
  });

  it('keeps a safe web link, its host shown when the text hides it', () => {
    expect(richLink('https://a.example.com/x', 'a.example.com')).toEqual({
      kind: 'web',
      target: undefined,
    });
    expect(richLink('https://evil.example.com', 'bank.com')).toMatchObject({
      kind: 'web',
      target: 'evil.example.com',
    });
  });

  it('shows every host for text a model wrote', () => {
    expect(richLink('https://a.example.com', 'here', true)).toMatchObject({
      target: 'a.example.com',
    });
  });

  it('leaves anything else as its text', () => {
    expect(richLink('javascript:alert(1)', 'x')).toEqual({ kind: 'text' });
  });
});
