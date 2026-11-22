import { topics } from '../../../shared/data/topics';
import { mapLimit } from '../../jira/worklogs';
import type { TopicDeps } from '../deps';

/**
 * The Settings modal's live values; the fields picker needs the site's
 * fields. They live in memory only, so the topic is never fresh at launch;
 * what it reads is cached, a failure too (sync/read-cache.ts), so a launch
 * asks Jira only for what's due.
 */
export function registerSiteTopic({
  client,
  site,
  sync,
  syncState,
}: Pick<TopicDeps, 'client' | 'site' | 'sync' | 'syncState'>) {
  syncState.forget(topics.settings());
  sync.register(topics.settings(), async (_stale, forced) => {
    const jira = client();
    if (!jira) return;
    await site.loadFields(jira, { force: forced });
    if (!site.fieldsKnown())
      throw new Error('Couldn’t read the site’s fields.');
  });
}

/** Versions rarely change, and cost a request per project. */
const VERSIONS_FRESH_FOR = 60 * 60_000;
/** Projects' versions read at once: a burst is what Jira rate-limits. */
const PROJECTS_AT_ONCE = 2;

/**
 * The site's projects' open versions with their dates (`jira.versions`):
 * release readiness and the handover's releases read them. One request per
 * project, two at a time, at most hourly each, however it was read (a
 * menu's counts): ⌘R and Refresh Everything read them at once, a project
 * that just appeared alone. A project whose versions the user can't see
 * holds as one read; any other failure is the topic's, once the rest are
 * stored. Synced is when the oldest of them was read: some answered from
 * the cache don't get another hour for it.
 */
export function registerReleaseTopic({
  site,
  stores,
  sync,
  cache,
}: Pick<TopicDeps, 'site' | 'stores' | 'sync' | 'cache'>) {
  const releases = topics.releases();
  sync.register(
    releases,
    async (_stale, forced) => {
      const failures: unknown[] = [];
      let read = 0;
      const projects = stores.get('jira.projects');
      await mapLimit(projects, PROJECTS_AT_ONCE, (key) =>
        site.readVersions(key, { forced }).then(
          (fetched) => void (fetched && read++),
          (error: unknown) => void failures.push(error),
        ),
      );
      if (failures.length === 0) {
        const times = projects.flatMap(
          (key) => cache.readAt(`versions:${key}`) ?? [],
        );
        return times.length > 0 ? Math.min(...times) : undefined;
      }
      if (read > 0) sync.changed([releases]);
      throw failures[0];
    },
    { freshFor: VERSIONS_FRESH_FOR },
  );
  stores.subscribe((id) => {
    if (id !== 'jira.projects') return;
    void sync.refreshUnread(releases, () =>
      stores
        .get('jira.projects')
        .some((key) => !cache.asked(`versions:${key}`)),
    );
  });
}
