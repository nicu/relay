import { describe, expect, it } from 'vitest';
import {
  isNewerVersion,
  releaseAssetFor,
  releaseUrl,
  updateMethodFor,
  type ReleaseAsset,
} from '../updates';

const asset = (name: string): ReleaseAsset => ({
  name,
  size: 1,
  browser_download_url: `https://github.com/nicu/relay-releases/releases/download/v1.4.0/${name}`,
});

const ASSETS = [
  asset('Relay-darwin-arm64-1.4.0.zip'),
  asset('Relay-darwin-x64-1.4.0.zip'),
  asset('Relay-darwin-arm64-1.4.0.dmg'),
  asset('RelaySetup.exe'),
  asset('relay_1.4.0_amd64.deb'),
];

describe('isNewerVersion', () => {
  it('compares each part as a number', () => {
    expect(isNewerVersion('1.10.0', '1.9.2')).toBe(true);
    expect(isNewerVersion('1.9.2', '1.10.0')).toBe(false);
    expect(isNewerVersion('2.0.0', '1.99.99')).toBe(true);
  });

  it('is false for the same version, a v prefix and a suffix aside', () => {
    expect(isNewerVersion('v1.4.0', '1.4.0')).toBe(false);
    expect(isNewerVersion('1.4.0-beta.1', '1.4.0')).toBe(false);
    expect(isNewerVersion('1.4.0+build.7', '1.4.0')).toBe(false);
  });

  it('reads a missing part as 0', () => {
    expect(isNewerVersion('1.4.1', '1.4')).toBe(true);
    expect(isNewerVersion('1.4', '1.4.0')).toBe(false);
  });
});

describe('releaseAssetFor', () => {
  it('picks the macOS zip for the CPU', () => {
    expect(releaseAssetFor(ASSETS, 'darwin', 'arm64')?.name).toBe(
      'Relay-darwin-arm64-1.4.0.zip',
    );
    expect(releaseAssetFor(ASSETS, 'darwin', 'x64')?.name).toBe(
      'Relay-darwin-x64-1.4.0.zip',
    );
  });

  it('finds none for a CPU without a build, or off macOS', () => {
    expect(releaseAssetFor(ASSETS, 'darwin', 'ia32')).toBeUndefined();
    expect(releaseAssetFor(ASSETS, 'win32', 'x64')).toBeUndefined();
    expect(releaseAssetFor(ASSETS, 'linux', 'x64')).toBeUndefined();
  });
});

describe('updateMethodFor', () => {
  const zip = ASSETS[0];

  it('installs in place on packaged Windows', () => {
    expect(updateMethodFor(undefined, 'win32', true)).toBe('install');
  });

  it('downloads the zip on macOS, else opens the release page', () => {
    expect(updateMethodFor(zip, 'darwin', true)).toBe('download');
    expect(updateMethodFor(undefined, 'darwin', true)).toBe('page');
    expect(updateMethodFor(undefined, 'linux', true)).toBe('page');
    expect(updateMethodFor(undefined, 'win32', false)).toBe('page');
  });
});

describe('releaseUrl', () => {
  it('is the version’s tag page', () => {
    expect(releaseUrl('1.4.0')).toBe(
      'https://github.com/nicu/relay-releases/releases/tag/v1.4.0',
    );
  });
});
