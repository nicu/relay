// Mail (docs/plans/email.md): one Gmail account, read-only by its
// credential (`gmail.readonly`). `mail.signIn` signs in through the system
// browser (mail/gmail/oauth.ts) and keeps the refresh token in the
// keychain, the rest as preference `mail`; GmailSync (mail/gmail/sync.ts)
// reads it while the app runs, on the Poller's times (mail/poll.ts);
// `mail.disconnect` revokes the sign-in and forgets everything. Store
// `mail.status` says how it goes; the `mail` topic tells windows when
// threads change. Intake rules are decided again whenever the rules change.
//
// The analyzer (docs/plans/text-analysis.md) plugs in through the service
// this returns: `onMailStored` after each picked message's body is stored,
// `onMailDropped` when messages lose it.

import { randomUUID } from 'node:crypto';
import { app, BrowserWindow, powerMonitor, shell } from 'electron';
import { topics } from '../../shared/data/topics';
import {
  appleMailUrl,
  DEFAULT_MAIL_SETTINGS,
  gmailUrl,
  NO_MAIL_STATUS,
  normalizeMailSettings,
  type MailSettings,
  type MailStatus,
} from '../../shared/mail';
import type { AppContext } from '../core/context';
import { createMailRepository, type MailRepository } from '../db/mail';
import type { RulesRepository } from '../db/rules';
import { MailCore, type MailStoredInfo } from '../mail/core';
import { createGmailApi, type GmailApi } from '../mail/gmail/api';
import {
  domainRefusal,
  googleClient,
  GoogleSignInExpired,
  refreshAccess,
  revokeToken,
  startGoogleSignIn,
  type GoogleClient,
  type GoogleSignIn,
} from '../mail/gmail/oauth';
import { GmailSync } from '../mail/gmail/sync';
import { createTokenSession, type AccessToken } from '../oauth/token-session';
import { hostOf } from '../analysis/vocabulary';
import { intakeRules } from '../rules/intake';
import type { SyncEngine } from '../sync/engine';

/** Runs after a picked message's body is stored (the analyzer's seam). */
export type MailStoredHook = (messageId: string, info: MailStoredInfo) => void;
/** Runs when messages lose their body: drop what was made from them. */
export type MailDroppedHook = (messageIds: string[]) => void;

export interface MailService {
  /**
   * Calls `hook` after each picked message's body is stored, with whether
   * it came from the first connect's read of the days back (which never
   * proposes or notifies). Returns the unsubscribe.
   */
  onMailStored(hook: MailStoredHook): () => void;
  /**
   * Calls `hook` with the messages that lost their body: gone from the
   * server, no longer picked, or everything on Disconnect.
   */
  onMailDropped(hook: MailDroppedHook): () => void;
  /** The mail tables, for the analyzer's roll-ups and links. */
  repository: MailRepository;
}

const SIGN_IN_AGAIN = 'Sign in to Gmail again';
const NO_CLIENT =
  'Gmail sign-in isn’t set up: an admin of your Google Workspace has to create Relay’s OAuth client first (docs/plans/email.md › Gmail setup).';

