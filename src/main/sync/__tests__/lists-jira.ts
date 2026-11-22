import { fakeJira, refused, type IssueDto } from './issue-data-harness';

// Jira as the three lists ask it (My work, Triage, Epics): issues that
// change, each stamped `updated`, and the lists' own queries over them.

const DAY = 24 * 60 * 60_000;

export interface Made {
  id: string;
  key: string;
  project: string;
  summary: string;
  status: '1' | '2' | '3';
  assignee: string | null;
  /** Who had it before, and until when. */
  hadBy: { who: string; at: number }[];
  type: { id: string; name: string; hierarchyLevel: number };
  parent: string | null;
  links: string[];
  created: number;
  updated: number;
}

export const TASK = { id: '10', name: 'Task', hierarchyLevel: 0 };
export const EPIC = { id: '20', name: 'Epic', hierarchyLevel: 1 };
/** An epic's type on a site in German. */
export const EPOS = { id: '21', name: 'Epos', hierarchyLevel: 1 };

const category = { '1': 'new', '2': 'indeterminate', '3': 'done' } as const;
const statusOf = (status: Made['status']) => ({
  id: status,
  name: `Status ${status}`,
  statusCategory: { key: category[status] },
});

export function listsJira() {
  const made = new Map<string, Made>();
  const asked: { jql: string; found: number }[] = [];
  let serial = 0;
  let changedRefused = false;

  /** An issue as another one carries it: no `updated` of that one's. */
  const copy = (id: string) => {
    const other = made.get(id);
    return (
      other && {
        id,
        key: other.key,
        fields: {
          summary: other.summary,
          status: statusOf(other.status),
          issuetype: other.type,
        },
      }
    );
  };
  const dto = (issue: Made) =>
    ({
      id: issue.id,
      key: issue.key,
      fields: {
        summary: issue.summary,
        status: statusOf(issue.status),
        issuetype: issue.type,
        project: { key: issue.project },
        assignee: issue.assignee ? { accountId: issue.assignee } : null,
        ...(issue.parent && made.has(issue.parent)
          ? { parent: copy(issue.parent) }
          : {}),
        issuelinks: issue.links.flatMap((id) => {
          const inwardIssue = copy(id);
          return inwardIssue
            ? [
                {
                  id: `${issue.id}-${id}`,
                  type: { name: 'Blocks' },
                  inwardIssue,
                },
              ]
            : [];
        }),
        created: new Date(issue.created).toISOString(),
        updated: new Date(issue.updated).toISOString(),
      },
    }) as unknown as IssueDto;

  const jira = fakeJira();
  jira.answers.search = (jql) => {
    const projects = new Set(
      /project in \(([^)]*)\)/
        .exec(jql)?.[1]
        .split(',')
        .map((key) => key.trim().replace(/"/g, '')),
    );
    const since = /updated >= (\d{10,})/.exec(jql);
    if (since && changedRefused) throw refused(400, 'Not a date');
    const days = /updated >= -(\d+)d/.exec(jql);
    const all = [...made.values()];
    const inProjects = (issue: Made) => projects.has(issue.project);
    const open = (issue: Made) => issue.status !== '3';
    let found: Made[] = [];
    if (since) {
      found = all
        .filter(
          (issue) =>
            issue.updated >= Number(since[1]) &&
            (inProjects(issue) ||
              issue.assignee === 'me' ||
              issue.hadBy.some(
                ({ who, at }) => who === 'me' && at >= Date.now() - DAY,
              )),
        )
        .sort((a, b) => b.updated - a.updated);
    } else if (jql.startsWith('assignee = currentUser()')) {
      const kept = Date.now() - Number(days?.[1]) * DAY;
      found = all
        .filter(
          (issue) =>
            issue.assignee === 'me' && (open(issue) || issue.updated >= kept),
        )
        .sort((a, b) => b.updated - a.updated);
    } else if (jql.includes('parent is EMPTY')) {
      found = all
        .filter(
          (issue) =>
            inProjects(issue) &&
            !issue.assignee &&
            !issue.parent &&
            issue.type.id !== EPIC.id &&
            issue.type.id !== EPOS.id &&
            open(issue),
        )
        .sort((a, b) => b.created - a.created);
    } else if (jql.includes('type = Epic')) {
      found = all
        .filter(
          (issue) =>
            inProjects(issue) &&
            (issue.type.id === EPIC.id || issue.type.id === EPOS.id) &&
            open(issue),
        )
        .sort((a, b) => a.created - b.created);
    }
    asked.push({ jql, found: found.length });
    return found.map(dto);
  };
  // One page per 100, as Jira answers.
  jira.searchIssues.mockImplementation((async ({
    jql,
    maxResults = 100,
    nextPageToken,
  }: {
    jql: string;
    maxResults?: number;
    nextPageToken?: string;
  }) => {
    const all = await jira.answers.search(jql);
    const from = Number(nextPageToken ?? 0);
    const to = Math.min(all.length, from + Math.min(maxResults, 100));
    return {
      issues: all.slice(from, to),
      isLast: to >= all.length,
      nextPageToken: to >= all.length ? undefined : String(to),
    };
  }) as never);

  return {
    ...jira,
    made,
    asked,
    refuseChanged: () => void (changedRefused = true),
    add(issue: Partial<Made> = {}) {
      const id = String(1000 + ++serial);
      const project = issue.project ?? 'NW';
      const at = Date.now() + serial;
      made.set(id, {
        id,
        key: `${project}-${serial}`,
        project,
        summary: `Issue ${serial}`,
        status: '1',
        assignee: null,
        hadBy: [],
        type: TASK,
        parent: null,
        links: [],
        created: at,
        updated: at,
        ...issue,
      });
      return id;
    },
    /** A change in Jira: the issue's `updated` moves, only its. */
    edit(id: string, change: Partial<Made>) {
      const issue = made.get(id);
      if (!issue) return;
      const at = Date.now() + ++serial;
      if (issue.assignee && 'assignee' in change)
        issue.hadBy.push({ who: issue.assignee, at });
      Object.assign(issue, change, { updated: at });
    },
  };
}
