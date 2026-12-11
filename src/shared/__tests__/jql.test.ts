import { describe, expect, it } from 'vitest';
import { jqlDate, jqlString } from '../jql';
import { projectIssuesJql } from '../involvement';

describe('JQL values', () => {
  it('quotes text with its quotes and backslashes escaped', () => {
    expect(jqlString('say "hi" \\ bye')).toBe('"say \\"hi\\" \\\\ bye"');
  });

  it('writes a local date, to the minute when asked', () => {
    const at = new Date(2026, 11, 7, 9, 5).getTime();
    expect(jqlDate(at)).toBe('2026/12/07');
    expect(jqlDate(at, { time: true })).toBe('2026/12/07 09:05');
  });

  it('quotes a project key in the queries built on it', () => {
    expect(projectIssuesJql('PAY', 30)).toMatch(/^project = "PAY" AND /);
  });
});