export function registerMail(
  context: AppContext,
  deps: { rules: RulesRepository; sync: SyncEngine },
): MailService {
  const { commands, stores, secrets, db } = context;
  const repo = createMailRepository(db);
  const storedHooks = new Set<MailStoredHook>();
  const droppedHooks = new Set<MailDroppedHook>();

  const mailSettings = () => stores.get('app.preferences').mail;
  const saveSettings = (value: MailSettings) =>
    commands.run('settings.set', { key: 'mail', value }, null);
  const clientOf = () => googleClient();

  const initial = repo.account();
  stores.define('mail.status', {
    ...NO_MAIL_STATUS,
    client: clientOf().source,
    ...(initial
      ? {
          account: initial.address,
          folders: repo.folderStatus(initial.id),
          ...(secrets.get('mail.refreshToken')
            ? {}
            : { signInAgain: true, error: SIGN_IN_AGAIN }),
        }
      : {}),
  });
  const update = (change: Partial<MailStatus>) =>
    stores.set('mail.status', { ...stores.get('mail.status'), ...change });

  // The access token lives here only, in memory; the refresh token in the
  // keychain. One session for the client that signed in.
  let session: { client: GoogleClient; api: GmailApi } | null = null;
  const sessionFor = (
    client: GoogleClient,
    refreshToken: string,
    current?: AccessToken,
  ) => {
    const tokens = createTokenSession({
      ...(current ? { current } : {}),
      refresh: async () => {
        const next = await refreshAccess({ client, refreshToken });
        // Google doesn't rotate it today; kept if it ever does.
        if (next.refreshToken)
          secrets.set('mail.refreshToken', next.refreshToken);
        return next;
      },
    });
    return {
      client,
      api: createGmailApi({ session: tokens, log: context.log }),
    };
  };
  const api = (): GmailApi | null => {
    const { client } = clientOf();
    const refreshToken = secrets.get('mail.refreshToken');
    if (!client || !refreshToken || !repo.account()) return null;
    if (session?.client.id !== client.id)
      session = sessionFor(client, refreshToken);
    return session.api;
  };

  const changed = () => deps.sync.changed([topics.mail()]);
  const dropped = (ids: string[]) => {
    for (const hook of droppedHooks) hook(ids);
  };

  const core = new MailCore({
    db,
    repo,
    rules: () => intakeRules(deps.rules.list()),
    jiraHost: () => hostOf(context.settings.get('jira.site')?.url),
    log: context.log,
    changed,
    stored: (id, info) => {
      for (const hook of storedHooks) hook(id, info);
    },
    dropped,
  });

  const mail = new GmailSync({
    db,
    repo,
    core,
    log: context.log,
    setup: () => {
      const account = repo.account();
      return account ? { account, settings: mailSettings() } : null;
    },
    api,
    status: update,
    focused: () => BrowserWindow.getFocusedWindow() !== null,
    // The refresh token is dead: it goes; everything stored stays.
    expired: () => {
      session = null;
      secrets.delete('mail.refreshToken');
      update({
        connected: false,
        syncing: false,
        signInAgain: true,
        error: SIGN_IN_AGAIN,
      });
    },
  });

  /** Everything mail stored here, and the tokens. */
  const forget = async () => {
    await mail.stop();
    const ids = repo.bodyIds();
    if (ids.length > 0) dropped(ids);
    repo.clear();
    secrets.delete('mail.refreshToken');
    session = null;
    stores.set('mail.status', { ...NO_MAIL_STATUS, client: clientOf().source });
    changed();
  };

  // The browser sign-in: Google's consent page, then back on a loopback
  // port, the code exchanged with its PKCE verifier.
  let signIn: GoogleSignIn | null = null;
  let attempt = 0;
  const stopSignIn = () => {
    signIn?.cancel();
    signIn = null;
  };

  commands.handle('mail.signIn', async (params) => {
    const { client, domain } = clientOf();
    if (!client) throw new Error(NO_CLIENT);
    stopSignIn();
    const current = ++attempt;
    update({ signingIn: true, error: undefined });
    try {
      const existing = repo.account();
      signIn = await startGoogleSignIn({
        client,
        ...(existing ? { loginHint: existing.address } : {}),
        ...(domain ? { domain } : {}),
      });
      await commands.run('app.openExternal', { url: signIn.url });
      const tokens = await signIn.result;
      signIn = null;
      if (current !== attempt) return;
      const fresh = sessionFor(client, tokens.refreshToken, tokens);
      const profile = await fresh.api.profile();
      const address = profile.emailAddress.trim().toLowerCase();
      const refusal = domainRefusal(address, domain);
      if (refusal) {
        await revokeToken(tokens.refreshToken);
        throw new Error(refusal);
      }
      const same = existing?.address === address;
      // Another mailbox: what it left goes first.
      if (existing && !same) {
        const old = secrets.get('mail.refreshToken');
        if (old) await revokeToken(old);
        await forget();
      } else {
        await mail.stop();
      }
      secrets.set('mail.refreshToken', tokens.refreshToken);
      session = fresh;
      repo.putAccount({
        id: same ? existing.id : randomUUID(),
        address,
        createdAt: same ? existing.createdAt : Date.now(),
        backfilledAt: same ? existing.backfilledAt : null,
        historyId: same ? existing.historyId : null,
      });
      await saveSettings(
        normalizeMailSettings({
          ...mailSettings(),
          account: address,
          ...(params?.backfillDays
            ? { backfillDays: params.backfillDays }
            : {}),
        }),
      );
      update({
        account: address,
        error: undefined,
        signingIn: false,
        signInAgain: false,
        folders: repo.folderStatus(repo.account()?.id ?? ''),
      });
      mail.start();
    } catch (thrown) {
      signIn = null;
      if (current !== attempt) return;
      const message =
        thrown instanceof GoogleSignInExpired
          ? 'Google refused the sign-in. Try again.'
          : thrown instanceof Error
            ? thrown.message
            : String(thrown);
      const cancelled = message === 'Sign-in was cancelled.';
      update({ signingIn: false, error: cancelled ? undefined : message });
      if (!cancelled) throw new Error(message);
    }
  });

  commands.handle('mail.cancelSignIn', () => {
    attempt++;
    stopSignIn();
    update({ signingIn: false });
  });

  commands.handle('mail.disconnect', async () => {
    await mail.stop();
    // Revoked first, so the grant is gone at Google too; offline, the
    // local copy still goes and the grant expires unused.
    const token = secrets.get('mail.refreshToken');
    if (token && !(await revokeToken(token))) {
      console.warn('[mail] couldn’t reach Google to revoke the sign-in');
    }
    await forget();
    await saveSettings(DEFAULT_MAIL_SETTINGS);
  });

  commands.handle('mail.sync', () => mail.syncNow());

  // Where the user reads it: Gmail through the usual link check, Apple Mail
  // by its own scheme (macOS; a Message-ID only, nothing else in the URL).
  commands.handle('mail.openElsewhere', async ({ threadId, app: where }) => {
    const account = repo.account();
    const origin = repo.threadOrigin(threadId);
    if (!account || !origin) return;
    if (where === 'gmail') {
      const url = gmailUrl(account.address, {
        threadId: origin.providerId,
        messageId: origin.messageId,
      });
      if (url) await commands.run('app.openExternal', { url });
      return;
    }
    if (process.platform !== 'darwin' || !origin.messageId) return;
    try {
      await shell.openExternal(appleMailUrl(origin.messageId));
    } catch {
      // Apple Mail doesn't have it: nothing to open.
    }
  });

  // Saving them reads them again (below): roles come from the settings.
  commands.handle('mail.setFolders', async ({ folders }) => {
    await saveSettings(
      normalizeMailSettings({ ...mailSettings(), labels: folders }),
    );
  });

  commands.handle('mail.setBackfillDays', async ({ days }) => {
    await saveSettings(
      normalizeMailSettings({ ...mailSettings(), backfillDays: days }),
    );
  });

  commands.handle('mail.listFolders', () => mail.serverFolders());

  // Rules changed (saved, toggled, imported…): intake decides again.
  deps.sync.onChanged((changedTopics) => {
    if (changedTopics.includes(topics.rules())) void mail.rulesChanged();
  });
  // Labels changed (mail.setFolders, Settings › Reset): read them again.
  let labels = JSON.stringify(mailSettings().labels);
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = JSON.stringify(mailSettings().labels);
    if (next === labels) return;
    labels = next;
    void mail.syncNow();
  });
  // Back online, or awake: read now rather than at the next interval.
  deps.sync.onOnline(() => mail.retryNow());
  powerMonitor.on('resume', () => mail.retryNow());
  // Every 2 minutes with a window in front, every 5 without.
  app.on('browser-window-focus', () => mail.focusChanged());
  app.on('browser-window-blur', () => mail.focusChanged());

  if (repo.account() && api()) {
    mail.start();
    // Stored mail is decided again once (core.decidedWith starts empty):
    // what intake no longer reads, the Jira site's own mail, lets go.
    void mail.rulesChanged();
  }

  return {
    onMailStored(hook) {
      storedHooks.add(hook);
      return () => {
        storedHooks.delete(hook);
      };
    },
    onMailDropped(hook) {
      droppedHooks.add(hook);
      return () => {
        droppedHooks.delete(hook);
      };
    },
    repository: repo,
  };
}
