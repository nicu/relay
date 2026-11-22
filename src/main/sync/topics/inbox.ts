import { topics } from '../../../shared/data/topics';
import { keepWindow } from '../../../shared/settings';
import { openItemEvents } from '../../data/inbox';
import type { IssueData } from '../../data/issue-data';
import type { InboxRepository } from '../../db/inbox';
import type { RulesRepository } from '../../db/rules';
import {
  BULK_FETCH_SIZE,
  chunk,
  fetchInboxActivity,
  fetchInvolvedKeys,
  searchJql,
} from '../../jira';
import type { RulesService } from '../../rules/service';
import { DAY } from '../read-cache';
import type { TopicDeps } from '../deps';

/** Overlap between incremental syncs, so nothing slips through. */
const OVERLAP = 10 * 60 * 1000;
/**
 * The inbox's cursor after _Keep history for_ grew: the next sync, when its
 * turn comes, is a quiet rebuild, restarts or not.
 */
const REBUILD = 'rebuild:';

interface InboxTopicDeps extends Pick<
  TopicDeps,
  'client' | 'settings' | 'stores'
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
}: InboxTopicDeps) {
  const { issues, syncState, sync, cache } = data;
  const inboxTopic = topics.inbox();
  let quietNext = false;

  sync.register(inboxTopic, async (stale, forced) => {
    const jira = client();
    const account = settings.get('jira.account');
    if (!jira || !account) {
      // Marked synced anyway: the quiet sync is over, don't silence the next.
      quietNext = false;
      return;
    }
    const last = syncState.get(inboxTopic).lastSyncedAt;
    const cursor = syncState.cursor(inboxTopic);
    const rebuilding = !!cursor?.startsWith(REBUILD);
    const first = last === null || rebuilding;
    const prefs = stores.get('app.preferences');
    // A first sync is a rebuild: every unresolved involved issue whatever its
    // age, and resolved ones changed within the keep window, as events are
    // kept as long.
    const since = first ? Date.now() - keepWindow(prefs) : last - OVERLAP;
    await data.loadFields();
    const activity = await fetchInboxActivity(jira, account.id, since, {
      extraFields: data.extraIssueFields(),
      rebuild: first,
      keepDays: prefs.keepDays,
      mentions: {
        known: new Set(issues.list('mentioned').map((issue) => issue.key)),
        richFields: data.richTextFields(),
        refusals: {
          has: (id) => cache.holds(id, DAY),
          add: (id) => cache.mark(id),
        },
      },
    });
    // An incremental sync sees only what changed; the whole set's keys say
    // what left it (unassigned, unwatched, done before the keep window) and
    // what joined it unchanged (watching doesn't touch `updated`), read here.
    const involved = first
      ? null
      : await fetchInvolvedKeys(jira, prefs.keepDays);
    const known = issues.storedKeys(involved ?? []);
    const joined = (involved ?? []).filter((key) => !known.has(key));
    const joinedRows = (
      await Promise.all(
        chunk(joined, BULK_FETCH_SIZE).map((keys) =>
          searchJql(
            jira,
            `key in (${keys.join(',')})`,
            keys.length,
            data.extraIssueFields(),
          ),
        ),
      )
    ).flat();
    if (stale()) return;
    const fresh = inbox.unknownIds(activity.events.map((e) => e.id));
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
    inbox.upsertEvents(activity.events);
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
      sync.refresh(topics.list('assigned'), { force: forced }),
      ...rulesService
        .checkedWeeks()
        .map((week) => sync.refresh(topics.worklogs(week), { force: forced })),
    ]);
    if (stale()) return;
    // Only a first sync can be quiet: a flag left by a sync that failed or
    // went offline never silences a later incremental one.
    const quiet = first && (quietNext || rebuilding);
    // Grown again meanwhile: that rebuild is still to come.
    if (rebuilding && syncState.cursor(inboxTopic) === cursor)
      syncState.setCursor(inboxTopic, null);
    quietNext = false;
    rulesService.afterSync(
      activity.events.filter((e) => fresh.has(e.id)),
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
    sync.changed([
      topics.rules(),
      topics.notifications(),
      topics.list('mentioned'),
    ]);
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
