// Activity (docs/plans/activity.md): keeps the signals the Activity page
// reads current. Its topic syncs when the page reads it (a family topic,
// never in the background sweep): a git scan of the linked repositories, the
// user's own Jira activity since the last read, and recent worklog weeks.
// `activity.refresh` (the page's visit, ⌘K) scans git whenever the last scan
// is older than a couple of minutes, online or not, then syncs the topic.
// `activity.openCommit` / `openBranch` show a commit or branch on its
// repository's remote site.

import {
  GIT_SCAN_DAYS,
  OWN_ACTIVITY_DAYS,
  type ActivityScan,
} from '../../shared/activity';
import { addDays, isoDate, startOfWeek } from '../../shared/calendar';
import { topics } from '../../shared/data/topics';
import { commitEmailsOf } from '../../shared/settings';
import { remotePage, remoteWebUrl, scanCommits } from '../activity/git-commits';
import type { AppContext } from '../core/context';
import { fetchOwnActivity } from '../jira/inbox';
import { mapLimit } from '../jira/worklogs';
import { wasRateLimited } from '../jira/requests';
import { FRESH_FOR } from '../sync/engine';
import { nextPass, passed, readPasses } from '../sync/passes';
import { cachedRefusals } from '../sync/topics/inbox';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';
import { errorMessage } from '../../shared/errors';
import { repositoriesOf } from '../db/repositories';

const DAY = 24 * 60 * 60 * 1000;
/** Repositories scanned at once: one, as git-commits' CONCURRENCY says. */
const SCANS = 1;

export function registerActivity(
  { commands, stores, settings, db, errors: errorLog }: AppContext,
  jira: JiraService,
  data: IssueData,
) {
  const { sync, syncState, cache } = data;
  const activity = repositoriesOf(db).activity;
  const topic = topics.activity();

  const idle: ActivityScan = { scanning: false, scannedAt: null, errors: [] };
  stores.define('activity.scan', idle);

  let scanning: Promise<void> | null = null;
  /** Every linked repository's commits of the last `GIT_SCAN_DAYS`. */
  const scanGit = (force: boolean) => {
    const { scannedAt } = stores.get('activity.scan');
    if (scanning) return scanning;
    if (!force && scannedAt && Date.now() - scannedAt < FRESH_FOR)
      return Promise.resolve();
    stores.set('activity.scan', {
      ...stores.get('activity.scan'),
      scanning: true,
    });
    const since = Date.now() - GIT_SCAN_DAYS * DAY;
    const errors: ActivityScan['errors'] = [];
    const prefs = stores.get('app.preferences');
    const emails = commitEmailsOf(prefs);
    scanning = mapLimit(prefs.repositories, SCANS, async (repo) => {
      try {
        activity.replaceCommits(
          repo.id,
          since,
          await scanCommits(repo.id, repo.path, since, emails),
        );
      } catch (error) {
        errors.push({
          repo: repo.name,
          message: errorMessage(error),
        });
      }
    })
      .then(() => {
        stores.set('activity.scan', {
          scanning: false,
          scannedAt: Date.now(),
          errors,
        });
        sync.changed([topic]);
      })
      .finally(() => {
        scanning = null;
      });
    return scanning;
  };

  // The page's topic: git, then the user's own Jira activity since the last
  // read (the first one goes back `OWN_ACTIVITY_DAYS`), kept for Activity.
  sync.registerFamily(topic, () => async (stale, forced, alongside) => {
    await scanGit(forced);
    const client = jira.client();
    const account = settings.get('jira.account');
    if (!client || !account) return;
    const passes = readPasses(syncState.cursor(topic));
    const started = Date.now();
    const pass = passes && nextPass(passes, { now: started, forced });
    const full = !pass || pass.full;
    // A full pass looks back for what search showed late: they're the
    // user's own, stored by id, and notify nobody.
    const since = !pass
      ? started - OWN_ACTIVITY_DAYS * DAY
      : pass.full
        ? pass.missedSince
        : pass.since;
    const events = await fetchOwnActivity(
      client,
      account.id,
      since,
      cachedRefusals(cache, errorLog),
      { changed: !full },
    );
    if (stale()) return;
    activity.keepEvents(events);
    // Worklogs, each week by its own topic: on the first read, every week
    // the window covers; after it, this week and last, where time is still
    // logged. Older weeks change rarely, and the Week page reads its own.
    const today = isoDate(new Date());
    let week = startOfWeek(addDays(today, passes ? -7 : -OWN_ACTIVITY_DAYS));
    const weeks: string[] = [];
    for (; week <= today; week = addDays(week, 7)) weeks.push(week);
    await Promise.all(weeks.map((w) => alongside(topics.worklogs(w))));
    if (stale()) return;
    // The first read isn't over until each of its weeks is stored.
    if (
      !wasRateLimited() &&
      (passes || weeks.every((w) => sync.isFresh(topics.worklogs(w))))
    )
      syncState.setCursor(topic, passed(passes, { at: started, full }));
  });

  // Own events arrive with the inbox too, worklogs by week.
  // Drafts' status reads the same signals and worklogs.
  sync.relate((changed) =>
    changed === topics.inbox() || changed.startsWith('worklogs:')
      ? [topic, topics.drafts()]
      : changed === topic
        ? [topics.drafts()]
        : [],
  );
  // Standup notes (docs/plans/standup.md) read the signals, worklogs and the
  // user's issues: any of them moving changes them.
  const standup = topics.standup();
  sync.relate((changed) =>
    changed === topic ||
    changed === topics.inbox() ||
    changed.startsWith('worklogs:') ||
    changed.startsWith('list:') ||
    changed.startsWith('issue:')
      ? [standup]
      : [],
  );
  // So do the working days, days off and Settings › Timesheet's rules.
  stores.subscribe((id) => {
    if (id === 'app.preferences' || id === 'calendar.feed')
      sync.changed([standup]);
  });

  commands.handle('activity.refresh', async (params) => {
    const force = !params?.ifStale;
    // Git on its own clock: it needs no connection, and the topic's sync is
    // skipped while fresh (its time survives a restart, the scan's doesn't).
    await scanGit(force);
    await sync.refresh(topic, { force });
  });

  // A commit or branch on its remote's site; without one (or a repository
  // no longer linked), its sha or name is copied instead.
  const openOnRemote = async (
    name: string,
    page: { sha: string } | { branch: string },
  ) => {
    const repo = stores
      .get('app.preferences')
      .repositories.find((r) => r.name === name);
    const web = repo ? await remoteWebUrl(repo.path) : null;
    if (web) {
      await commands.run(
        'app.openExternal',
        { url: remotePage(web, page) },
        null,
      );
      return;
    }
    const text = 'sha' in page ? page.sha : page.branch;
    await commands.run('app.copyText', { text }, null);
    await commands.run(
      'app.toast',
      {
        message: `${name} has no web remote: copied ${'sha' in page ? 'the commit’s sha' : 'the branch name'}.`,
      },
      null,
    );
  };
  commands.handle('activity.openCommit', ({ repo, sha }) =>
    openOnRemote(repo, { sha }),
  );
  commands.handle('activity.openBranch', ({ repo, branch }) =>
    openOnRemote(repo, { branch }),
  );

  // Repositories linked or unlinked: scan again when next read.
  let repos = stores.get('app.preferences').repositories;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = stores.get('app.preferences').repositories;
    if (next === repos) return;
    repos = next;
    stores.set('activity.scan', {
      ...stores.get('activity.scan'),
      scannedAt: null,
    });
    sync.changed([topic]);
  });

  return { activity };
}
