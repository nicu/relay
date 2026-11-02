// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listenForCallback, type CallbackListener } from '../callback-server';

vi.mock('electron', () => {
  throw new Error('The callback server needs no Electron.');
});

/** A port nothing listens on right now. */
const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = http.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** GET `path` from the server with the `Host` a browser would send. */
const get = (port: number, path: string, host: string) =>
  new Promise<{ status: number; location?: string }>((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path, headers: { host } }, (response) => {
        response.resume();
        resolve({
          status: response.statusCode ?? 0,
          location: response.headers.location,
        });
      })
      .on('error', reject);
  });

let listener: CallbackListener | undefined;
afterEach(() => listener?.close());

describe('the sign-in callback', () => {
  it('takes the code from the browser coming back to the address it was sent to', async () => {
    const port = await freePort();
    listener = await listenForCallback({
      redirectUri: `http://127.0.0.1:${port}/callback`,
      state: 'abc',
      timeoutMs: 5_000,
    });
    const back = await get(
      port,
      '/callback?state=abc&code=the-code',
      `127.0.0.1:${port}`,
    );
    expect(back).toEqual({ status: 303, location: '/done' });
    await expect(listener.code).resolves.toBe('the-code');
  });

  it('refuses a page whose name points here (DNS rebinding), and waits on', async () => {
    const port = await freePort();
    listener = await listenForCallback({
      redirectUri: `http://127.0.0.1:${port}/callback`,
      state: 'abc',
      timeoutMs: 5_000,
    });
    for (const host of [`evil.example:${port}`, `localhost:${port}`]) {
      const refused = await get(port, '/callback?state=abc&code=stolen', host);
      expect(refused.status).toBe(421);
    }
    // A wrong state from such a page doesn't end the sign-in either.
    expect(
      (await get(port, '/callback?state=nope', `evil.example:${port}`)).status,
    ).toBe(421);

    await get(port, '/callback?state=abc&code=the-code', `127.0.0.1:${port}`);
    await expect(listener.code).resolves.toBe('the-code');
  });

  it('answers a wrong state with 400 and waits on, so no page can end the sign-in', async () => {
    const port = await freePort();
    listener = await listenForCallback({
      redirectUri: `http://127.0.0.1:${port}/callback`,
      state: 'abc',
      timeoutMs: 5_000,
    });
    const host = `127.0.0.1:${port}`;
    for (const path of [
      '/callback?state=nope&code=forged',
      '/callback?state=nope&error=access_denied',
      '/callback?code=forged',
    ]) {
      expect((await get(port, path, host)).status).toBe(400);
    }

    await get(port, '/callback?state=abc&code=the-code', host);
    await expect(listener.code).resolves.toBe('the-code');
  });
});
