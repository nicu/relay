import { describe, expect, it } from 'vitest';
import { developmentHint, linkUrl, railFieldValue } from '../issue-rail';

describe('railFieldValue', () => {
  it('clears a day or points left empty', () => {
    expect(railFieldValue('duedate', '  ')).toBeNull();
    expect(railFieldValue('points', '')).toBeNull();
  });

  it('keeps labels as typed, empty too', () => {
    expect(railFieldValue('labels', ' a b ')).toBe('a b');
    expect(railFieldValue('labels', '')).toBe('');
  });

  it('reads points as a number and a day as it is', () => {
    expect(railFieldValue('points', '5')).toBe(5);
    expect(railFieldValue('startDate', '2026-11-14')).toBe('2026-11-14');
  });
});

describe('linkUrl', () => {
  it('adds https to a bare link', () => {
    expect(linkUrl('figma.com/file/1')).toBe('https://figma.com/file/1');
  });

  it('keeps a link that says how', () => {
    expect(linkUrl('http://a.b')).toBe('http://a.b');
    expect(linkUrl('HTTPS://a.b')).toBe('HTTPS://a.b');
  });
});

describe('developmentHint', () => {
  it('says how rows were found', () => {
    expect(developmentHint('A-1', true, true)).toMatch(/Found by the key A-1/);
  });

  it('says a browser sign-in cannot read it', () => {
    expect(developmentHint('A-1', false, true)).toMatch(/API token/);
  });

  it('says how to link something', () => {
    expect(developmentHint('A-1', false, false)).toMatch(
      /when A-1 is in its name/,
    );
  });
});
