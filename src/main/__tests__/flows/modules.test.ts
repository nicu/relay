// @vitest-environment node
// Feature modules with no window (docs/modules.md): the demo opens with
// every one on; turning one off is stored and hides its MCP tools that
// change things, while its reads stay; turning it on brings them back.
// e2e/features.spec.ts keeps what the window shows.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODULES_ALL } from '../../../shared/modules';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

describe('feature modules', { timeout: 20_000 }, () => {
  it('turned off from a window, a module comes back with undo', async () => {
    app = await createTestApp();
    await app.run('modules.disable', { module: 'triage' });
    expect(app.store('app.preferences').modules.triage).toBe(false);
    expect(app.store('app.undo').undoLabel).toBe('Turn off Triage');
    await app.run('app.undo');
    expect(app.store('app.preferences').modules.triage).toBe(true);
  });

  it('turned off, a module keeps its MCP reads and loses its writes', async () => {
    app = await createTestApp();
    expect(app.store('app.preferences').modules).toEqual(MODULES_ALL);

    await app.run('modules.disable', { module: 'playbooks' });
    expect(app.store('app.preferences').modules.playbooks).toBe(false);

    const list = await app.mcp('list_playbooks', {});
    expect(list.ok).toBe(true);
    const run = await app.mcp('run_playbook', { id: 'any', key: 'NW-118' });
    expect(run).toEqual({ ok: false, error: 'Unknown tool: run_playbook' });

    await app.run('modules.enable', { module: 'playbooks' });
    expect(app.store('app.preferences').modules.playbooks).toBe(true);
    const again = await app.mcp('run_playbook', { id: 'any', key: 'NW-118' });
    expect(again).not.toEqual({
      ok: false,
      error: 'Unknown tool: run_playbook',
    });
  });
});

describe('roles', { timeout: 20_000 }, () => {
  it('turn on what they need, never off, and undo turns them back', async () => {
    app = await createTestApp();
    await app.run('modules.disable', { module: 'triage' });
    await app.run('modules.disable', { module: 'releases' });
    await app.run('modules.disable', { module: 'rules' });
    await app.run('modules.disable', { module: 'playbooks' });

    await app.run('modules.applyRoles', { roles: ['productOwner'] });
    const modules = () => app!.store('app.preferences').modules;
    expect(modules().triage).toBe(true);
    expect(modules().releases).toBe(true);
    // Every role's, so anyone can shape their Inbox.
    expect(modules().rules).toBe(true);
    // Not a product owner's: left as it was.
    expect(modules().playbooks).toBe(false);
    expect(app.store('app.undo').undoLabel).toBe('Turn on 3 features');

    await app.run('app.undo');
    expect(modules().triage).toBe(false);
    expect(modules().releases).toBe(false);
    expect(modules().rules).toBe(false);
  });
});
