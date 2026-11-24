import { topics } from '../../shared/data/topics';
import type { JiraConnection } from '../../shared/jira-connection';
import { ATLASSIAN_API_TOKEN_URL } from '../../shared/jira-connection';
import { legacyOAuthGrant, newOAuthGrant, ownerKey } from '../accounts';
import type { AppContext } from '../core/context';
import { openDatabase } from '../db/database';
import { createReadCacheRepository } from '../db/read-cache';
import { createSettings } from '../db/settings';
import { onRequestPause } from '../jira/rate-limit';
import { apiTokenSecret, refreshTokenSecret, scopedSecret } from '../secrets';
import {
  createOAuthClient,
  createOAuthSession,
  createTokenClient,
  normalizeSiteUrl,
  oauthConfigured,
  JiraAuthError,
  startSignIn,
  toJiraAuthError,
  verifyApiToken,
  type JiraClient,
  type SignIn,
} from '../jira';
import {
  siteHost,
  type JiraAccount,
  type JiraSite,
} from '../../shared/jira-connection';
import { repositoriesOf } from '../db/repositories';

/** What other main-process modules (sync, MCP) use to reach Jira. */
export interface JiraService {
  /** The live client while connected, otherwise null. */
  client(): JiraClient | null;
  /**
   * Forgets the account's credentials and site setup, keeping its data
   * (`jira.disconnect` without choosing what the window shows next).
   */
  signOut(): void;
  /** Called as it signs out on purpose (Disconnect, Remove all data). */
  onSignOut?(listener: () => void): void;
}

/**
 * Which of the sites a browser approval reaches to sign in to. A folder that
 * had an account signs that one back in, and only that one: a sign-in that
 * doesn't reach it says so rather than signing in to another site. A new
 * folder (Add account) takes a site no account is signed in to yet, else the
 * first.
 */
export function chooseSignInSite<T extends JiraSite>(
  sites: T[],
  had: JiraSite | undefined,
  signedIn: (site: T) => boolean,
): T {
  if (had) {
    const same = sites.find((site) => site.url === had.url);
    if (same) return same;
    throw new JiraAuthError(
      'no-site',
      `This sign-in doesn’t reach ${had.name || siteHost(had.url, had.url)}. Sign in again and pick ${siteHost(had.url, had.url)} on Atlassian’s page.`,
    );
  }
  return sites.find((site) => !signedIn(site)) ?? sites[0];
}

/**
 * Owns the connection to Jira: the `jira.connection` store and every `jira.*`
 * command. Signs in through the browser (OAuth, through the token broker:
 * the refresh token in the OS secret store, rotated on every refresh), or
 * with the user's own Atlassian API token (also in the secret store). Site,
 * email, account and which of the two go to settings (`jira.auth`).
 */
