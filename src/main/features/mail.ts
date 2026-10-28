// Mail (docs/plans/email.md): one IMAP account, read-only. The account is
// tested and saved by `mail.connect` (the app password in the keychain, the
// rest as preference `mail`), read by MailSync (mail/sync.ts) while the app
// runs, and wholly forgotten by `mail.disconnect`. Store `mail.status` says
// how it goes; the `mail` topic tells windows when threads change. Intake
// rules are decided again whenever the rules change.
//
// The analyzer (docs/plans/text-analysis.md) plugs in through the service
// this returns: `onMailStored` after each picked message's body is stored,
// `onMailDropped` when messages lose it.

import { randomUUID } from 'node:crypto';
import { powerMonitor } from 'electron';
import { topics } from '../../shared/data/topics';
import {
  DEFAULT_MAIL_SETTINGS,
  NO_MAIL_STATUS,
  normalizeMailSettings,
  type MailSettings,
  type MailStatus,
} from '../../shared/mail';
import type { AppContext } from '../core/context';
import {
  createMailRepository,
  type MailAccountRow,
  type MailRepository,
} from '../db/mail';
import type { RulesRepository } from '../db/rules';
import { connectionError, testAccount } from '../mail/imap';
import { MailSync, type MailSetup, type MailStoredInfo } from '../mail/sync';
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

/** `ana@fastmail.com`, else `ana@imap.example.com`. */
const accountLabel = (account: Pick<MailAccountRow, 'user' | 'host'>) =>
  account.user.includes('@') ? account.user : `${account.user}@${account.host}`;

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

  const initial = repo.account();
  stores.define('mail.status', {
    ...NO_MAIL_STATUS,
    ...(initial
      ? {
          account: accountLabel(initial),
          folders: repo.folderStatus(initial.id),
        }
      : {}),
  });
  const update = (change: Partial<MailStatus>) =>
    stores.set('mail.status', { ...stores.get('mail.status'), ...change });

  /** The account as stored, with its password; null until connected. */
  const setup = (): MailSetup | null => {
    const account = repo.account();
    const password = account ? secrets.get('mail.password') : null;
    return account && password
      ? { account, settings: mailSettings(), password }
      : null;
  };

  const changed = () => deps.sync.changed([topics.mail()]);
  const dropped = (ids: string[]) => {
    for (const hook of droppedHooks) hook(ids);
  };

  const mail = new MailSync({
    db,
    repo,
    setup,
    rules: () => intakeRules(deps.rules.list()),
    status: update,
    changed,
    stored: (id, info) => {
      for (const hook of storedHooks) hook(id, info);
    },
    dropped,
  });

  /** Everything mail stored here, and the password. */
  const forget = async () => {
    await mail.stop();
    const ids = repo.bodyIds();
    if (ids.length > 0) dropped(ids);
    repo.clear();
    secrets.delete('mail.password');
    stores.set('mail.status', NO_MAIL_STATUS);
    changed();
  };

  commands.handle('mail.connect', async (params) => {
    const settings = normalizeMailSettings({
      ...mailSettings(),
      ...params,
      port: params.port ?? DEFAULT_MAIL_SETTINGS.port,
    });
    const password = typeof params.password === 'string' ? params.password : '';
    if (!settings.host || !settings.user || !password) {
      throw new Error('Give the server, the user name and the app password.');
    }
    const account = {
      host: settings.host,
      port: settings.port,
      user: settings.user,
    };
    let serverFolders;
    try {
      serverFolders = await testAccount(account, password);
    } catch (error) {
      throw new Error(connectionError(error, account));
    }
    const existing = repo.account();
    const same =
      existing?.host === account.host && existing.user === account.user;
    // Another mailbox: what the last one left goes first.
    if (existing && !same) await forget();
    else await mail.stop();
    secrets.set('mail.password', password);
    repo.putAccount({
      id: same ? existing.id : randomUUID(),
      ...account,
      createdAt: same ? existing.createdAt : Date.now(),
      backfilledAt: same ? existing.backfilledAt : null,
    });
    await saveSettings(settings);
    update({
      account: accountLabel(account),
      error: undefined,
      folders: repo.folderStatus(repo.account()?.id ?? ''),
    });
    mail.start();
    return { folders: serverFolders };
  });

  commands.handle('mail.disconnect', async () => {
    await forget();
    await saveSettings(DEFAULT_MAIL_SETTINGS);
  });

  commands.handle('mail.sync', () => mail.syncNow());

  // Saving them reads them again (below): roles come from the settings.
  commands.handle('mail.setFolders', async ({ folders }) => {
    await saveSettings(normalizeMailSettings({ ...mailSettings(), folders }));
  });

  commands.handle('mail.listFolders', () => mail.serverFolders());

  // Rules changed (saved, toggled, imported…): intake decides again.
  deps.sync.onChanged((changedTopics) => {
    if (changedTopics.includes(topics.rules())) void mail.rulesChanged();
  });
  // Folders changed (mail.setFolders, Settings › Reset): read them again.
  let folders = JSON.stringify(mailSettings().folders);
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = JSON.stringify(mailSettings().folders);
    if (next === folders) return;
    folders = next;
    void mail.syncNow();
  });
  // Back online, or awake: reconnect now rather than after the pause.
  deps.sync.onOnline(() => mail.retryNow());
  powerMonitor.on('resume', () => mail.retryNow());

  if (setup()) mail.start();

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
