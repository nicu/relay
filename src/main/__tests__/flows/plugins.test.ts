// @vitest-environment node
// A plugin's command, run as a click and as an MCP tool: the plugin's own
// code in its process, on the channel, reading the month's worklogs through
// `relay` and showing the PDF it made in the window's viewer (from a click)
// or opening it (from MCP). With no window: e2e/flows/plugins.spec.ts keeps
// its button, the viewer and the save dialog.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandParams } from '../../../shared/commands';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

/** A day of last week, which the demo's seed always has worklogs on. */
const lastWeek = () =>
  new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

/** The files the app opened (demo mode records them), newest last. */
const opened = (app: TestApp) =>
  app
    .outbound()
    .filter((record) => record.kind === 'openPath')
    .map((record) => record.target);

/** The PDFs shown in the window's viewer (`plugins.showExport`), newest last. */
const shown = (app: TestApp) =>
  app
    .dispatched()
    .filter((one) => one.id === 'plugins.showExport')
    .map((one) => one.params as CommandParams<'plugins.showExport'>);

/** Where a plugin's exported file is kept. */
const exported = (app: TestApp, name: string) =>
  path.join(app.folder, 'exports', 'invoice', name);

/** A page's picture as the test app draws it: the page's text. */
const pictured = (image: string) =>
  Buffer.from(image.split(',')[1]!, 'base64').toString('utf8');

describe('a plugin', { timeout: 30_000 }, () => {
  it('Invoice’s Work report shows the month in the viewer from a click and opens it from MCP, with no setup', async () => {
    app = await createTestApp({ plugins: true });
    // It ships with Relay, off until turned on (which asks first).
    app.approveNextDialog();
    await app.run('plugins.setAccess', { plugin: 'invoice', access: 'read' });

    // The invoice's settings aren't set: the report needs none of them.
    await app.run('plugins.run', {
      command: 'invoice.report',
      params: { date: lastWeek() },
    });
    await app.settle();
    // From a click: the window's viewer, each page a picture; nothing opens.
    expect(opened(app)).toHaveLength(0);
    const [report] = shown(app);
    expect(report).toMatchObject({ plugin: 'invoice', title: 'Invoice' });
    expect(report!.name).toMatch(/^work-report-\d{4}-\d\d\.pdf$/);
    expect(report!.pages).toHaveLength(1);
    const page = pictured(report!.pages[0]!);
    expect(page).toContain('<th>Issue</th>');
    expect(page).toMatch(/\[NW-\d+\]: /);
    expect(page).toMatch(/<td>Total<\/td><td class="duration">\d+h/);
    // The PDF itself is kept, locked down as the invoice is.
    const pdf = readFileSync(exported(app, report!.name), 'utf8');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(pdf).toContain('Content-Security-Policy');

    // The viewer's Show in Finder and Open in Preview: that file, by name.
    await app.run('plugins.revealExport', {
      plugin: 'invoice',
      name: report!.name,
    });
    await app.run('plugins.openExport', {
      plugin: 'invoice',
      name: report!.name,
    });
    expect(
      app.outbound().filter((record) => record.kind === 'showItem'),
    ).toEqual([
      expect.objectContaining({ target: exported(app, report!.name) }),
    ]);
    expect(opened(app)).toEqual([exported(app, report!.name)]);
    // A name is never a path.
    await expect(
      app.runInMain('plugins.openExport', {
        plugin: 'invoice',
        name: '../../app.db',
      }),
    ).rejects.toThrow(/exported no/);

    // The same command as a tool: its effect is `read`, so Read reaches it;
    // with no window, the system's app opens the PDF.
    const tool = await app.mcp('invoice_report', { date: lastWeek() }, 'read');
    expect(tool.ok).toBe(true);
    await app.settle();
    expect(shown(app)).toHaveLength(1);
    expect(opened(app)).toEqual([
      exported(app, report!.name),
      exported(app, report!.name),
    ]);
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
    // A PDF of the filled page (the test app's "PDF" is the page it
    // printed), shown in the window's viewer.
    const [invoice] = shown(app);
    expect(invoice!.name).toBe(`INV-${year}-007.pdf`);
    expect(pictured(invoice!.pages[0]!)).toContain(`INV-${year}-007`);
    const html = readFileSync(exported(app, invoice!.name), 'utf8');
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
    // HTML opens outside (a browser), to check a template.
    expect(opened(app)[0]!.endsWith(`INV-${year}-007.html`)).toBe(true);
    const page = readFileSync(opened(app)[0]!, 'utf8');
    expect(page).toMatch(/^<!doctype html>/i);
    expect(page).toContain(`INV-${year}-007`);
    // One page: the worklog goes out only as the work report.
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
