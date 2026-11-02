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
