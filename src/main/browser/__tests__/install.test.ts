// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EXTENSION_ID, NATIVE_HOST } from '../../../shared/browser';
import { hostFiles, launcherBatch, launcherScript } from '../install';

const host = {
  command: '/Applications/Relay.app/Contents/MacOS/Relay',
  args: ['--browser-host'],
};

describe('installing the native host', () => {
  it('writes the launcher and a manifest for each browser found', () => {
    const plan = hostFiles({
      platform: 'darwin',
      home: '/Users/sam',
      userData: '/Users/sam/Library/Application Support/Relay',
      host,
      exists: (dir) =>
        dir.endsWith('Google/Chrome') || dir.endsWith('Brave-Browser'),
    });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.browsers).toEqual(['Google Chrome', 'Brave']);
    expect(plan.files.map((f) => [f.path, f.mode])).toEqual([
      ['/Users/sam/Library/Application Support/Relay/browser-host', 0o700],
      [
        `/Users/sam/Library/Application Support/Google/Chrome/NativeMessagingHosts/${NATIVE_HOST}.json`,
        0o644,
      ],
      [
        `/Users/sam/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts/${NATIVE_HOST}.json`,
        0o644,
      ],
    ]);
    expect(JSON.parse(plan.files[1].content)).toEqual({
      name: NATIVE_HOST,
      description: expect.any(String),
      path: '/Users/sam/Library/Application Support/Relay/browser-host',
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
    });
  });

  it('names one manifest from a registry key per browser on Windows', () => {
    const plan = hostFiles({
      platform: 'win32',
      home: 'C:\\Users\\sam',
      userData: 'C:\\Users\\sam\\AppData\\Roaming\\Relay',
      localAppData: 'C:\\Users\\sam\\AppData\\Local',
      host: {
        command: 'C:\\Program Files\\Relay\\Relay.exe',
        args: ['--browser-host'],
      },
      // Chrome, Canary (which reads Chrome's key) and Edge are here.
      exists: (dir) =>
        /Google\\Chrome( SxS)?\\User Data$|Microsoft\\Edge\\User Data$/.test(
          dir,
        ),
    });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.browsers).toEqual([
      'Google Chrome',
      'Chrome Canary',
      'Microsoft Edge',
    ]);
    const manifest = `C:\\Users\\sam\\AppData\\Roaming\\Relay\\${NATIVE_HOST}.json`;
    expect(plan.files.map((f) => f.path)).toEqual([
      'C:\\Users\\sam\\AppData\\Roaming\\Relay\\browser-host.cmd',
      manifest,
    ]);
    expect(JSON.parse(plan.files[1].content).path).toBe(
      'C:\\Users\\sam\\AppData\\Roaming\\Relay\\browser-host.cmd',
    );
    expect(plan.registry).toEqual([
      {
        key: `Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST}`,
        value: manifest,
      },
      {
        key: `Software\\Microsoft\\Edge\\NativeMessagingHosts\\${NATIVE_HOST}`,
        value: manifest,
      },
    ]);
  });

  it('starts Relay from a batch file on Windows, % kept literal', () => {
    expect(
      launcherBatch({
        command: 'C:\\Dev\\100%\\electron.exe',
        args: ['C:\\out\\browser-host.cjs'],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      }),
    ).toBe(
      '@echo off\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"C:\\Dev\\100%%\\electron.exe" "C:\\out\\browser-host.cjs" %*\r\n',
    );
  });

  it('says why when it can’t', () => {
    const none = hostFiles({
      platform: 'linux',
      home: '/home/sam',
      userData: '/home/sam/.config/Relay',
      host,
      exists: () => false,
    });
    expect(none).toEqual({
      ok: false,
      error: expect.stringContaining('No Chrome'),
    });
    const elsewhere = hostFiles({
      platform: 'freebsd',
      home: '/home/sam',
      userData: '/home/sam/.config/Relay',
      host,
      exists: () => true,
    });
    expect(elsewhere).toEqual({
      ok: false,
      error: expect.stringContaining('macOS, Windows and Linux'),
    });
  });

  it('starts Relay as the host, each word kept whole', () => {
    expect(
      launcherScript({
        command: "/Apps/Rel'ay/electron",
        args: ['/out/browser-host.cjs'],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      }),
    ).toBe(
      `#!/bin/sh\nELECTRON_RUN_AS_NODE='1' exec '/Apps/Rel'\\''ay/electron' '/out/browser-host.cjs' "$@"\n`,
    );
  });
});
