import type { JiraConnection } from '../../shared/jira-connection';
import { ATLASSIAN_API_TOKEN_URL } from '../../shared/jira-connection';
import type { AppContext } from '../core/context';
import {
  createTokenClient,
  fetchConnectionSummary,
  normalizeSiteUrl,
  toJiraAuthError,
  verifyApiToken,
  type JiraClient,
} from '../jira';

/** What other main-process modules (sync, MCP) use to reach Jira. */
export interface JiraService {
  /** The live client while connected, otherwise null. */
  client(): JiraClient | null;
}

/** Whose Jira data is stored: site and account, or null when signed out. */
const ownerOf = (connection: JiraConnection) =>
  connection.status === 'connected'
    ? `${connection.site.url} ${connection.account.id}`
    : null;

/**
 * Runs `forget` when the stored Jira data stops being the user's: on sign
 * out (back to the start screen) or when another account or site connects.
 * Entering a new token for the same account passes through `token-entry`
 * and `verifying`; that keeps everything, so a reconnect never loses Needs
 * me, read marks or history. Every feature holding Jira data uses this one
 * rule, so they forget together.
 */
export function onJiraOwnerChange(
  stores: AppContext['stores'],
  forget: () => void,
) {
  let owner = ownerOf(stores.get('jira.connection'));
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const connection = value as JiraConnection;
    if (connection.status === 'start') {
      if (owner) forget();
      owner = null;
    } else if (connection.status === 'connected') {
      const next = ownerOf(connection);
      if (owner && next !== owner) forget();
      owner = next;
    }
  });
}

/**
 * Owns the connection to Jira: the `jira.connection` store and every `jira.*`
 * command. Authenticates with the user's own Atlassian API token, kept in the
 * OS secret store; site, email and account go to settings.
 */
export function registerJiraConnection(context: AppContext): JiraService {
  const { commands, stores, settings, secrets, windows } = context;
  let client: JiraClient | null = null;
  // Bumped on every attempt and on back/disconnect, so a slow check that
  // finishes late can't overwrite a newer state.
  let attempt = 0;

  const set = (state: JiraConnection) => stores.set('jira.connection', state);

  function initialState(): JiraConnection {
    const site = settings.get('jira.site');
    const account = settings.get('jira.account');
    const email = settings.get('jira.email');
    const apiToken = secrets.get('jira.apiToken');
    if (!site || !account || !email || !apiToken) return { status: 'start' };
    client = createTokenClient({ siteUrl: site.url, email, apiToken });
    return { status: 'connected', site, account };
  }

  stores.define('jira.connection', initialState());

  const draft = () => {
    const site = settings.get('jira.site');
    const email = settings.get('jira.email');
    return site || email
      ? { site: site?.url.replace('https://', '') ?? '', email: email ?? '' }
      : undefined;
  };

  commands.handle('jira.createToken', async () => {
    set({ status: 'token-entry', draft: draft() });
    await commands.run('app.openExternal', { url: ATLASSIAN_API_TOKEN_URL });
  });

  commands.handle('jira.enterToken', () => {
    set({ status: 'token-entry', draft: draft() });
  });

  commands.handle('jira.backToStart', () => {
    attempt++;
    set({ status: 'start' });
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
            : 'Enter your Jira site, like your-team.atlassian.net.',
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

        secrets.set('jira.apiToken', apiToken.trim());
        settings.set('jira.email', entered.email);
        settings.set('jira.site', result.site);
        settings.set('jira.account', result.account);
        client = result.client;

        const connected: JiraConnection = {
          status: 'connected',
          site: result.site,
          account: result.account,
        };
        set(connected);
        try {
          const summary = await fetchConnectionSummary(result.client);
          if (current === attempt) set({ ...connected, summary });
        } catch {
          // The summary is informational; the connection itself succeeded.
        }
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

  commands.handle('jira.disconnect', () => {
    attempt++;
    client = null;
    secrets.delete('jira.apiToken');
    settings.delete('jira.account');
    // Site and email stay as the form's defaults for reconnecting.
    set({ status: 'start' });
    windows.open('setup');
    windows.close('main');
  });

  return { client: () => client };
}
