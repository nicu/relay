import { describe, expect, it } from 'vitest';
import { developmentHint, linkUrl, railFieldEdit } from '../issue-rail';

describe('railFieldEdit', () => {
  it('clears a day or points left empty', () => {
    expect(railFieldEdit('duedate', '  ')).toEqual({
      field: 'duedate',
      value: null,
    });
    expect(railFieldEdit('points', '')).toEqual({
      field: 'points',
      value: null,
    });
  });

  it('keeps labels as typed, empty too', () => {
    expect(railFieldEdit('labels', ' a b ')).toEqual({
      field: 'labels',
      value: 'a b',
    });
    expect(railFieldEdit('labels', '')).toEqual({ field: 'labels', value: '' });
  });

  it('reads points as a number and a day as it is', () => {
    expect(railFieldEdit('points', '5')).toEqual({ field: 'points', value: 5 });
    expect(railFieldEdit('startDate', '2026-11-14')).toEqual({
      field: 'startDate',
      value: '2026-11-14',
    });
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
