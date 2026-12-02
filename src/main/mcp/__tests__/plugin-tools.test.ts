// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../../shared/plugins/manifest';
import { data, READER, toolHarness, WRITER } from './harness';

const plugin = (over: Record<string, unknown> = {}, access = 'read') => ({
  manifest: parseManifest({
    id: 'worklogs-csv',
    name: 'Export CSV',
    version: '1.0.0',
    description: 'Exports a month of worklogs.',
    access,
    files: ['open'],
    commands: [
      {
        name: 'export',
        title: 'Export month as CSV',
        input: {
          type: 'object',
          properties: { date: { type: 'string', description: 'A day.' } },
          required: ['date'],
        },
      },
    ],
    ...over,
  }),
  access,
  builtIn: true,
  error: null,
  stopped: null,
  running: [],
});

describe('a plugin’s command, as a tool', () => {
  it('is a tool of its own while the plugin is on, taking the input its manifest says', async () => {
    const h = toolHarness({ plugins: [plugin()] });
    const tool = h.tools.find((one) => one.name === 'worklogs_csv_export');
    expect(tool?.mode).toBe('read');
    expect(tool?.toolset).toMatchObject({
      id: 'plugin:worklogs-csv',
      title: 'Export CSV',
    });
    expect(
      data(await h.call('worklogs_csv_export', { date: '2026-11-27' }, READER)),
    ).toMatchObject({
      status: 'done',
    });
    expect(h.ran).toContainEqual({
      id: 'plugins.run',
      params: {
        command: 'worklogs-csv.export',
        params: { date: '2026-11-27' },
        origin: 'tool',
      },
    });
    // Its input is checked as the manifest describes it.
    expect((await h.call('worklogs_csv_export', {}, READER)).ok).toBe(false);
  });

  it('is gone while the plugin is off', () => {
    const off = { ...plugin(), access: 'off' };
    expect(
      toolHarness({ plugins: [off] }).tools.map((one) => one.name),
    ).not.toContain('worklogs_csv_export');
  });

  it('asks first by its effect, and never for a reader', async () => {
    const writes = plugin(
      {
        commands: [{ name: 'tag', title: 'Tag the issue', effect: 'jira' }],
      },
      'read-write',
    );
    const h = toolHarness({ plugins: [writes], askFirst: true });
    expect(data(await h.call('worklogs_csv_tag', {}, WRITER))).toMatchObject({
      status: 'pending',
    });
    expect((await h.call('worklogs_csv_tag', {}, READER)).ok).toBe(false);
  });
});
