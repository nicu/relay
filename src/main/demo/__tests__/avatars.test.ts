// @vitest-environment node
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAvatarHost } from '../../../shared/avatars';
import { avatarDir, avatarFile } from '../../features/avatar-file';
import { demoAvatar, placeDemoAvatars } from '../avatars';

const PNG = [0x89, 0x50, 0x4e, 0x47];

describe('the demo’s avatars', () => {
  it('are URLs the app loads, one per face', () => {
    const urls = (['alex', 'priya', 'tom'] as const).map(demoAvatar);
    expect(urls.every(isAvatarHost)).toBe(true);
    expect(new Set(urls).size).toBe(3);
  });

  it('wait in the avatar cache as PNGs, under their URLs', () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), 'relay-avatars-'));
    placeDemoAvatars(dataDir);
    const file = avatarFile(avatarDir(dataDir), demoAvatar('priya'));
    expect([...readFileSync(file).subarray(0, 4)]).toEqual(PNG);
    expect(readdirSync(avatarDir(dataDir))).toHaveLength(3);
  });

  it('replace an older picture with the bundled one', () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), 'relay-avatars-'));
    placeDemoAvatars(dataDir);
    const file = avatarFile(avatarDir(dataDir), demoAvatar('tom'));
    writeFileSync(file, 'old');
    placeDemoAvatars(dataDir);
    expect([...readFileSync(file).subarray(0, 4)]).toEqual(PNG);
  });
});
