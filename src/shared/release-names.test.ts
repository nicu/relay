import { describe, expect, it } from 'vitest';
import {
  compareReleaseNames,
  compareVersions,
  releaseLine,
  releaseName,
} from './release-names';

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

describe('semantic versions', () => {
  it('follows the spec’s precedence', () => {
    // semver.org § 11, in order.
    const ordered = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '2.0.0',
      '2.1.0',
      '2.1.1',
    ];
    expect([...ordered].reverse().sort(compareVersions)).toEqual(ordered);
    expect(compareVersions('1.2.0+build.7', 'v1.2')).toBe(0);
  });

  it('reads the version at the end of a name with a line', () => {
    expect(compareVersions('BE - 2.9.2', 'BE - 2.68.0')).toBeLessThan(0);
    expect(compareVersions('BE - 2.90.0', 'BE - 3.2.3')).toBeLessThan(0);
    expect(compareVersions('Sprint 9', 'Sprint 12')).toBeLessThan(0);
    expect(releaseLine('BE - 3.9.0-rc.1')).toBe('BE');
    expect(releaseLine('ONE/FRONTEND - 2.58.0')).toBe('ONE/FRONTEND');
    expect(releaseLine('Release 2.4.0')).toBe('');
    expect(releaseLine('Sprint 12')).toBe('Sprint');
  });
});
