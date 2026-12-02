// @vitest-environment node
// A plugin's command, run as a click and as an MCP tool: the plugin's own
// code in its process, on the channel, reading the month's worklogs through
// `relay` and opening the CSV it wrote. With no window: e2e/flows/
// plugins.spec.ts keeps its button and the save dialog.

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

/** A day of last week, which the demo's seed always has worklogs on. */
const lastWeek = () =>
  new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

/** The CSVs the app opened (demo mode records them), newest last. */
const opened = (app: TestApp) =>
  app
    .outbound()
    .filter((record) => record.kind === 'openPath')
    .map((record) => record.target);

describe('a plugin', { timeout: 30_000 }, () => {
  it('Export CSV writes the month and opens it, from a click and from MCP', async () => {
    app = await createTestApp({ plugins: true });
    // It ships with Relay, off until turned on (which asks first).
    app.approveNextDialog();
    await app.run('plugins.setAccess', {
      plugin: 'worklogs-csv',
      access: 'read',
    });

    await app.run('plugins.run', {
      command: 'worklogs-csv.export',
      params: { date: lastWeek() },
    });
    await app.settle();
    const [file] = opened(app);
    expect(file).toMatch(/worklogs-\d{4}-\d\d\.csv$/);
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
    expect(lines[0]).toBe('Issue,Duration');
    expect(lines.at(-1)).toMatch(/^,\d+h( \d+m)?$/);

    // The same command as a tool: its effect is `read`, so Read reaches it.
    const tool = await app.mcp(
      'worklogs_csv_export',
      { date: lastWeek() },
      'read',
    );
    expect(tool.ok).toBe(true);
    await app.settle();
    expect(opened(app)).toHaveLength(2);
    expect(readFileSync(opened(app)[1], 'utf8')).toBe(
      readFileSync(file, 'utf8'),
    );
  });
});
