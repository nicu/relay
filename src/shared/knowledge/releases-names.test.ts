import { describe, expect, it } from 'vitest';
import { compareReleaseNames, releaseName } from './releases-names';

describe('release names', () => {
  it('reads the version a tag or Jira version names', () => {
    expect(releaseName('v2.3.0')).toBe('2.3.0');
    expect(releaseName('2.3.0')).toBe('2.3.0');
    expect(releaseName('release-2.3.0')).toBe('2.3.0');
    expect(releaseName('release/v2.3.0')).toBe('2.3.0');
    expect(releaseName('Release 2.3.0')).toBe('2.3.0');
    expect(releaseName('V1.4')).toBe('1.4');
  });

  it('is null for what is not a release', () => {
    expect(releaseName('nightly')).toBeNull();
    expect(releaseName('v2.3.0-rc.1')).toBeNull();
    expect(releaseName('2')).toBeNull();
    expect(releaseName('backup-2.3.0')).toBeNull();
  });

  it('orders by the numbers', () => {
    const names = ['2.10.0', '2.9.1', '2.9', '10.0.0'];
    expect([...names].sort(compareReleaseNames)).toEqual([
      '2.9',
      '2.9.1',
      '2.10.0',
      '10.0.0',
    ]);
  });
});
