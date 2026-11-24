// What depends on what (docs/data-layer.md › Topics that depend on others):
// one table. Each entry names topics whose reads are computed from others
// (search from every stored issue, the inbox from My work and the weeks'
// worklogs, ...) and what they depend on. A change announces the topics it
// names and, one pass, never further, those depending on them; windows
// re-read what they show of either, and main-side listeners hear the same
// list (`sync.onChanged`, or `sync.onTopic` for one topic). A read that
// shows another entity's rows can also say so itself, per result
// (`Snapshot.dependsOn`).

import {
  epicList,
  projectDoneList,
  projectList,
  RELEASES_LIST,
  releaseList,
} from '../../shared/data/queries';
import {
  topics,
  type IssueListView,
  type Topic,
} from '../../shared/data/topics';
import type { IssueRepository } from '../db/issues';
import { EPIC_PREFIX } from './topics/epics';
import { PROJECT_PREFIX } from './topics/project-lists';
import { RELEASE_PREFIX } from './topics/release-lists';

/** What some entries need to know: what holds an issue, what's been read. */
export interface DependsOnContext {
  issues: Pick<IssueRepository, 'listsHolding'>;
  /** Issues read so far (`issue:KEY`). */
  detailTopics: ReadonlySet<Topic>;
  /** Epics read so far (`list:epic:KEY`). */
  epicTopics: ReadonlySet<Topic>;
  /** Projects read so far (`list:project:PAY`). */
  projectTopics: ReadonlySet<Topic>;
  /** Releases read so far (`list:release:#4.2`). */
  releaseTopics: ReadonlySet<Topic>;
}

/**
 * Topics that change when another does: `topics` (fixed, or those read so
 * far, or those the changed topic leads to) depend on any topic
 * `dependsOn` says yes to.
 */
export interface Dependency {
  /** What depends, and why: the table's own documentation. */
  name: string;
  topics: (changed: Topic, context: DependsOnContext) => Iterable<Topic>;
  dependsOn: (changed: Topic, context: DependsOnContext) => boolean;
}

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

const inbox = topics.inbox();
const triage = topics.list('triage');
const sidebarEpics = topics.list('epics');
const activity = topics.activity();
const lanes = topics.list(RELEASES_LIST);
const STATUS_HISTORY_PAGES = [epicList(''), projectList('')];

const isList = (topic: Topic) => topic.startsWith('list:');
const isIssue = (topic: Topic) => topic.startsWith('issue:');
const isWeek = (topic: Topic) => topic.startsWith('worklogs:');
const keyOf = (topic: Topic) => topic.slice('issue:'.length);
const fixed =
  (...list: Topic[]) =>
  () =>
    list;

