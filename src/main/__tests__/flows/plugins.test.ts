// @vitest-environment node
// A plugin's command, run as a click and as an MCP tool: the plugin's own
// code in its process, on the channel, reading the month's worklogs through
// `relay` and opening the CSV it wrote. With no window: e2e/flows/
// plugins.spec.ts keeps its button and the save dialog.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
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
  it('Invoice’s Export CSV writes the month and opens it, from a click and from MCP, with no setup', async () => {
    app = await createTestApp({ plugins: true });
    // It ships with Relay, off until turned on (which asks first).
    app.approveNextDialog();
    await app.run('plugins.setAccess', { plugin: 'invoice', access: 'read' });

    // The invoice's settings aren't set: the CSV needs none of them.
    await app.run('plugins.run', {
      command: 'invoice.export',
      params: { date: lastWeek() },
    });
    await app.settle();
    const [file] = opened(app);
    expect(file).toMatch(/worklogs-\d{4}-\d\d\.csv$/);
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
    expect(lines[0]).toBe('Issue,Duration');
    expect(lines.at(-1)).toMatch(/^,\d+h( \d+m)?$/);

    // The same command as a tool: its effect is `read`, so Read reaches it.
    const tool = await app.mcp('invoice_export', { date: lastWeek() }, 'read');
    expect(tool.ok).toBe(true);
    await app.settle();
    expect(opened(app)).toHaveLength(2);
    expect(readFileSync(opened(app)[1], 'utf8')).toBe(
      readFileSync(file, 'utf8'),
    );
  });

  it('Invoice waits for its settings, then numbers each month once', async () => {
    app = await createTestApp({ plugins: true });
    app.approveNextDialog();
    await app.run('plugins.setAccess', { plugin: 'invoice', access: 'read' });

    // Not set up: from a window, it asks for what's missing (its dialog)…
    await expect(
      app.run('plugins.run', {
        command: 'invoice.make',
        params: { date: lastWeek() },
      }),
    ).resolves.toEqual({
      needsSetup: ['From: Name', 'Bill to: Name', 'Billing: Hourly rate'],
    });
    // …and without one to ask in, it says so and makes nothing.
    await expect(
      app.runInMain('plugins.run', {
        command: 'invoice.make',
        params: { date: lastWeek() },
      }),
    ).rejects.toThrow(/isn’t set up yet/);
    const tool = await app.mcp('invoice_make', { date: lastWeek() }, 'read');
    expect(tool.ok).toBe(false);
    expect(opened(app)).toHaveLength(0);

    await app.run('plugins.saveSettings', {
      plugin: 'invoice',
      values: {
        'issuer.name': 'Ana <Consulting> SRL',
        'client.name': 'Client Inc.',
        rate: '30',
        vatNote: 'Reverse charge',
        nextNumber: '7',
        stray: 'dropped',
      },
    });
    expect(app.store('plugins.settings').invoice).toMatchObject({
      'issuer.name': 'Ana <Consulting> SRL',
      rate: 30,
      nextNumber: 7,
    });
    expect(app.store('plugins.settings').invoice).not.toHaveProperty('stray');

    const year = lastWeek().slice(0, 4);
    await app.run('plugins.run', {
      command: 'invoice.make',
      params: { date: lastWeek() },
    });
    await app.settle();
    // A PDF of the filled page (the test app's "PDF" is the page it printed).
    const [file] = opened(app);
    expect(file.endsWith(`INV-${year}-007.pdf`)).toBe(true);
    const html = readFileSync(file, 'utf8');
    expect(html.startsWith('%PDF-')).toBe(true);
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain(`INV-${year}-007`);
    expect(html).toContain('Ana &lt;Consulting&gt; SRL');
    expect(html).toContain('Reverse charge');
    expect(html).not.toMatch(/\{\{/);

    // The same month again keeps its number; as HTML, it's the page itself.
    await app.run('plugins.saveSettings', {
      plugin: 'invoice',
      values: { ...app.store('plugins.settings').invoice, format: 'HTML' },
    });
    await app.run('plugins.run', {
      command: 'invoice.make',
      params: { date: lastWeek() },
    });
    await app.settle();
    expect(opened(app)[1].endsWith(`INV-${year}-007.html`)).toBe(true);
    const page = readFileSync(opened(app)[1], 'utf8');
    expect(page).toMatch(/^<!doctype html>/i);
    expect(page).toContain(`INV-${year}-007`);
    // One page: the worklog goes out only as Export month as CSV.
    expect(page.match(/class="page"/g)).toHaveLength(1);
    expect(page).not.toMatch(/NW-\d+/);

    // The Template setting's Preview: each of Relay's, drawn as a picture
    // once (the test app's "picture" is the page it drew), then kept.
    const drawn = await app.run('plugins.previews', {
      plugin: 'invoice',
      key: 'template',
    });
    expect(drawn?.previews.map((one) => one.choice)).toEqual([
      'Modern',
      'Classic',
      'Bold',
      'Minimal',
      'Ledger',
    ]);
    const [modern] = drawn!.previews;
    expect(modern.image).toMatch(/^data:image\/png;base64,/);
    expect(
      Buffer.from(modern.image.split(',')[1], 'base64').toString('utf8'),
    ).toContain('Northwind Software GmbH');
    const written = (shown: TestApp) =>
      shown.outbound().filter((record) => record.kind === 'writeFile').length;
    const before = written(app);
    await app.run('plugins.previews', { plugin: 'invoice', key: 'template' });
    expect(written(app)).toBe(before);

    // A template of the user's: template.html in the plugin's own folder,
    // which its settings' Open folder opens (made when missing), picked as
    // the Template.
    await app.run('plugins.saveSettings', {
      plugin: 'invoice',
      values: {
        ...app.store('plugins.settings').invoice,
        template: 'Your own (template.html)',
      },
    });
    await expect(
      app.runInMain('plugins.run', {
        command: 'invoice.make',
        params: { date: lastWeek() },
      }),
    ).rejects.toThrow(/no template\.html/);
    await app.run('plugins.openFolder', { plugin: 'invoice' });
    const folder = path.join(app.folder, 'plugins', 'invoice');
    expect(opened(app).at(-1)).toBe(folder);
    writeFileSync(
      path.join(folder, 'template.html'),
      '<html><head></head><body>Mine: {{invoice.number}}</body></html>',
    );
    await app.run('plugins.run', {
      command: 'invoice.make',
      params: { date: lastWeek() },
    });
    await app.settle();
    expect(readFileSync(opened(app).at(-1)!, 'utf8')).toContain(
      `Mine: INV-${year}-007`,
    );
  });
});
