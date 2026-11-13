// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../db/app-database';
import type { SecretName, Secrets } from '../../secrets';
import { createMcpClients } from '../clients';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const memorySecrets = (): Secrets => {
  const values = new Map<SecretName, string>();
  return {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
};

/** The app's clients, the account shown being whatever `shown.key` says. */
function setUp() {
  const userData = mkdtempSync(path.join(tmpdir(), 'relay-mcp-clients-'));
  made.push(userData);
  const shown = { key: 'work' as string | null };
  const secrets = memorySecrets();
  const clients = createMcpClients(
    openAppDatabase(userData).db,
    secrets,
    () => shown.key,
  );
  return { clients, shown, secrets };
}

describe('MCP clients, each account its own access', () => {
  it('starts read-only in the account shown and off in every other', () => {
    const { clients, shown } = setUp();
    const { client, token } = clients.add('claude-code', 'Claude Code');
    expect(client.access).toBe('read');
    expect(clients.accessIn(client.id, 'side')).toBe('off');

    shown.key = 'side';
    expect(clients.get(client.id)?.access).toBe('off');
    // Its token is the app's: it authenticates whichever account is shown.
    expect(clients.authenticate(token)?.id).toBe(client.id);
  });

  it('sets access in the account shown only, and off takes it away', () => {
    const { clients, shown } = setUp();
    const { client } = clients.add('claude-code', 'Claude Code');
    shown.key = 'side';
    clients.setAccess(client.id, 'read-write');
    expect(clients.accessIn(client.id, 'side')).toBe('read-write');
    expect(clients.accessIn(client.id, 'work')).toBe('read');

    clients.setAccess(client.id, 'off');
    expect(clients.accessIn(client.id, 'side')).toBe('off');
    expect(clients.accessIn(client.id, 'work')).toBe('read');
  });

  it('takes the clients an account’s database held, with their access there, once', () => {
    const { clients, secrets } = setUp();
    secrets.set('mcp.client.old', 'old-token');
    const legacy = {
      id: 'old',
      kind: 'claude-desktop',
      label: 'Claude',
      access: 'read-write',
      created_at: 1,
      last_used_at: 2,
      reported_name: 'claude-ai',
      reported_version: '1.0',
    };
    expect(clients.adopt([legacy], 'side')).toBe(1);
    expect(clients.accessIn('old', 'side')).toBe('read-write');
    expect(clients.accessIn('old', 'work')).toBe('off');
    expect(clients.authenticate('old-token')?.id).toBe('old');

    // The same client from another account's database: access there too.
    expect(clients.adopt([{ ...legacy, access: 'read' }], 'work')).toBe(1);
    expect(clients.accessIn('old', 'work')).toBe('read');
    expect(clients.adopt([legacy], 'side')).toBe(0);
  });

  it('forgets an account whose data is removed, keeping the client', () => {
    const { clients } = setUp();
    const { client } = clients.add('claude-code', 'Claude Code');
    clients.forgetAccount('work');
    expect(clients.get(client.id)?.access).toBe('off');
    expect(clients.list()).toHaveLength(1);
  });
});
