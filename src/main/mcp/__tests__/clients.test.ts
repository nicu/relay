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

const memorySecrets = () => {
  const values = new Map<SecretName, string>();
  const secrets: Secrets = {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
  return Object.assign(secrets, { names: () => [...values.keys()].sort() });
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

describe('MCP clients, each bound to one account', () => {
  it('carries its own level, Off included', () => {
    const { clients } = setUp();
    const { client } = clients.add('claude-code', 'Claude Code');
    clients.setAccess(client.id, 'off');
    expect(clients.get(client.id)?.access).toBe('off');
    clients.setAccess(client.id, 'read-write');
    expect(clients.get(client.id)?.access).toBe('read-write');
  });

  it('lowers only that account’s writing clients to read when migrating a server level', () => {
    const { clients, shown } = setUp();
    const writer = clients.add('claude-code', 'Writer').client;
    const off = clients.add('cursor', 'Off').client;
    clients.setAccess(writer.id, 'read-write');
    clients.setAccess(off.id, 'off');
    shown.key = 'side';
    const other = clients.add('codex', 'Other').client;
    clients.setAccess(other.id, 'read-write');

    expect(clients.capToRead('work')).toBe(1);
    expect(clients.get(writer.id)?.access).toBe('read');
    // Never widened: an off client stays off.
    expect(clients.get(off.id)?.access).toBe('off');
    expect(clients.get(other.id)?.access).toBe('read-write');
  });

  it('binds a new client to the account shown, read-only, and lists each account’s own', () => {
    const { clients, shown } = setUp();
    const { client, token } = clients.add('claude-code', 'Claude Code');
    expect(client).toMatchObject({ account: 'work', access: 'read' });

    // The same app added in another account is another client, its own token.
    shown.key = 'side';
    expect(clients.list()).toEqual([]);
    const other = clients.add('claude-code', 'Claude Code');
    expect(other.client.account).toBe('side');
    expect(other.token).not.toBe(token);
    expect(clients.list().map((each) => each.id)).toEqual([other.client.id]);

    // A token names its client, whichever account is shown.
    expect(clients.authenticate(token)).toMatchObject({ account: 'work' });
  });

  it('refuses to add a client while no account is open', () => {
    const { clients, shown } = setUp();
    shown.key = null;
    expect(() => clients.add('claude-code', 'Claude Code')).toThrow();
  });

  it('takes the clients an account’s database held, as that account’s, once', () => {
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
    expect(clients.get('old')).toMatchObject({
      account: 'side',
      access: 'read-write',
      label: 'Claude',
    });
    expect(clients.authenticate('old-token')?.id).toBe('old');
    expect(clients.adopt([legacy], 'work')).toBe(0);
    expect(clients.get('old')?.account).toBe('side');
  });

  it('removes an account’s clients and their tokens, and keeps the others’', () => {
    const { clients, shown, secrets } = setUp();
    const work = clients.add('claude-code', 'Claude Code');
    shown.key = 'side';
    const side = clients.add('cursor', 'Cursor');

    clients.removeAccount('work');

    expect(clients.get(work.client.id)).toBeUndefined();
    expect(clients.authenticate(work.token)).toBeNull();
    expect(clients.get(side.client.id)).toBeDefined();
    expect(secrets.names()).toEqual([`mcp.client.${side.client.id}`]);
  });
});
