import { topics } from '../../../shared/data/topics';
import { keepWindow } from '../../../shared/settings';
import { openItemEvents } from '../../data/inbox';
import type { IssueData } from '../../data/issue-data';
import type { InboxRepository, StoredEvent } from '../../db/inbox';
import type { RulesRepository } from '../../db/rules';
import {
  BULK_FETCH_SIZE,
  chunk,
  fetchInboxActivity,
  fetchInvolvedKeys,
  fetchWorkedOn,
  searchJql,
} from '../../jira';
import type { WorkedOnRepository } from '../../db/worked-on';
import type { RulesService } from '../../rules/service';
import { wasRateLimited } from '../../jira/requests';
import { copySources, withCurrentCopies } from '../issue-copies';
import { nextPass, passed, readPasses } from '../passes';
import { DAY, type ReadCache } from '../read-cache';
import { errorMessage } from '../../../shared/errors';
import { errorRefs, type ErrorRecorder } from '../../errors/log';
import type { Refusals } from '../../jira/inbox';
import type { TopicDeps } from '../deps';

/**
 * The inbox's cursor after _Keep history for_ grew: the next sync, when its
 * turn comes, is a quiet rebuild, restarts or not.
 */
const REBUILD = 'rebuild:';

/** Asked this far before the last look for work: search lags. */
const WORKED_ON_OVERLAP = 15 * 60_000;

/**
 * An issue only a mention brought to the user starts at the first: an
 * overlap that reaches before it brings nothing older.
 */
function sinceFirstMention(
  events: StoredEvent[],
  keys: string[],
  inbox: Pick<InboxRepository, 'eventsOf'>,
) {
  if (keys.length === 0) return events;
  const first = new Map<string, number>();
  for (const event of [...inbox.eventsOf(keys), ...events]) {
    if (event.type !== 'mention' || event.self) continue;
    if (!keys.includes(event.issueKey)) continue;
    const at = first.get(event.issueKey);
    if (at === undefined || event.at < at) first.set(event.issueKey, event.at);
  }
  return events.filter(
    (event) =>
      event.type === 'mention' || event.at >= (first.get(event.issueKey) ?? 0),
  );
}

/**
 * What Jira refused, held in the read cache for a day (asked the other way
 * straight off), each refusal on the Errors page once.
 */
export function cachedRefusals(
  cache: Pick<ReadCache, 'holds' | 'mark'>,
  errors: ErrorRecorder,
): Refusals {
  return {
    has: (id) => cache.holds(id, DAY),
    add: (id) => cache.mark(id),
    refused: (what, error) =>
      errors.record({
        source: 'sync',
        command: 'refused',
        message: `Jira refused ${what}: ${errorMessage(error)}`,
        ref: errorRefs.refused(what),
      }),
  };
}

interface InboxTopicDeps extends Pick<
  TopicDeps,
  'client' | 'settings' | 'stores' | 'errors'
> {
  data: Pick<
    IssueData,
    | 'issues'
    | 'issueDetails'
    | 'syncState'
    | 'sync'
    | 'loadFields'
    | 'extraIssueFields'
    | 'richTextFields'
    | 'cache'
  >;
  inbox: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  workedOn: WorkedOnRepository;
}

/**
 * The `mentioned` set holds the issues with a stored mention of the user
 * by someone else within the keep window (docs/data-layer.md → Issue sets).
 */
export function keepMentioned(
  inbox: Pick<InboxRepository, 'mentionedKeys'>,
  issues: Pick<IssueData['issues'], 'keep'>,
  after: number,
) {
  issues.keep('mentioned', inbox.mentionedKeys(after));
}

/**
 * The inbox's topic: activity on involved issues into stored events, the
 * involved and mentioned lists kept to what Jira says, then the rules run
 * over what's new. Returns `syncQuietly`: the next first sync notifies nothing.
 */
