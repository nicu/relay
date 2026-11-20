import {
  epicList,
  projectDoneList,
  projectList,
  releaseList,
} from '../../shared/data/queries';
import { topics, type Topic } from '../../shared/data/topics';
import type { IssueRepository } from '../db/issues';
import type { SyncEngine } from './engine';
import { EPIC_PREFIX } from './topics/epics';
import { PROJECT_PREFIX } from './topics/project-lists';
import { RELEASE_PREFIX } from './topics/release-lists';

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
    projectTopics,
    releaseTopics,
  }: {
    issues: Pick<IssueRepository, 'listsHolding'>;
    /** Issues read so far (`issue:KEY`). */
    detailTopics: ReadonlySet<Topic>;
    /** Epics read so far (`list:epic:KEY`). */
    epicTopics: ReadonlySet<Topic>;
    /** Projects read so far (`list:project:PAY`). */
    projectTopics: ReadonlySet<Topic>;
    /** Releases read so far (`list:release:#4.2`). */
    releaseTopics: ReadonlySet<Topic>;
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

  // An epic's and a project's page show their issues' rows (an epic's sums
  // them and their development): one of them read changes the lists
  // holding it, another list's sync refreshes rows in bulk.
  sync.relate((topic) => {
    if (topic.startsWith('issue:')) {
      const key = topic.slice('issue:'.length);
      return [
        ...issues.listsHolding(key, epicList('')),
        ...issues.listsHolding(key, projectList('')),
        ...issues.listsHolding(key, releaseList('')),
        // A project's done issues show on its page, the project list's topic.
        ...issues
          .listsHolding(key, projectDoneList(''))
          .map((list) => projectList(list.slice(projectDoneList('').length))),
      ].map((list) => topics.list(list));
    }
    // An epic's, a project's or a release's sync refreshes the others' rows.
    if (topic.startsWith(EPIC_PREFIX))
      return [...projectTopics, ...releaseTopics];
    if (topic.startsWith(PROJECT_PREFIX))
      return [...epicTopics, ...releaseTopics];
    if (topic.startsWith(RELEASE_PREFIX))
      return [...epicTopics, ...projectTopics];
    return topic.startsWith('list:') || topic === inbox
      ? [...epicTopics, ...projectTopics, ...releaseTopics]
      : [];
  });

  // An epic's or a project's issues' rows show in My work and Inbox too.
  sync.relate((topic) =>
    topic.startsWith(EPIC_PREFIX) ||
    topic.startsWith(PROJECT_PREFIX) ||
    topic.startsWith(RELEASE_PREFIX)
      ? ISSUE_ROW_TOPICS
      : [],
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
