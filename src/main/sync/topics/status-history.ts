import {
  epicList,
  projectList,
  type IssueListView,
} from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { isIssueKey } from '../../../shared/issue-key';
import {
  historyIssues,
  type StatusHistoryRepository,
} from '../../db/status-history';
import { fetchStatusHistory } from '../../jira';
import type { TopicDeps } from '../deps';
import { PROJECT_KEY } from './project-lists';

const PREFIX = 'status-history:';

/** The list a status history topic is about, if it names one. */
function listOf(topic: Topic): IssueListView | undefined {
  const list = topic.slice(PREFIX.length);
  if (list.startsWith('epic:') && isIssueKey(list.slice('epic:'.length)))
    return list as IssueListView;
  if (
    list.startsWith('project:') &&
    PROJECT_KEY.test(list.slice('project:'.length))
  )
    return list as IssueListView;
  // A release's page (`release:#4.2`), across projects.
  if (list.startsWith('release:') && list.length > 'release:'.length)
    return list as IssueListView;
  return undefined;
}

/**
 * One topic per epic or project page (`status-history:epic:KEY`,
 * `status-history:project:PAY`): its issues' status changes from Jira's
 * changelogs, for the burn-up's status line (`historyIssues` names them).
 * Read only by that line's query, so nothing is asked of Jira while no line
 * is drawn; then only for issues never read or updated since. It changes
 * with the page's own list, so a sync that moves an issue reads its
 * changelog again.
 */
export function registerStatusHistoryTopics(
  deps: Pick<TopicDeps, 'client' | 'issues' | 'sync'> & {
    statusHistory: StatusHistoryRepository;
  },
) {
  const { issues, sync, statusHistory } = deps;
  sync.registerFamily(PREFIX, (topic) => async (stale, forced) => {
    const client = deps.client();
    const list = listOf(topic);
    if (!client || !list) return;
    // The page's own list first (shared while in flight, skipped while
    // fresh), so the first read of both doesn't find it empty.
    const own = topics.list(list);
    await sync.refresh(own, { force: forced });
    if (stale()) return;
    // The pause held it: nothing to read the history of yet.
    if (!sync.answered(own)) return false;
    const stored = historyIssues(issues, list);
    const unread = new Set(statusHistory.unread(stored));
    const wanted = stored.filter((issue) => unread.has(issue.key));
    if (wanted.length === 0) return;
    const found = await fetchStatusHistory(client, wanted);
    if (stale()) return;
    statusHistory.replace(
      wanted.map((issue) => ({
        key: issue.key,
        readFor: issue.updatedAt,
        moves: found.get(issue.key) ?? [],
      })),
    );
  });
  const pages = [epicList(''), projectList('')];
  sync.relate((topic) => {
    const list = topic.startsWith('list:') ? topic.slice('list:'.length) : '';
    return pages.some((page) => list.startsWith(page))
      ? [topics.statusHistory(list as IssueListView)]
      : [];
  });
}
