// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { browserTools } from '../tools/browser';
import type { McpCaller } from '../types';
import { READER, WRITER } from './harness';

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

const ASSISTANT_READ: McpCaller = { ...READER, local: { askFirst: false } };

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
