// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { browserTools } from '../tools/browser';
import type { McpCaller } from '../types';
import { data, READER, toolHarness, WRITER } from './harness';

// Stopping a recording (docs/plans/browser-bridge.md › Network and console):
// keeping its secrets on disk (`redact: false`) is for a caller that may
// write; a read-only client, or the Assistant at read access, is refused.

function setup() {
  const run = vi.fn(async () => ({
    capture: { id: 'cap-1' },
    path: '/captures/cap-1.har',
    consolePath: '/captures/cap-1.log',
    summary: { requests: 0 },
  }));
  const tools = browserTools({ commands: { run } } as never);
  const stop = tools.find((one) => one.name === 'browser_record_stop')!;
  return { run, stop };
}

const ASSISTANT_READ: McpCaller = { ...READER, assistant: true };

describe('browser_record_stop', () => {
  it('refuses redact: false to a caller that may only read', async () => {
    for (const caller of [READER, ASSISTANT_READ]) {
      const { run, stop } = setup();
      const result = await stop.run({ tab: 'c1.1', redact: false }, caller);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toMatch(/write access/);
      expect(run).not.toHaveBeenCalled();
    }
  });

  it('stops a redacted recording for any caller', async () => {
    const { run, stop } = setup();
    const result = await stop.run({ tab: 'c1.1' }, READER);
    expect(result.ok).toBe(true);
    expect(run).toHaveBeenCalledWith(
      'browser.recordStop',
      expect.objectContaining({ tab: 'c1.1' }),
      null,
    );
  });

  it('keeps secrets for a caller that may write', async () => {
    const { run, stop } = setup();
    const result = await stop.run({ tab: 'c1.1', redact: false }, WRITER);
    expect(result.ok).toBe(true);
    expect(run).toHaveBeenCalledWith(
      'browser.recordStop',
      expect.objectContaining({ redact: false }),
      null,
    );
  });
});

describe('browser_wait_for_user', () => {
  it('shows the user who asks, before the asker’s words', async () => {
    const { run } = setup();
    const wait = browserTools({ commands: { run } } as never).find(
      (one) => one.name === 'browser_wait_for_user',
    )!;
    await wait.run({ tab: 'c1.1', message: 'Press Pay.' }, READER);
    expect(run).toHaveBeenCalledWith(
      'browser.waitForUser',
      {
        tab: 'c1.1',
        message: `${READER.client.label} (an MCP app) asks: Press Pay.`,
      },
      null,
    );
  });
});

// Acting in a tab (docs/plans/browser-bridge.md › Interaction): the
// `browser` effect asks once per site, not per call.
describe('asking once per site', () => {
  const TABS = {
    browsers: 1,
    tabs: [
      {
        id: 'c1.7',
        url: 'https://www.shop.example/cart',
        title: 'Cart',
        active: true,
        tools: [],
      },
    ],
  };
  const browsing = (browserSites: string[] = []) =>
    toolHarness({
      askFirst: true,
      browserSites,
      commands: { 'browser.tabs': TABS, 'browser.act': { tab: 'c1.7' } },
    });

  it('acts at once on a site the user let assistants act on', async () => {
    const { call, ran, requests } = browsing(['shop.example']);
    const result = data(await call('browser_click', { tab: 'c1.7', ref: 12 }));
    expect(result).toMatchObject({ status: 'done' });
    expect(ran.map((one) => one.id)).toContain('browser.act');
    expect(requests.get('request-1')).toBeNull();
  });

  it('asks to let it act on another site, then does the call', async () => {
    const { call, ran, requests, mutations } = browsing();
    const asked = data(await call('browser_click', { tab: 'c1.7', ref: 12 }));
    expect(asked).toMatchObject({ status: 'pending' });
    expect(asked.message).toMatch(/act on shop\.example/);
    expect(ran.map((one) => one.id)).not.toContain('browser.act');
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Let writer act on shop.example: Click [ref=12] in tab c1.7',
      call: {
        command: 'browser.allowSite',
        params: {
          host: 'shop.example',
          then: {
            command: 'browser.act',
            params: { tab: 'c1.7', act: { do: 'click', ref: 12 } },
          },
        },
      },
    });
    mutations.mcpRequestApprove.run({ id: 'request-1' });
    await vi.waitFor(() =>
      expect(ran.map((one) => one.id)).toContain('browser.allowSite'),
    );
  });

  it('opens a page by its URL’s site', async () => {
    const { call, ran } = browsing(['shop.example']);
    await call('browser_open', { url: 'https://shop.example/search' });
    expect(ran.map((one) => one.id)).toContain('browser.open');
  });

  it('still asks every time for a page’s own tool', async () => {
    const { call } = browsing(['shop.example']);
    const asked = data(
      await call('browser_page_call', { tab: 'c1.7', tool: 'checkout' }),
    );
    expect(asked).toMatchObject({ status: 'pending' });
    expect(asked.message).not.toMatch(/act on shop\.example/);
  });
});