/** Every dependency between topics, in the order they're announced. */
export const DEPENDENCIES: readonly Dependency[] = [
  {
    name: 'An epic’s or a project’s burn-up reads the status changes of its list’s issues',
    topics: (changed) => [
      topics.statusHistory(changed.slice('list:'.length) as IssueListView),
    ],
    dependsOn: (changed) =>
      isList(changed) &&
      STATUS_HISTORY_PAGES.some((page) =>
        changed.slice('list:'.length).startsWith(page),
      ),
  },
  {
    // One pass, never a change listener: announcing the page's list
    // announces the release lists too, which a listener would answer with
    // the page's list again, without end.
    name: 'The Releases page reads its releases’ lists and the versions, and so an issue on one of them',
    topics: fixed(lanes),
    dependsOn: (changed, { issues }) =>
      changed.startsWith(RELEASE_PREFIX) ||
      changed === topics.releases() ||
      (isIssue(changed) &&
        issues.listsHolding(keyOf(changed), releaseList('')).length > 0),
  },
  {
    name: 'Issue search reads every stored issue, description and comment: the lists bring issues in, opening one its details, Inbox new comments',
    topics: fixed(topics.search()),
    dependsOn: (changed) =>
      isList(changed) || isIssue(changed) || changed === inbox,
  },
  {
    name: 'Opening an issue refreshes its own row, which lists and Inbox show',
    topics: fixed(...ISSUE_ROW_TOPICS),
    dependsOn: isIssue,
  },
  {
    name: 'Triage and the sidebar’s epics show rows other lists’ syncs refresh',
    topics: fixed(triage, sidebarEpics),
    dependsOn: (changed) =>
      (isList(changed) && changed !== triage && changed !== sidebarEpics) ||
      changed === inbox,
  },
  {
    name: 'An issue’s page shows its row and stored activity, which list syncs and Inbox refresh',
    topics: (_changed, { detailTopics }) => detailTopics,
    dependsOn: (changed) => isList(changed) || changed === inbox,
  },
  {
    name: 'An epic’s, a project’s and a release’s page show their issues’ rows: one of them read changes the lists holding it',
    topics: (changed, { issues }) => {
      const key = keyOf(changed);
      return [
        ...issues.listsHolding(key, epicList('')),
        ...issues.listsHolding(key, projectList('')),
        ...issues.listsHolding(key, releaseList('')),
        // A project's done issues show on its page, the project list's topic.
        ...issues
          .listsHolding(key, projectDoneList(''))
          .map((list) => projectList(list.slice(projectDoneList('').length))),
      ].map((list) => topics.list(list));
    },
    dependsOn: isIssue,
  },
  {
    name: 'An epic’s page shows rows other lists’ syncs refresh (another epic’s sync aside)',
    topics: (_changed, { epicTopics }) => epicTopics,
    dependsOn: (changed) =>
      (isList(changed) && !changed.startsWith(EPIC_PREFIX)) ||
      changed === inbox,
  },
  {
    name: 'A project’s page shows rows other lists’ syncs refresh (another project’s sync aside)',
    topics: (_changed, { projectTopics }) => projectTopics,
    dependsOn: (changed) =>
      (isList(changed) && !changed.startsWith(PROJECT_PREFIX)) ||
      changed === inbox,
  },
  {
    name: 'A release’s page shows rows other lists’ syncs refresh (another release’s sync aside)',
    topics: (_changed, { releaseTopics }) => releaseTopics,
    dependsOn: (changed) =>
      (isList(changed) && !changed.startsWith(RELEASE_PREFIX)) ||
      changed === inbox,
  },
  {
    name: 'An epic’s, a project’s or a release’s issues’ rows show in My work and Inbox too',
    topics: fixed(...ISSUE_ROW_TOPICS),
    dependsOn: (changed) =>
      changed.startsWith(EPIC_PREFIX) ||
      changed.startsWith(PROJECT_PREFIX) ||
      changed.startsWith(RELEASE_PREFIX),
  },
  {
    name: 'The inbox is computed from My work, the weeks’ worklogs and the rules',
    topics: fixed(inbox),
    dependsOn: (changed) =>
      changed === topics.list('assigned') ||
      isWeek(changed) ||
      changed === topics.rules(),
  },
  {
    name: 'Own activity arrives with the inbox, worklogs by week',
    topics: fixed(activity),
    dependsOn: (changed) => changed === inbox || isWeek(changed),
  },
  {
    name: 'Drafts’ status reads the same signals and worklogs',
    topics: fixed(topics.drafts()),
    dependsOn: (changed) =>
      changed === inbox || isWeek(changed) || changed === activity,
  },
  {
    name: 'Standup notes read the signals, worklogs and the user’s issues',
    topics: fixed(topics.standup()),
    dependsOn: (changed) =>
      changed === activity ||
      changed === inbox ||
      isWeek(changed) ||
      isList(changed) ||
      isIssue(changed),
  },
  {
    name: 'The handover reads the user’s issues, their events and details, and the releases’ dates',
    topics: fixed(topics.handover()),
    dependsOn: (changed) =>
      changed === inbox ||
      changed === topics.releases() ||
      isList(changed) ||
      isIssue(changed),
  },
  {
    name: 'The Settings modal’s live values follow what they’re counted from',
    topics: fixed(topics.settings()),
    dependsOn: (changed) =>
      changed === inbox || changed === topics.rules() || isList(changed),
  },
];

/** The topics depending on `changed`, one pass, in the table's order. */
export function dependentsOf(
  changed: Topic,
  context: DependsOnContext,
  table: readonly Dependency[] = DEPENDENCIES,
): Topic[] {
  return table.flatMap((dependency) =>
    dependency.dependsOn(changed, context)
      ? [...dependency.topics(changed, context)]
      : [],
  );
}
