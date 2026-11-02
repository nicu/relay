import { epicList } from '../../shared/data/queries';
import { topics, type Topic } from '../../shared/data/topics';
import type { IssueRepository } from '../db/issues';
import type { SyncEngine } from './engine';
import { EPIC_PREFIX } from './topics/epics';

/** The lists and views that show an issue's own fields. */
export const ISSUE_ROW_TOPICS: Topic[] = [
  topics.list('assigned'),
  topics.list('involved'),
  topics.list('mentioned'),
  topics.list('jql'),
  topics.list('searched'),
  topics.list('drafts'),
  topics.list('triage'),
  topics.list('epics'),
  topics.inbox(),
];

/**
 * What refreshes what: when a topic changes, windows also re-read these. One
 * pass, not transitive. Activity and the Settings modal relate their own
 * topics beside them (features/activity.ts, features/settings.ts).
 */
export function relateTopics(
  sync: Pick<SyncEngine, 'relate'>,
  {
    issues,
    detailTopics,
    epicTopics,
  }: {
    issues: Pick<IssueRepository, 'listsHolding'>;
    /** Issues read so far (`issue:KEY`). */
    detailTopics: ReadonlySet<Topic>;
    /** Epics read so far (`list:epic:KEY`). */
    epicTopics: ReadonlySet<Topic>;
  },
) {
  const inbox = topics.inbox();
  const triage = topics.list('triage');
  const projectEpics = topics.list('epics');

  // Issue search reads every stored issue, description and comment: the
  // lists bring issues in, opening one its details, Inbox new comments.
  sync.relate((topic) =>
    topic.startsWith('list:') || topic.startsWith('issue:') || topic === inbox
      ? [topics.search()]
      : [],
  );

  // Opening an issue refreshes its own row, which lists and Inbox show.
  sync.relate((topic) => (topic.startsWith('issue:') ? ISSUE_ROW_TOPICS : []));

  // Other lists' syncs refresh rows Triage and the sidebar's epics show.
  sync.relate((topic) =>
    (topic.startsWith('list:') && topic !== triage && topic !== projectEpics) ||
    topic === inbox
      ? [triage, projectEpics]
      : [],
  );

  // An issue's page shows its row and stored activity, which list syncs and
  // Inbox refresh.
  sync.relate((topic) =>
    topic.startsWith('list:') || topic === inbox ? [...detailTopics] : [],
  );

  // An epic's page sums its issues' rows and development: one of them read
  // changes the lists holding it, a list sync refreshes rows in bulk.
  sync.relate((topic) => {
    if (topic.startsWith('issue:')) {
      return issues
        .listsHolding(topic.slice('issue:'.length), epicList(''))
        .map((list) => topics.list(list));
    }
    return (topic.startsWith('list:') && !topic.startsWith(EPIC_PREFIX)) ||
      topic === inbox
      ? [...epicTopics]
      : [];
  });

  // An epic's children's rows show in My work and Inbox too.
  sync.relate((topic) =>
    topic.startsWith(EPIC_PREFIX) ? ISSUE_ROW_TOPICS : [],
  );

  // The inbox is computed from My work, the weeks' worklogs and the rules.
  sync.relate((topic) =>
    topic === topics.list('assigned') ||
    topic.startsWith('worklogs:') ||
    topic === topics.rules()
      ? [inbox]
      : [],
  );
}
