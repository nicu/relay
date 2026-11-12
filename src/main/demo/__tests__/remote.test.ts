// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { demoJiraText } from '../remote';

describe('the demo’s Search Jira', () => {
  it('finds its issues stored nowhere by every word, newest first', () => {
    expect(demoJiraText('tariff', 10).map((row) => row.key)).toEqual([
      'NW-141',
      'NW-142',
    ]);
    expect(demoJiraText('tariff table', 10).map((row) => row.key)).toEqual([
      'NW-142',
    ]);
    expect(demoJiraText('tariff', 1)).toHaveLength(1);
    expect(demoJiraText('invoice', 10)).toEqual([]);
  });
});
