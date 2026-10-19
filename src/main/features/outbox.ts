import { app, net } from 'electron';
import { topics } from '../../shared/data/topics';
import { TOAST_MS } from '../../shared/undo';
import type { AppContext } from '../core/context';
import { createOutboxRepository } from '../db/outbox';
import { isOfflineError } from '../jira';
import { Outbox } from '../sync/outbox';
import type { PendingFileStore } from '../sync/pending-files';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

/** Renames `issues.renamed` keeps for windows to catch up on. */
const RECENT_RENAMES = 20;

/**
 * Changes on their way to Jira (docs/data-layer.md › Outbox): the outbox and
 * its worker, the `outbox` store every window reads, the `outbox.*`
 * commands, and keeping the issues it touches stored.
 */
export function registerOutbox(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
  files: PendingFileStore,
): Outbox {
  const { commands, stores, settings, db } = context;
  const { sync, issues } = data;

  let failed = new Set<number>();
  const toast = (message: string) => {
    const id = Date.now();
    stores.set('app.toast', { id, message });
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };

  // Set once the outbox exists; its constructor reports nothing.
  let publish = () => undefined as void;
  const outbox = new Outbox({
    db,
    outbox: createOutboxRepository(db),
    issueDetails: data.issueDetails,
    issues,
    worklogs: data.worklogs,
    client: () => jira.client(),
    online: () => net.isOnline(),
    settled: (key) => sync.settled(topics.issue(key)),
    // Whatever its freshness: the push changed it (status, transitions).
    refresh: async (key) => {
      await data.storeDetails(
        [key],
        () => undefined,
        () => false,
      );
      await data.storeExtras(key, { force: true });
    },
    changed: (keys, touched = []) => {
      sync.changed([...keys.map((key) => topics.issue(key)), ...touched]);
      publish();
    },
    isOfflineError,
    me: () => settings.get('jira.account')?.id ?? null,
    siteUrl: () => settings.get('jira.site')?.url ?? null,
    fieldName: data.fieldName,
    files,
    renamed: (from, to) => {
      void commands.run('tabs.renameIssue', { from, to });
      const now = stores.get('issues.renamed');
      const seq = now.seq + 1;
      stores.set('issues.renamed', {
        seq,
        recent: [...now.recent, { seq, from, to }].slice(-RECENT_RENAMES),
      });
    },
  });

  // The issues it touches stay stored until their changes are in Jira.
  let kept = '';
  const keep = () => {
    const keys = outbox.issueKeys();
    if (keys.join() === kept) return;
    kept = keys.join();
    issues.keep(
      'outbox',
      keys.filter((key) => issues.byKeys([key]).size),
    );
  };

  publish = () => {
    const status = outbox.status();
    stores.set('outbox', status);
    keep();
    // Files whose op is gone (sent, discarded) don't wait on disk.
    files.sweep(
      new Set(
        outbox
          .status()
          .entries.filter((entry) => entry.kind === 'attachment.add')
          .map((entry) => entry.target),
      ),
    );
    const now = new Set(
      status.entries
        .filter((e) => e.state === 'failed' || e.state === 'conflict')
        .map((e) => e.id),
    );
    const fresh = status.entries.find(
      (e) =>
        (e.state === 'failed' || e.state === 'conflict') && !failed.has(e.id),
    );
    failed = now;
    if (fresh)
      toast(`Jira refused a change on ${fresh.issueKey}: ${fresh.label}`);
  };
  stores.define('outbox', outbox.status());
  stores.define('issues.renamed', { seq: 0, recent: [] });
  failed = new Set(
    outbox
      .status()
      .entries.filter((e) => e.state === 'failed' || e.state === 'conflict')
      .map((e) => e.id),
  );
  keep();

  commands.handle('outbox.retry', ({ id }) => outbox.retry(id));
  commands.handle('outbox.retryAll', () => outbox.retryAll());
  commands.handle('outbox.keepMine', ({ id }) => outbox.keepMine(id));
  commands.handle('outbox.discard', ({ id }) => outbox.discard(id));

  // Push on (re)connect, on focus and back online; backoff has its own timer.
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status === 'connected') outbox.resume();
  });
  app.on('browser-window-focus', () => outbox.kick({ now: true }));
  sync.onOnline(() => outbox.kick({ now: true }));
  // With no window to report `online`: a sync that got through means Jira
  // is reachable again.
  sync.onChanged(() => {
    if (stores.get('outbox').entries.length > 0) outbox.kick();
  });
  if (settings.get('jira.account')) outbox.kick();

  return outbox;
}
