// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FromExtension, ToExtension } from '../../../shared/browser';
import { BrowserBridge, NOT_CONNECTED } from '../bridge';
import { LineDecoder } from '../host';

let dir: string;
let bridge: BrowserBridge;
const sockets: net.Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await bridge?.stop();
  rmSync(dir, { recursive: true, force: true });
});

const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(check()).toBe(true);
};

/** An extension on the other side of a host: says what it's told to, answers calls. */
async function extension(answer: (call: ToExtension) => FromExtension) {
  const socket = net.connect(path.join(dir, 'browser.sock'));
  sockets.push(socket);
  await new Promise((resolve) => socket.once('connect', resolve));
  const lines = new LineDecoder();
  socket.on('data', (chunk) => {
    for (const call of lines.push(chunk))
      socket.write(`${JSON.stringify(answer(call as ToExtension))}\n`);
  });
  const say = (message: FromExtension) =>
    socket.write(`${JSON.stringify(message)}\n`);
  return { socket, say };
}

const start = async (limits?: { call?: number }) => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-bridge-'));
  bridge = new BrowserBridge({
    socketPath: path.join(dir, 'browser.sock'),
    ...(limits ? { limits } : {}),
  });
  await bridge.start();
};

const bookingTab = {
  tabId: 7,
  url: 'https://booking.acme.test/',
  title: 'Book',
  active: true,
  tools: [{ name: 'search_rooms', description: 'Finds rooms' }],
};

describe('the browser bridge', () => {
  it('says how to connect while no browser is', async () => {
    await start();
    await expect(bridge.call('c1.7', 'tools', {})).rejects.toThrow(
      NOT_CONNECTED,
    );
  });

  it('lists the tabs an extension reports, and answers calls by id', async () => {
    await start();
    const { say } = await extension((call) => ({
      type: 'reply',
      id: call.id,
      ok: true,
      result: { url: bookingTab.url, tools: bookingTab.tools, asked: call },
    }));
    say({ type: 'hello', version: '0.1.0' });
    say({ type: 'tabs', tabs: [bookingTab] });
    await until(() => bridge.tabs().length === 1);

    expect(bridge.connected()).toEqual([{ id: 'c1', version: '0.1.0' }]);
    const [tab] = bridge.tabs();
    expect(tab).toMatchObject({ id: 'c1.7', url: bookingTab.url });

    const answer = (await bridge.call(tab.id, 'call', {
      tool: 'search_rooms',
      input: { guests: 2 },
    })) as unknown as { asked: ToExtension };
    expect(answer.asked).toEqual({
      type: 'call',
      id: 1,
      method: 'call',
      params: { tool: 'search_rooms', input: { guests: 2 }, tabId: 7 },
    });
  });

  it('passes on what the extension refuses, as it says it', async () => {
    await start();
    const { say } = await extension((call) => ({
      type: 'reply',
      id: call.id,
      ok: false,
      error: 'Relay’s extension is off for admin.acme.test.',
    }));
    say({ type: 'hello', version: '0.1.0' });
    await until(() => bridge.connected().length === 1);
    await expect(bridge.call('c1.7', 'tools', {})).rejects.toThrow(
      'off for admin.acme.test',
    );
  });

  it('fails a call nobody answers, and those left when the browser goes', async () => {
    await start({ call: 50 });
    const { say, socket } = await extension(
      () => ({ type: 'noise' }) as unknown as FromExtension,
    );
    say({ type: 'hello', version: '0.1.0' });
    await until(() => bridge.connected().length === 1);
    await expect(
      bridge.call('c1.7', 'call', { tool: 'x', input: {} }),
    ).rejects.toThrow('didn’t answer call');

    const tools = bridge.call('c1.7', 'tools', {});
    socket.destroy();
    await expect(tools).rejects.toThrow('disconnected');
    await until(() => bridge.connected().length === 0);
  });
});
