import { topics } from '../../../shared/data/topics';
import type { TopicDeps } from '../deps';

/**
 * The Settings modal's live values; the fields picker needs the site's
 * fields. They live in memory only, so the topic is never fresh at launch,
 * and a lookup that failed leaves it stale for the next read to retry.
 */
export function registerSiteTopic({
  client,
  site,
  sync,
  syncState,
}: Pick<TopicDeps, 'client' | 'site' | 'sync' | 'syncState'>) {
  syncState.forget(topics.settings());
  sync.register(topics.settings(), async () => {
    const jira = client();
    if (!jira) return;
    await site.loadFields(jira);
    if (!site.fieldsKnown())
      throw new Error('Couldn’t read the site’s fields.');
  });
}

/**
 * The followed projects' open versions with their dates (`jira.versions`):
 * release readiness and the handover's releases read them. One request per
 * project, read again when the projects change.
 */
export function registerReleaseTopic({
  site,
  stores,
  sync,
}: Pick<TopicDeps, 'site' | 'stores' | 'sync'>) {
  const releases = topics.releases();
  sync.register(releases, async () => {
    await Promise.all(
      stores.get('projects.followed').map((key) => site.refreshVersions(key)),
    );
  });
  stores.subscribe((id) => {
    if (id === 'projects.followed')
      void sync.refresh(releases, { force: true });
  });
}
