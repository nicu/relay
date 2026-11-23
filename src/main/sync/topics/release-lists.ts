import { isoDate } from '../../../shared/calendar';
import { RELEASES_LIST, releaseList } from '../../../shared/data/queries';
import { releaseLanes } from '../../../shared/release-lanes';
import { topics, type Topic } from '../../../shared/data/topics';
import { releaseNames } from '../../../shared/release-readiness';
import { fetchReleaseIssues } from '../../jira';
import type { TopicDeps } from '../deps';

/** One release's list topic: `list:release:#4.2`. */
export const RELEASE_PREFIX = `list:${releaseList('')}`;

/**
 * One topic per release (`list:release:#4.2`, docs/plans/releases.md):
 * every issue in it across the projects the user can browse, done ones
 * too, fetched when its page reads it and kept while a tab shows it. It
 * asks Jira only for the names Jira knows the release by: every project's
 * versions (`jira.versions`) and the names stored issues carry.
 */
export function registerReleaseListTopics(
  deps: Pick<
    TopicDeps,
    'client' | 'issues' | 'settings' | 'site' | 'sync' | 'syncState'
  >,
) {
  const { issues, settings, site, sync, syncState } = deps;
  // Every project's versions as Jira last listed them: unreleased, and the
  // latest released.
  const versionNames = () =>
    [
      ...Object.values(settings.get('jira.versions') ?? {}),
      ...Object.values(settings.get('jira.releasedVersions') ?? {}),
    ].flatMap((versions) => versions.map((version) => version.name));
  const releaseTopics = new Set<Topic>();
  sync.registerFamily(RELEASE_PREFIX, (topic) => {
    releaseTopics.add(topic);
    return async (stale) => {
      const client = deps.client();
      const key = topic.slice(RELEASE_PREFIX.length);
      if (!client || !key) return;
      const names = releaseNames(key, [
        ...versionNames(),
        ...issues.fixVersionNames(),
      ]);
      await site.loadFields(client);
      const rows = await fetchReleaseIssues(
        client,
        names,
        site.extraIssueFields(),
      );
      if (stale()) return;
      issues.replaceList(releaseList(key), rows);
    };
  });

  // The Releases page's list: read is each of its releases' lists read;
  // any of them changing (or the versions) changes it (a relation). A
  // family of one, never a fixed topic: it's a request per release, so only
  // while the page reads it, never in every background sweep.
  const lanesTopic = topics.list(RELEASES_LIST);
  const laneKeys = () =>
    releaseLanes(
      settings.get('jira.versions') ?? {},
      settings.get('jira.releasedVersions') ?? {},
      isoDate(new Date()),
    ).map((lane) => lane.key);
  sync.registerFamily(lanesTopic, () => async (_stale, _forced, alongside) => {
    const keys = laneKeys();
    const lists = keys.map((key) => topics.list(releaseList(key)));
    await Promise.all(lists.map(alongside));
    // One the pause held, or a release that came meanwhile: not read yet.
    const read =
      laneKeys().every((key) => keys.includes(key)) &&
      lists.every((list) => sync.answered(list));
    if (!read) return false;
    syncState.setCursor(lanesTopic, keys.join('\n'));
  });
  // A release that just appeared was never read: the page's list isn't
  // fresh, so whoever shows it reads that one (the others' still hold).
  sync.onChanged((changed) => {
    if (!changed.includes(topics.releases())) return;
    if (!syncState.get(lanesTopic).lastSyncedAt) return;
    const had = syncState.cursor(lanesTopic)?.split('\n') ?? [];
    if (laneKeys().some((key) => !had.includes(key)))
      syncState.forget(lanesTopic);
  });
  // A relation, one pass, not a change listener: announcing the page's list
  // announces the release lists too (relations.ts), which a listener would
  // answer with the page's list again, without end.
  sync.relate((topic) =>
    topic.startsWith(RELEASE_PREFIX) ||
    topic === topics.releases() ||
    // An issue on one of them: its own change (a push, an edit here)
    // announces their lists, which one pass takes no further.
    (topic.startsWith('issue:') &&
      issues.listsHolding(topic.slice('issue:'.length), releaseList(''))
        .length > 0)
      ? [lanesTopic]
      : [],
  );

  return {
    releaseTopics,
    /** Keeps the lists of these releases only (by key); the others go. */
    keepReleaseLists(keys: readonly string[]) {
      const kept = new Set(keys.map(releaseList));
      const gone = issues
        .listNames(releaseList(''))
        // Fresh ones stay: leaving a page and coming back isn't a fetch.
        .filter(
          (list) =>
            !kept.has(list) &&
            !sync.isFresh(topics.list(list)) &&
            !sync.failureHolds(topics.list(list)),
        );
      for (const list of gone) {
        issues.dropList(list);
        // Opened again later, it's fetched anew rather than counted fresh.
        syncState.forget(topics.list(list));
        releaseTopics.delete(topics.list(list));
      }
      if (gone.length > 0) sync.changed(gone.map((list) => topics.list(list)));
    },
  };
}
