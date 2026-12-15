import { app, net } from 'electron';
import { cacheRebuilt } from '../db/database';
import { onWritten } from '../db/tables';
import { isRateLimitError } from 'jira.js';
import type { CommandResult } from '../../shared/commands';
import { topics } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { IssueStatus, MoveAsks } from '../../shared/data/models';
import { isLocalIssueKey } from '../../shared/new-issue';
import { isRefused } from '../../shared/data/outbox';
import { withOffScreen } from '../../shared/off-screen';
import { isOfflineError } from '../jira';
import { errorRefs } from '../errors/log';
import { errorMessage, payloadSummary } from '../../shared/errors';
import {
  fetchMoveAsks,
  fetchTransitions,
  type TransitionSet,
} from '../jira/transitions';
import { Outbox } from '../sync/outbox';
import { sweepSoon, type PendingFileStore } from '../sync/pending-files';
import { CachedFailure } from '../sync/read-cache';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';
import { repositoriesOf } from '../db/repositories';
import { issueKeyProject } from '../../shared/issue-key';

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
  const { sync, issues, cache } = data;

  let failed = new Set<number>();

  // Set once the outbox exists; its constructor reports nothing.
  let publish = () => undefined as void;
  // Windows move pages and selections from a key to its next (null: gone).
  const announce = (from: string, to: string | null) => {
    const now = stores.get('issues.renamed');
    const seq = now.seq + 1;
    stores.set('issues.renamed', {
      seq,
      recent: [...now.recent, { seq, from, to }].slice(-RECENT_RENAMES),
    });
  };
  const outbox = new Outbox({
    db,
    outbox: repositoriesOf(db).outbox,
    issueDetails: data.issueDetails,
    issues,
    worklogs: data.worklogs,
    client: () => jira.client(),
    online: () => net.isOnline(),
    settled: (key) => sync.settled(topics.issue(key)),
    // Whatever its freshness, once per push: a read begun before it would
    // put the old value back. The rest waits for the window (moves are kept
    // by the status they're for, so a new status reads its own).
    // Never rejects: an issue Jira wouldn't give is its topic's failure
    // (storeDetails), anything else is recorded here, and the next read
    // that works resolves it.
    refresh: async (key) => {
      const ref = errorRefs.refresh(topics.issue(key));
      try {
        await data.storeDetails(
          [key],
          () => undefined,
          () => false,
        );
        context.errors.recovered(ref);
      } catch (error) {
        if (isOfflineError(error) || isRateLimitError(error)) return;
        context.errors.record({
          source: 'sync',
          key,
          command: topics.issue(key),
          message: `${key} couldn’t be read again after a change: ${errorMessage(error)}`,
          ref,
        });
      }
    },
    // Its store follows; windows hear the rows by table.
    changed: () => publish(),
    isOfflineError,
    me: () => settings.get('jira.account')?.id ?? null,
    siteUrl: () => settings.get('jira.site')?.url ?? null,
    fieldName: data.fieldName,
    files,
    errors: context.errors,
    // Undone already. A move Jira turned down opens the dialog to log work
    // and make it again (its screen's fields are asked for too), Jira's
    // reason on top; with no window showing, a toast until it's closed
    // offers it. One the workflow has no path for: the toast, offering the
    // moves it allows.
    moveRefused: (op, message, reason) => {
      // What was kept of its moves is what Jira just contradicted.
      cache.forgetPrefix(`asks:${op.issueKey}:`);
      cache.forgetPrefix(`transitions:${op.issueKey}:`);
      data.issueDetails.forgetTransitions(op.issueKey);
      const payload = op.payload as { id?: string; name?: string } | null;
      const to = payload?.name ?? 'that status';
      const back = (op.base as { name?: string } | null)?.name;
      const said = `Jira didn’t move ${op.issueKey} to ${to}${back ? `; it’s back in ${back}` : ''}. ${message}`;
      const again =
        reason === 'refused' && payload?.id
          ? {
              key: op.issueKey,
              statusId: payload.id,
              logWork: true as const,
              refusal: said,
            }
          : null;
      // A window showing: the dialog at once. None: a notification, its
      // toast waiting, either opening it.
      const main = context.windows.get('main');
      if (again && main?.isVisible()) {
        void commands.run('issues.moveWithFields', again, main);
        return;
      }
      const fix = again
        ? {
            label: 'Log work and move…',
            call: { id: 'issues.moveWithFields' as const, params: again },
          }
        : {
            label: 'Change status…',
            call: {
              id: 'issues.changeStatus' as const,
              params: { key: op.issueKey },
            },
          };
      void commands.run(
        'notify.post',
        {
          key: `outbox:${op.id}`,
          title: `Jira didn’t move ${op.issueKey} to ${to}`,
          body: `${back ? `It’s back in ${back}. ` : ''}${message}`,
          message: said,
          issueKey: op.issueKey,
          open: fix.call,
          actions: [fix],
          when: 'always',
          sticky: true,
          // No window showed it: until Relay is in front.
          attention: 'until-focused',
        },
        null,
      );
    },
    // Undone already: kept per project, so its menus stop offering the
    // field, and said once. No error to keep: nothing is left to fix.
    offScreen: (op, { label }) => {
      if (op.target) {
        const offScreen = withOffScreen(
          settings.get('jira.offScreen'),
          op.issueKey,
          op.target,
        );
        settings.set('jira.offScreen', offScreen);
        stores.set('jira.siteFields', {
          ...stores.get('jira.siteFields'),
          offScreen,
        });
      }
      stores.set('app.toast', {
        id: Date.now(),
        message: `Jira didn’t take “${label}” on ${op.issueKey}: ${issueKeyProject(op.issueKey)}’s edit screen doesn’t have that field. It’s undone, and not offered in ${issueKeyProject(op.issueKey)} again.`,
        sticky: true,
      });
    },
    // The error log keeps each refusal, and what became of it.
    refused: (op, { label, message, status }) => {
      context.errors.record({
        source: 'outbox',
        key: op.issueKey,
        command: op.kind,
        message,
        ref: errorRefs.outbox(op.id),
        details: {
          opId: op.id,
          kind: op.kind,
          label,
          payload: payloadSummary(op.payload),
          attempts: op.attempts,
          ...(status === undefined ? {} : { status }),
          extra: { origin: op.origin },
        },
      });
    },
    finished: (op, how) => context.errors.resolve(errorRefs.outbox(op.id), how),
    discarded: (keys) => {
      void commands.run('tabs.forget', { keys }, null);
      for (const key of keys) announce(key, null);
    },
    renamed: (from, to) => {
      void commands.run('tabs.renameIssue', { from, to }, null);
      if (context.errors.repository.renameKey(from, to) > 0)
        context.errors.changed();
      announce(from, to);
    },
  });

  // The issues it touches stay stored until their changes are in Jira.
  let kept = '';
  const keep = () => {
    const keys = outbox.issueKeys();
    if (keys.join() === kept) return;
    kept = keys.join();
    const stored = issues.storedKeys(keys);
    issues.keep(
      'outbox',
      keys.filter((key) => stored.has(key)),
    );
  };

  // Leftover files (held ones forgotten at quit) go soon after launch too.
  const sweep = sweepSoon(files, () => outbox.fileTargets());
  context.scope.add(() => sweep.stop());
  sweep.schedule();

  publish = () => {
    const status = outbox.status();
    stores.set('outbox', status);
    keep();
    // Files whose op is gone (sent, discarded) don't wait on disk; drafts'
    // wait for Publish, held ones for their text. Once the outbox is still,
    // never mid-change (an undo drops an upload, then holds its file).
    sweep.schedule();
    const now = new Set(status.entries.filter(isRefused).map((e) => e.id));
    const fresh = status.entries.find((e) => isRefused(e) && !failed.has(e.id));
    failed = now;
    if (fresh)
      void commands.run(
        'notify.post',
        {
          key: `outbox:${fresh.id}`,
          title: `Jira refused a change on ${fresh.issueKey}`,
          body: `${fresh.label}.`,
          message: `Jira refused a change on ${fresh.issueKey}: ${fresh.label}.`,
          issueKey: fresh.issueKey,
          open: { id: 'outbox.showChanges' },
          actions: [
            { label: 'Show changes', call: { id: 'outbox.showChanges' } },
          ],
          when: 'always',
          // Something to settle (retry, keep mine, discard): it waits.
          sticky: true,
          attention: 'once',
        },
        null,
      );
  };
  stores.define('outbox', outbox.status());
  stores.define('issues.renamed', { seq: 0, recent: [] });
  failed = new Set(
    outbox
      .status()
      .entries.filter(isRefused)
      .map((e) => e.id),
  );
  keep();

  commands.handle('outbox.retry', ({ id }) => outbox.retry(id));
  commands.handle('outbox.retryAll', () => outbox.retryAll());
  commands.handle('outbox.sendNow', () => outbox.kick({ now: true }));
  commands.handle('outbox.keepMine', ({ id }) => outbox.keepMine(id));

  // Push what's due on (re)connect, on focus and back online. None cuts a
  // backoff short: a change Jira was never asked waits for nothing, and one
  // the network failed waits a minute at most (outbox-worker.ts).
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status === 'connected') outbox.resume();
  });
  context.scope.on(app, 'browser-window-focus', () => outbox.kick());
  sync.onOnline(() => outbox.kick());
  // With no window to report `online`: a sync that got through (its
  // `sync_state` written) means Jira is reachable again.
  context.scope.add(
    onWritten(db, ['sync_state'], () => {
      if (stores.get('outbox').entries.length > 0) outbox.kick();
    }),
  );
  // The cache was made again (another version's): what's waiting goes back
  // over the empty copy, a new issue Jira hasn't seen included.
  if (cacheRebuilt(db)) outbox.reapply();
  if (settings.get('jira.account')) outbox.kick();
  // Its account closed: nothing more goes out (what's waiting goes the next
  // time it's shown, or before the switch if the user chose to wait).
  context.scope.add(() => outbox.stop());

  // An issue's moves from the status it's in: read once for all who ask,
  // an answer or a failure holding for Sync every.
  const readTransitions = (
    client: NonNullable<ReturnType<JiraService['client']>>,
    key: string,
    status: string,
  ) =>
    cache.read<TransitionSet>(`transitions:${key}:${status}`, {}, async () => {
      const read = await fetchTransitions(client, key);
      data.issueDetails.replaceExtras(key, { transitions: read }, Date.now());
      // Jira has it in another status: read that, and these are its moves.
      if (read.from && read.from !== status)
        await data.storeDetails(
          [key],
          () => undefined,
          () => false,
        );
      return read;
    });
  const warn = (what: string, error: unknown) => {
    if (!isOfflineError(error) && !(error instanceof CachedFailure))
      console.warn(`[jira] ${what} not read`, error);
  };

  // The status menu's moves (`issues.transitions`): the issue's own, as read
  // for its status within Sync every, else read then; none guessed.
  const statuses = repositoriesOf(db).statuses;
  const workflowOrder = (projectKey: string) => {
    const order = new Map<string, number>();
    statuses
      .ofProject(projectKey)
      .forEach((status, index) => order.set(status.id, index));
    return (a: IssueStatus, b: IssueStatus) =>
      (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size);
  };
  commands.handle(
    'issues.transitions',
    async ({ key }): Promise<CommandResult<'issues.transitions'>> => {
      const issue = issues.byKeys([key]).get(key);
      if (!issue) return { state: 'failed', moves: [] };
      // With the status it's in, so the menu shows it in its place, checked.
      const ordered = (moves: IssueStatus[]) =>
        [
          issue.status,
          ...moves.filter((status) => status.id !== issue.status.id),
        ].sort(workflowOrder(issue.projectKey));
      // A draft or a new issue isn't in Jira, so has no transitions: any of
      // its project's statuses (each move waits for it to be created, and Jira
      // takes the path there then).
      if (isLocalIssueKey(key)) {
        const moves = statuses.ofProject(issue.projectKey);
        return moves.length > 0
          ? { state: 'ready', moves: ordered(moves) }
          : { state: net.isOnline() ? 'failed' : 'offline', moves: [] };
      }
      const waiting = outbox
        .status()
        .entries.some(
          (entry) =>
            entry.issueKey === key &&
            entry.kind === 'transition' &&
            entry.state !== 'failed',
        );
      if (waiting) return { state: 'waiting', moves: [] };
      const stored = data.issueDetails.transitionSet(key);
      const forNow = stored?.from === issue.status.id ? stored : null;
      const client = jira.client();
      const read = async () => {
        if (!client || !net.isOnline()) return null;
        try {
          return await readTransitions(client, key, issue.status.id);
        } catch (error) {
          warn(`${key}: transitions`, error);
          return null;
        }
      };
      // Stored for the status it's in: the menu opens with those at once,
      // and older ones are read again from Jira behind it, for next time.
      if (forNow) {
        if (!sync.holds(forNow.syncedAt)) void read();
        return {
          state: 'ready',
          moves: ordered(forNow.moves.map((m) => m.to)),
        };
      }
      // None for this status: Jira's, waited for.
      const fresh = await read();
      if (fresh && (fresh.from === issue.status.id || !fresh.from))
        return {
          state: 'ready',
          moves: ordered(fresh.moves.map((m) => m.to)),
        };
      return { state: net.isOnline() ? 'failed' : 'offline', moves: [] };
    },
  );

  // What one move's screen asks for (`issues.moveAsks`): that transition
  // alone, kept for Sync every or until Jira refuses the move, less the
  // fields the issue has a value for already (Jira keeps those).
  commands.handle(
    'issues.moveAsks',
    async ({ key, statusId }): Promise<CommandResult<'issues.moveAsks'>> => {
      const issue = issues.byKeys([key]).get(key);
      // Unknown still names the status, when a stored move leads there.
      const unknown = {
        state: 'unknown',
        to:
          data.issueDetails
            .transitionSet(key)
            ?.moves.find((move) => move.to.id === statusId)?.to ?? null,
        asks: null,
      } as const;
      const gone = { state: 'gone', to: null, asks: null } as const;
      const client = jira.client();
      // Not in Jira yet, or Jira can't be asked: the move goes as it is, and
      // Jira says if it wants more.
      if (!issue || isLocalIssueKey(key) || !client || !net.isOnline())
        return unknown;
      const raw = issues.withRaw(key)?.raw as {
        fields?: Record<string, unknown>;
      } | null;
      const has = (id: string) => {
        const value = raw?.fields?.[id];
        return (
          value !== null &&
          value !== undefined &&
          value !== '' &&
          !(Array.isArray(value) && value.length === 0)
        );
      };
      const withoutKnown = (asks: MoveAsks | undefined): MoveAsks | null => {
        const fields = (asks?.fields ?? []).filter(
          (field) => field.kind === 'comment' || !has(field.id),
        );
        return fields.length || asks?.worklog
          ? { fields, worklog: asks?.worklog ?? null }
          : null;
      };
      // The transition there: as stored for the status it's in, else read now.
      const there = (set: TransitionSet | null | undefined) =>
        set?.moves.find((move) => move.to.id === statusId);
      const readMove = async () => {
        const read = await readTransitions(client, key, issue.status.id);
        return read.from === issue.status.id || !read.from
          ? there(read)
          : undefined;
      };
      const stored = data.issueDetails.transitionSet(key);
      const fromStore = stored?.from === issue.status.id;
      const readAsks = (id: string) =>
        cache.read(`asks:${key}:${issue.status.id}:${id}`, {}, () =>
          fetchMoveAsks(client, key, id),
        );
      try {
        let move = fromStore ? there(stored) : await readMove();
        let read = move && (await readAsks(move.transitionId));
        // Stored moves gone stale: read them again, once.
        if (!read?.offered && fromStore) {
          move = await readMove();
          read = move && (await readAsks(move.transitionId));
        }
        if (!move || !read?.offered) return gone;
        return { state: 'ready', to: move.to, asks: withoutKnown(read.asks) };
      } catch (error) {
        warn(`${key}: move's screen`, error);
        return unknown;
      }
    },
  );

  return outbox;
}