export function registerInboxTopic({
  client,
  settings,
  stores,
  data,
  inbox,
  rules,
  rulesService,
  workedOn,
  errors,
}: InboxTopicDeps) {
  const { issues, syncState, sync, cache } = data;
  const inboxTopic = topics.inbox();
  let quietNext = false;
  const refusals = cachedRefusals(cache, errors);

  sync.register(inboxTopic, async (stale, forced, alongside) => {
    const jira = client();
    const account = settings.get('jira.account');
    if (!jira || !account) {
      // Marked synced anyway: the quiet sync is over, don't silence the next.
      quietNext = false;
      return;
    }
    const began = Date.now();
    const last = syncState.get(inboxTopic).lastSyncedAt;
    const cursor = syncState.cursor(inboxTopic);
    const rebuilding = !!cursor?.startsWith(REBUILD);
    const first = last === null || rebuilding;
    const prefs = stores.get('app.preferences');
    // A first sync is a rebuild: every unresolved involved issue whatever its
    // age, and resolved ones changed within the keep window, as events are
    // kept as long.
    await data.loadFields();
    const extraFields = data.extraIssueFields();
    const richFields = data.richTextFields();
    // What's asked for (the fields, Keep history for): other is read in full.
    const scope = [
      prefs.keepDays,
      ...extraFields,
      ...richFields.map(({ id }) => id),
    ].join();
    const passes = readPasses(cursor);
    const pass = first
      ? null
      : nextPass(passes, { now: began, forced, scope, last });
    const full = !pass || pass.full;
    const since = pass?.since ?? began - keepWindow(prefs);
    const wasInvolved = issues.listKeys(['involved']);
    const mentioned = issues.listKeys(['mentioned']);
    const activity = await fetchInboxActivity(jira, account.id, since, {
      extraFields,
      rebuild: first,
      changed: full
        ? undefined
        : {
            linking: issues
              .listsWithRaw(['involved', 'mentioned'])
              // Those of the last full pass's day, and read since.
              .filter(({ issue }) => passes?.seen[issue.key] !== undefined)
              .map(({ issue, raw }) => ({
                key: issue.key,
                links: (raw as { fields?: { issuelinks?: unknown } } | null)
                  ?.fields?.issuelinks,
              })),
            refusals,
          },
      missed: pass?.full
        ? {
            since: pass.missedSince,
            known: new Set([...wasInvolved, ...mentioned]),
            seen: passes?.seen ?? {},
          }
        : undefined,
      mentions: {
        known: new Set(mentioned),
        richFields,
        refusals,
      },
    });
    // An incremental sync sees only what changed; the whole set's keys say
    // what left it (unassigned, unwatched, done before the keep window) and
    // what joined it unchanged (watching doesn't touch `updated`). They're a
    // request per 100, so only a full pass asks; none leaves until it does.
    const involved = pass?.full
      ? await fetchInvolvedKeys(jira, prefs.keepDays)
      : null;
    // What the user worked on, kept for good once seen: the whole set once,
    // then on each full pass what changed since the last look (work of
    // theirs moves `updated`). The changelogs read meanwhile mark it sooner.
    const checkedAt = full ? workedOn.checkedAt() : null;
    const worked = full
      ? await fetchWorkedOn(
          jira,
          prefs.keepDays,
          checkedAt === null ? undefined : checkedAt - WORKED_ON_OVERLAP,
        )
      : null;
    const known = issues.storedKeys(involved ?? []);
    const joined = (involved ?? []).filter((key) => !known.has(key));
    const events = sinceFirstMention(
      activity.events,
      activity.mentioned.map((row) => row.key),
      inbox,
    );
    const fresh = inbox.unknownIds(events.map((e) => e.id));
    const joinedRows = (
      await Promise.all(
        chunk(joined, BULK_FETCH_SIZE).map((keys) =>
          searchJql(
            jira,
            `key in (${keys.join(',')})`,
            keys.length,
            extraFields,
          ),
        ),
      )
    ).flat();
    if (stale()) return;
    // A first sync sees every involved issue: it replaces the list.
    if (first) issues.replaceList('involved', activity.issues);
    else {
      issues.addToList('involved', [...activity.issues, ...joinedRows]);
      // My work is involved too, whatever the timing of its own sync.
      if (involved) {
        issues.keep('involved', [
          ...new Set([...involved, ...issues.listKeys(['assigned'])]),
        ]);
      }
    }
    issues.addToList('mentioned', activity.mentioned);
    workedOn.mark(activity.worked);
    // Only Jira's search says so: no time, so Not mine since still holds.
    if (worked) workedOn.mark(worked.map(({ id }) => ({ id, at: 0 })));
    // Done before the keep window: out of the set now, not at the next
    // whole read of its keys (none past 5000).
    issues.dropDone('involved', began - keepWindow(prefs), [
      ...issues.listKeys(['assigned']),
    ]);
    // A linked issue's move leaves this one as it was in Jira, yet its copy
    // of that issue's status (Blocked by) is out of date.
    if (activity.linked.length > 0) {
      const sources = copySources(activity.linked);
      const readNow = new Set(
        [...activity.issues, ...activity.mentioned].map((row) => row.key),
      );
      const copies = issues
        .listsWithRaw(['involved', 'mentioned'])
        .flatMap(({ issue, raw }) =>
          readNow.has(issue.key)
            ? []
            : (withCurrentCopies(() => issues.row(issue.key), raw, sources) ??
              []),
        );
      if (copies.length > 0) issues.refreshRows(copies);
    }
    inbox.upsertEvents(events);
    // Issues whose details are stored keep their thread current; the rest
    // get theirs when opened or by Fetch Everything.
    for (const thread of activity.threads) {
      data.issueDetails.mergeComments(
        thread.key,
        thread.comments,
        thread.complete,
      );
    }
    // State and day rules read these; keep them current alongside.
    await Promise.all([
      alongside(topics.list('assigned')),
      ...rulesService
        .checkedWeeks()
        .map((week) => alongside(topics.worklogs(week))),
    ]);
    if (stale()) return;
    // Only a first sync can be quiet: a flag left by a sync that failed or
    // went offline never silences a later incremental one.
    const quiet = first && (quietNext || rebuilding);
    quietNext = false;
    rulesService.afterSync(
      events.filter((e) => fresh.has(e.id)),
      { quiet, first },
    );
    // Pruned once rules have decided the new events: what is still in Needs
    // me keeps its events whatever their age (docs/rules.md → Retention).
    const keptSince = Date.now() - keepWindow(stores.get('app.preferences'));
    inbox.pruneEvents(
      keptSince,
      openItemEvents({
        events: inbox.events(),
        levels: rules.levels(),
        states: inbox.states(),
      }),
    );
    keepMentioned(inbox, issues, keptSince);
    // Once all of it is stored and decided, and not past what a rate limit
    // held. Keep history grown meanwhile: that rebuild is still to come.
    if (!wasRateLimited() && syncState.cursor(inboxTopic) === cursor) {
      const read = [...activity.issues, ...activity.mentioned, ...joinedRows];
      syncState.setCursor(
        inboxTopic,
        passed(passes, { at: began, full, scope, read }),
      );
      if (worked) workedOn.setCheckedAt(began);
    }
  });

  let keepDays = stores.get('app.preferences').keepDays;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.keepDays === keepDays) return;
    const longer = prefs.keepDays > keepDays;
    keepDays = prefs.keepDays;
    // Each waits for its window. Longer: the next sync is a full, quiet
    // one that reads the older issues and events (a sync running with the
    // old window leaves it to come). Shorter: the next prune lets go.
    if (longer) syncState.setCursor(inboxTopic, `${REBUILD}${keepDays}`);
  });

  return {
    syncQuietly() {
      quietNext = true;
    },
  };
}
