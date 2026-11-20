import { releaseList } from '../../../shared/data/queries';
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
  // Every project's unreleased versions as Jira last listed them.
  const versionNames = () =>
    Object.values(settings.get('jira.versions') ?? {}).flatMap((versions) =>
      versions.map((version) => version.name),
    );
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

  return {
    releaseTopics,
    /** Keeps the lists of these releases only (by key); the others go. */
    keepReleaseLists(keys: readonly string[]) {
      const kept = new Set(keys.map(releaseList));
      const gone = issues
        .listNames(releaseList(''))
        .filter((list) => !kept.has(list));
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