export function registerJiraConnection(context: AppContext): JiraService {
  const { commands, stores, settings, secrets, windows, accounts } = context;
  let client: JiraClient | null = null;
  // Bumped on every attempt and on back/disconnect, so a slow check that
  // finishes late can't overwrite a newer state.
  let attempt = 0;

  const set = (state: JiraConnection) => stores.set('jira.connection', state);
  const start = (error?: string): JiraConnection => ({
    status: 'start',
    browser: oauthConfigured(),
    error,
  });

  // A refresh token refused later (revoked, or unused too long): the data
  // stays, every account on that grant is signed out, and the setup window
  // asks to connect again.
  const expired = (grant: string | null) => (error: JiraAuthError) => {
    // A refresh under way as its account closed: not this account's to end.
    if (context.scope.closed) return;
    console.warn(
      'Jira refused the refresh token:',
      error.cause ?? error.message,
    );
    attempt++;
    client = null;
    if (grant) {
      secrets.delete(refreshTokenSecret(grant));
      for (const entry of accounts.list())
        if (entry.grant === grant)
          accounts.describe(entry.key, { signedIn: false });
    }
    set(start('Your Jira sign-in expired. Connect again.'));
    windows.open('setup');
  };
  const oauthClient = (cloudId: string, refreshToken: string, grant: string) =>
    createOAuthClient(
      cloudId,
      createOAuthSession({
        refreshToken,
        onRefreshToken: (next) => secrets.set(refreshTokenSecret(grant), next),
        onExpired: expired(grant),
        closed: () => context.scope.closed,
      }),
    );

  // The grant an account signed in through the browser holds its token
  // under: its own, from its sign-in (accounts.ts › newOAuthGrant), or, for
  // one signed in before each sign-in had its own, its user's. That one
  // belongs to the account that took it first: another site of the same
  // user, never signed in on it, must sign in for a grant of its own
  // (null), or it would use a token Atlassian gave for another site.
  const grantOf = (owner: string, accountId: string): string | null => {
    const entries = accounts.list();
    const own = entries.find((entry) => entry.key === owner)?.grant;
    if (own) return own;
    const legacy = legacyOAuthGrant(accountId);
    const taken = entries.some(
      (entry) => entry.key !== owner && entry.grant === legacy,
    );
    return taken ? null : legacy;
  };

  // The registry's view of the open account (accounts.ts): what the
  // switcher shows of it, and whether its credentials are stored.
  const describe = (state: JiraConnection) => {
    const site = settings.get('jira.site');
    const account = settings.get('jira.account');
    if (!site || !account) return;
    const owner = ownerKey(site.url, account.id);
    accounts.claim(owner);
    const connected = state.status === 'connected';
    accounts.describe(owner, {
      site: { name: site.name, url: site.url },
      email: account.email ?? settings.get('jira.email'),
      signedIn: connected,
      ...(connected
        ? {
            grant: state.via === 'oauth' ? grantOf(owner, account.id) : null,
          }
        : {}),
    });
  };

  function initialState(): JiraConnection {
    const site = settings.get('jira.site');
    const account = settings.get('jira.account');
    if (!site || !account) return start();
    if (settings.get('jira.auth') === 'oauth') {
      const grant = grantOf(ownerKey(site.url, account.id), account.id);
      if (!grant) return start();
      const refreshToken = scopedSecret(
        secrets,
        refreshTokenSecret(grant),
        'jira.refreshToken',
      );
      if (!refreshToken || !site.cloudId) return start();
      client = oauthClient(site.cloudId, refreshToken, grant);
      return { status: 'connected', site, account, via: 'oauth' };
    }
    const email = settings.get('jira.email');
    const apiToken = scopedSecret(
      secrets,
      apiTokenSecret(ownerKey(site.url, account.id)),
      'jira.apiToken',
    );
    if (!email || !apiToken) return start();
    client = createTokenClient({ siteUrl: site.url, email, apiToken });
    // Accounts kept by earlier versions have no email: the one signed in with.
    return {
      status: 'connected',
      site,
      account: { ...account, email: account.email ?? email },
      via: 'token',
    };
  }

  const initial = initialState();
  // Jira's "wait" outlives a restart, a switch and signing in again.
  (client as JiraClient | null)?.pause?.restore(settings.get('jira.pause'));
  context.scope.add(
    onRequestPause(() => {
      const pause = client?.pause?.kept();
      if (pause) settings.set('jira.pause', pause);
    }),
  );
  const signOutListeners = new Set<() => void>();
  stores.define('jira.connection', initial);
  describe(initial);

  const draft = () => {
    const site = settings.get('jira.site');
    const email = settings.get('jira.email');
    return site || email
      ? { site: site?.url.replace('https://', '') ?? '', email: email ?? '' }
      : undefined;
  };

  commands.handle('jira.createToken', async (_params, origin) => {
    set({ status: 'token-entry', draft: draft() });
    await commands.run(
      'app.openExternal',
      { url: ATLASSIAN_API_TOKEN_URL },
      origin.window,
    );
  });

  commands.handle('jira.enterToken', () => {
    set({ status: 'token-entry', draft: draft() });
  });

  commands.handle('jira.reconnect', async (_params, origin) => {
    windows.open('setup');
    const now = stores.get('jira.connection');
    if (now.status !== 'connected') return;
    await commands.run(
      now.via === 'oauth' && oauthConfigured()
        ? 'jira.signIn'
        : 'jira.enterToken',
      undefined,
      origin.window,
    );
  });

  commands.handle('jira.backToStart', () => {
    attempt++;
    set(start());
  });

  /**
   * Signed in (either way): settings for this account, or, when another
   * account's data is open, its own folder, shown in its place
   * (docs/plans/multi-account.md › Switching). False when it switches.
   */
  const adopt = (
    found: { site: JiraSite; account: JiraAccount },
    via: { grant: string | null; email?: string },
    keep: (target: ReturnType<typeof createSettings>) => void,
  ) => {
    const owner = ownerKey(found.site.url, found.account.id);
    const where = accounts.prepare(owner);
    accounts.describe(owner, {
      site: { name: found.site.name, url: found.site.url },
      email: found.account.email ?? via.email,
      signedIn: true,
      grant: via.grant,
    });
    if (!where.here) {
      const other = openDatabase(where.dbFile);
      const otherSettings = createSettings(other);
      keep(otherSettings);
      otherSettings.set('jira.site', found.site);
      otherSettings.set('jira.account', found.account);
      other.close();
      // Signing in is the user's choice of account: the one shown keeps
      // what waits for Jira for next time, nothing asked (the setup window
      // has no dialog for it).
      void commands.run(
        'accounts.switchTo',
        {
          account: owner,
          waiting: 'queue',
        },
        null,
      );
      return false;
    }
    keep(settings);
    settings.set('jira.site', found.site);
    settings.set('jira.account', found.account);
    return true;
  };

  // Signed in: into the app, through any setup step that's needed.
  const connected = async (
    found: { site: JiraSite; account: JiraAccount; client: JiraClient },
    via: 'oauth' | 'token',
  ) => {
    client = found.client;
    client.pause?.restore(settings.get('jira.pause'));
    set({
      status: 'connected',
      site: found.site,
      account: found.account,
      via,
    });
    await commands.run('setup.afterConnect', undefined, null);
  };

  // The browser sign-in: Atlassian's consent page, then back on the
  // loopback callback, the code exchanged through the broker.
  let signIn: SignIn | null = null;
  const stopSignIn = () => {
    signIn?.cancel();
    signIn = null;
  };
  commands.handle('jira.signIn', async (_params, origin) => {
    stopSignIn();
    const current = ++attempt;
    if (!oauthConfigured()) {
      set(start('Browser sign-in isn’t set up in this build.'));
      return;
    }
    // Whose the tokens are is known once Atlassian names the account: a
    // token rotated before that waits for it.
    let grant: string | null = null;
    let rotated: string | null = null;
    try {
      signIn = await startSignIn({
        onApproved: () => {
          if (current === attempt) set({ status: 'verifying' });
        },
        onRefreshToken: (next) => {
          if (grant) secrets.set(refreshTokenSecret(grant), next);
          else rotated = next;
        },
        onExpired: (error) => expired(grant)(error),
        closed: () => context.scope.closed,
        pickSite: (sites) =>
          chooseSignInSite(sites, settings.get('jira.site'), (site) =>
            accounts
              .list()
              .some((entry) => entry.signedIn && entry.site?.url === site.url),
          ),
      });
      set({ status: 'browser' });
      await commands.run(
        'app.openExternal',
        { url: signIn.url },
        origin.window,
      );
      const result = await signIn.result;
      signIn = null;
      if (current !== attempt) return;
      // A grant of its own: never the token another sign-in's accounts use.
      grant = newOAuthGrant(result.account.id);
      secrets.set(refreshTokenSecret(grant), rotated ?? result.refreshToken);
      if (
        !adopt(result, { grant }, (target) => {
          target.set('jira.auth', 'oauth');
          target.delete('jira.email');
        })
      )
        return;
      // The client from sign-in keeps refreshing; later launches start
      // from the saved refresh token (oauthClient).
      await connected(result, 'oauth');
    } catch (thrown) {
      signIn = null;
      if (current !== attempt) return;
      const error = toJiraAuthError(thrown);
      set(start(error.code === 'cancelled' ? undefined : error.message));
    }
  });
  commands.handle('jira.reopenBrowser', async (_params, origin) => {
    if (signIn)
      await commands.run(
        'app.openExternal',
        { url: signIn.url },
        origin.window,
      );
  });
  commands.handle('jira.cancelSignIn', () => {
    attempt++;
    stopSignIn();
    set(start());
  });

  commands.handle(
    'jira.connectWithToken',
    async ({ site, email, apiToken }) => {
      const entered = { site: site.trim(), email: email.trim() };
      const siteUrl = normalizeSiteUrl(entered.site);
      if (!siteUrl || !entered.email || !apiToken.trim()) {
        set({
          status: 'token-entry',
          draft: entered,
          error: siteUrl
            ? 'Enter your email and API token.'
            : 'Enter your Atlassian site, like your-team.atlassian.net.',
        });
        return;
      }

      const current = ++attempt;
      set({ status: 'verifying' });
      try {
        const result = await verifyApiToken({
          siteUrl,
          email: entered.email,
          apiToken: apiToken.trim(),
        });
        if (current !== attempt) return;

        secrets.set(
          apiTokenSecret(ownerKey(result.site.url, result.account.id)),
          apiToken.trim(),
        );
        if (
          !adopt(result, { grant: null, email: entered.email }, (target) => {
            target.set('jira.auth', 'token');
            target.set('jira.email', entered.email);
          })
        )
          return;
        await connected(result, 'token');
      } catch (thrown) {
        if (current !== attempt) return;
        set({
          status: 'token-entry',
          draft: entered,
          error: toJiraAuthError(thrown).message,
        });
      }
    },
  );

  const signOut = () => {
    attempt++;
    stopSignIn();
    client = null;
    const site = settings.get('jira.site');
    const account = settings.get('jira.account');
    if (site && account) {
      const owner = ownerKey(site.url, account.id);
      secrets.delete(apiTokenSecret(owner));
      // A grant's token goes with the last account signed in on it.
      const grant = grantOf(owner, account.id);
      const sharing =
        !grant ||
        accounts
          .list()
          .some(
            (entry) =>
              entry.key !== owner && entry.signedIn && entry.grant === grant,
          );
      if (grant && !sharing) secrets.delete(refreshTokenSecret(grant));
      accounts.describe(owner, { signedIn: false, grant: null });
    }
    // Kept under one name before accounts had their own.
    secrets.delete('jira.apiToken');
    secrets.delete('jira.refreshToken');
    settings.delete('jira.account');
    settings.delete('jira.auth');
    // What was kept of the site's setup: another site has its own.
    for (const kept of [
      'jira.fields',
      'jira.offScreen',
      'jira.projects',
      'jira.priorities',
      'jira.linkTypes',
      'jira.issueTypes',
      'jira.sprints',
      'jira.versions',
      'jira.releasedVersions',
      'setup.skipped',
    ] as const)
      settings.delete(kept);
    // So what was read of it no longer holds. The issues stay, and stay fresh.
    createReadCacheRepository(context.db).clearSetup();
    const syncState = repositoriesOf(context.db).syncState;
    for (const topic of [
      topics.settings(),
      topics.releases(),
      topics.statuses(),
    ])
      syncState.forget(topic);
    for (const listener of signOutListeners) listener();
    // Site and email stay as the form's defaults for reconnecting.
    set(start());
  };

  commands.handle('jira.disconnect', (_params, origin) => {
    signOut();
    // Another account still signed in takes the window; its data stays.
    const next = accounts
      .list()
      .find((entry) => entry.signedIn && entry.key !== accounts.shown());
    if (next) {
      // Signed out: its changes wait for it to sign in again.
      void commands.run(
        'accounts.switchTo',
        {
          account: next.key,
          waiting: 'queue',
        },
        origin.window,
      );
      return;
    }
    windows.open('setup');
    windows.close('main');
  });

  // Its account closed: no client for late work, no sign-in waiting.
  context.scope.add(() => {
    attempt++;
    stopSignIn();
    client = null;
  });

  return {
    client: () => client,
    signOut,
    onSignOut: (listener) => void signOutListeners.add(listener),
  };
}
