// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createScope } from '../../account/scope';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { legacyOAuthGrant, openAccounts, ownerKey } from '../../accounts';
import { CommandBus } from '../../core/commands';
import { testDatabase } from '../../../test/db';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import type { SecretName, Secrets } from '../../secrets';
import { registerJiraConnection } from '../jira-connection';

vi.mock('electron', () => ({
  app: { exit: () => undefined, on: () => undefined },
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

const site = { name: 'Northwind', url: 'https://northwind.atlassian.net' };
const account = { id: 'acc-1', name: 'Ana', email: 'ana@northwind.test' };
const owner = ownerKey(site.url, account.id);

// A browser sign-in, when a test gives one (`browser.signIn`).
const browser = vi.hoisted(() => ({
  signIn: null as null | {
    /** What the approval reaches, in Atlassian's order. */
    sites: { name: string; url: string; cloudId: string }[];
    account: { id: string; name: string; email: string };
    refreshToken: string;
  },
}));

vi.mock('../../jira', () => ({
  oauthConfigured: () => browser.signIn !== null,
  createTokenClient: () => ({}),
  createOAuthClient: () => ({}),
  createOAuthSession: () => ({}),
  normalizeSiteUrl: (entered: string) => `https://${entered}`,
  verifyApiToken: async () => ({ site, account, client: {} }),
  toJiraAuthError: (thrown: unknown) => thrown,
  JiraAuthError: class extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  startSignIn: async (options: { pickSite?: <T>(sites: T[]) => T }) => {
    const given = browser.signIn;
    if (!given) throw new Error('No browser sign-in in this test.');
    const result = (async () => {
      const site = options.pickSite
        ? options.pickSite(given.sites)
        : given.sites[0];
      return { ...given, site, client: {} };
    })();
    result.catch(() => undefined);
    return {
      url: 'https://auth.example/authorize',
      result,
      cancel: () => undefined,
    };
  },
}));

const made: string[] = [];
afterEach(() => {
  browser.signIn = null;
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function memorySecrets(initial: [SecretName, string][] = []): Secrets & {
  names(): string[];
} {
  const values = new Map(initial);
  return {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
    names: () => [...values.keys()].sort(),
  };
}

/** The connection feature on a fresh userData, with stored settings. */
function setUp(
  options: {
    secrets?: [SecretName, string][];
    settings?: Record<string, unknown>;
    /** Another folder's registry to open on (two accounts in one userData). */
    accounts?: ReturnType<typeof openAccounts>;
  } = {},
) {
  const userData = mkdtempSync(path.join(tmpdir(), 'relay-credentials-'));
  made.push(userData);
  const accounts = options.accounts ?? openAccounts(userData);
  const stored = new Map(Object.entries(options.settings ?? {}));
  const secrets = memorySecrets(options.secrets);
  const commands = new CommandBus();
  commands.handle('setup.afterConnect', () => undefined);
  commands.handle('app.openExternal', () => undefined);
  const switched: string[] = [];
  commands.handle('accounts.switchTo', ({ account }) => {
    if (account) switched.push(account);
    return undefined;
  });
  const stores = new StoreHub();
  registerJiraConnection({
    commands,
    stores,
    settings: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: unknown) => void stored.set(key, value),
      delete: (key: string) => void stored.delete(key),
    },
    secrets,
    db: testDatabase(),
    accounts,
    windows: { open: () => undefined, close: () => undefined },
    scope: createScope(),
  } as unknown as AppContext);
  return { accounts, secrets, commands, stores, stored, switched };
}

describe('Jira credentials per account', () => {
  it('keeps an API token under its account’s name, and the registry says who signed in', async () => {
    const { accounts, secrets, commands, stores } = setUp();

    await commands.run(
      'jira.connectWithToken',
      {
        site: 'northwind.atlassian.net',
        email: account.email,
        apiToken: 't-1',
      },
      null,
    );

    expect(stores.get('jira.connection').status).toBe('connected');
    expect(secrets.get(`jira.apiToken@${owner}`)).toBe('t-1');
    expect(secrets.get('jira.apiToken')).toBeNull();
    expect(accounts.list()).toEqual([
      expect.objectContaining({
        key: owner,
        site,
        email: account.email,
        signedIn: true,
      }),
    ]);
  });

  it('moves a token stored before accounts had their own to whoever is signed in', () => {
    const { secrets, stores, accounts } = setUp({
      secrets: [['jira.apiToken', 'legacy']],
      settings: {
        'jira.site': site,
        'jira.account': account,
        'jira.auth': 'token',
        'jira.email': account.email,
      },
    });

    expect(stores.get('jira.connection').status).toBe('connected');
    expect(secrets.names()).toEqual([`jira.apiToken@${owner}`]);
    expect(accounts.list()[0]).toMatchObject({ key: owner, signedIn: true });
  });

  it('signing out deletes only that account’s token and keeps it in the registry, signed out', async () => {
    const other = 'https://acme.atlassian.net acc-2';
    const { secrets, commands, accounts } = setUp({
      secrets: [
        [`jira.apiToken@${owner}`, 't-1'],
        [`jira.apiToken@${other}`, 't-2'],
      ],
      settings: {
        'jira.site': site,
        'jira.account': account,
        'jira.auth': 'token',
        'jira.email': account.email,
      },
    });

    await commands.run('jira.disconnect', undefined, null);

    expect(secrets.names()).toEqual([`jira.apiToken@${other}`]);
    expect(accounts.list()[0]).toMatchObject({ key: owner, signedIn: false });
  });

  it('keeps an OAuth grant’s token while another account signed in on it', async () => {
    const grant = legacyOAuthGrant(account.id);
    const sibling = ownerKey('https://acme.atlassian.net', account.id);
    const { secrets, commands, accounts } = setUp({
      secrets: [[`jira.refreshToken@${grant}`, 'r-1']],
      settings: {
        'jira.site': { ...site, cloudId: 'cloud-1' },
        'jira.account': account,
        'jira.auth': 'oauth',
      },
    });
    // The sibling site, signed in on the same Atlassian user.
    accounts.prepare(sibling);
    accounts.describe(sibling, { signedIn: true, grant });
    expect(accounts.list()[0]).toMatchObject({ key: owner, grant });

    await commands.run('jira.disconnect', undefined, null);
    expect(secrets.get(`jira.refreshToken@${grant}`)).toBe('r-1');

    accounts.describe(sibling, { signedIn: false });
    accounts.describe(owner, { signedIn: true, grant });
    // Signing out the last one on the grant takes its token.
    const again = setUp({
      secrets: [[`jira.refreshToken@${grant}`, 'r-1']],
      settings: {
        'jira.site': { ...site, cloudId: 'cloud-1' },
        'jira.account': account,
        'jira.auth': 'oauth',
      },
    });
    await again.commands.run('jira.disconnect', undefined, null);
    expect(again.secrets.names()).toEqual([]);
  });

  it('gives each browser sign-in its own grant, so a second site never takes the first’s token', async () => {
    // Northwind, signed in through the browser before each sign-in had its
    // own grant: its token is under its user's. Add account opens an empty
    // folder, so this one holds no account yet.
    const legacy = legacyOAuthGrant(account.id);
    const { accounts, secrets, commands, switched } = setUp({
      secrets: [[`jira.refreshToken@${legacy}`, 'r-northwind']],
    });
    accounts.prepare(owner);
    accounts.describe(owner, { signedIn: true, grant: legacy, site });

    // Add account: the same Atlassian user approves Acme in the browser.
    const acme = {
      name: 'Acme',
      url: 'https://acme.atlassian.net',
      cloudId: 'cloud-2',
    };
    // Northwind first: Add account takes the site not signed in yet.
    browser.signIn = {
      sites: [{ ...site, cloudId: 'cloud-1' }, acme],
      account,
      refreshToken: 'r-acme',
    };
    await commands.run('jira.signIn', undefined, null);

    const acmeOwner = ownerKey(acme.url, account.id);
    expect(switched).toEqual([acmeOwner]);
    const acmeGrant = accounts
      .list()
      .find((entry) => entry.key === acmeOwner)?.grant;
    expect(acmeGrant).toMatch(new RegExp(`^oauth:${account.id}:`));
    expect(acmeGrant).not.toBe(legacy);
    // Northwind keeps its grant and its token; Acme has its own.
    expect(accounts.list().find((entry) => entry.key === owner)?.grant).toBe(
      legacy,
    );
    expect(secrets.get(`jira.refreshToken@${legacy}`)).toBe('r-northwind');
    expect(secrets.get(`jira.refreshToken@${acmeGrant}` as SecretName)).toBe(
      'r-acme',
    );
  });

  it('signs a signed-out account back in to its own site, even when the approval reaches another first', async () => {
    const { accounts, secrets, commands, stores, switched } = setUp({
      settings: { 'jira.site': { ...site, cloudId: 'cloud-1' } },
    });
    const acme = {
      name: 'Acme',
      url: 'https://acme.atlassian.net',
      cloudId: 'cloud-2',
    };
    browser.signIn = {
      sites: [acme, { ...site, cloudId: 'cloud-1' }],
      account,
      refreshToken: 'r-northwind',
    };
    await commands.run('jira.signIn', undefined, null);

    expect(switched).toEqual([]);
    expect(stores.get('jira.connection')).toMatchObject({
      status: 'connected',
      site: { url: site.url },
    });
    const grant = accounts.list().find((entry) => entry.key === owner)?.grant;
    expect(secrets.get(`jira.refreshToken@${grant}` as SecretName)).toBe(
      'r-northwind',
    );
  });

  it('says so when the approval doesn’t reach the account’s own site', async () => {
    const { commands, stores, switched } = setUp({
      settings: { 'jira.site': { ...site, cloudId: 'cloud-1' } },
    });
    browser.signIn = {
      sites: [
        { name: 'Acme', url: 'https://acme.atlassian.net', cloudId: 'cloud-2' },
      ],
      account,
      refreshToken: 'r-acme',
    };
    await commands.run('jira.signIn', undefined, null);

    expect(switched).toEqual([]);
    const state = stores.get('jira.connection');
    expect(state.status).toBe('start');
    expect(state.status === 'start' && state.error).toMatch(
      /doesn’t reach Northwind/,
    );
  });

  it('leaves the old shared grant to the account that took it: another site of the same user signs in for its own', async () => {
    const legacy = legacyOAuthGrant(account.id);
    // Acme took the user-keyed grant before each sign-in had its own.
    const acmeOwner = ownerKey('https://acme.atlassian.net', account.id);
    const userData = setUp({
      secrets: [[`jira.refreshToken@${legacy}`, 'r-acme']],
    });
    userData.accounts.prepare(acmeOwner);
    userData.accounts.describe(acmeOwner, { signedIn: true, grant: legacy });

    // Northwind, same user, opens on the same registry: it isn't signed in
    // on that grant, so it doesn't take Acme's token.
    const northwind = setUp({
      secrets: [[`jira.refreshToken@${legacy}`, 'r-acme']],
      settings: {
        'jira.site': { ...site, cloudId: 'cloud-1' },
        'jira.account': account,
        'jira.auth': 'oauth',
      },
      accounts: userData.accounts,
    });
    expect(northwind.stores.get('jira.connection').status).toBe('start');
    expect(northwind.secrets.get(`jira.refreshToken@${legacy}`)).toBe('r-acme');
  });
});
