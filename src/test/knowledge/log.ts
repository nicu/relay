// A knowledge log built by hand for links' tests (docs/plans/
// product-knowledge.md): issues, comments, changelogs, versions, tags,
// commits and trees as the sources append them, naming only what a test
// cares about.

import type {
  GitCommitContent,
  IdentityRef,
  JiraChangelogContent,
  JiraIssueContent,
  SourceItem,
} from '../../shared/knowledge/types';

export const day = (iso: string) => Date.parse(`${iso}T09:00:00Z`);

export const PEOPLE = {
  SOFIA: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
  LIAM: { kind: 'jira', value: 'acc-liam', name: 'Liam Chen' },
  ANA: { kind: 'git', value: 'ana@acme.example', name: 'Ana Pop' },
} satisfies Record<string, IdentityRef>;

/** Text as a one-paragraph ADF document. */
export const adf = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** A log, put together one item at a time. */
export function logBuilder() {
  const items: SourceItem[] = [];
  return {
    issue(
      fields: Partial<JiraIssueContent> &
        Pick<JiraIssueContent, 'key' | 'summary'>,
      occurredAt = day('2026-06-01'),
      author: IdentityRef = PEOPLE.SOFIA,
    ) {
      const content: JiraIssueContent = {
        project: fields.key.slice(0, fields.key.lastIndexOf('-')),
        issueType: 'Story',
        status: { name: 'To Do', category: 'new' },
        resolution: null,
        fixVersions: [],
        components: [],
        labels: [],
        epicKey: null,
        description: null,
        ...fields,
      };
      items.push({
        id: `jira:${content.key}`,
        source: 'jira',
        kind: 'jira.issue',
        occurredAt,
        author,
        content,
      });
    },
    comment(
      issueKey: string,
      id: string,
      text: string,
      author: IdentityRef,
      at: number,
    ) {
      items.push({
        id: `jira:${issueKey}#comment/${id}`,
        source: 'jira',
        kind: 'jira.comment',
        occurredAt: at,
        author,
        content: { issueKey, body: adf(text) },
      });
    },
    version(
      project: string,
      name: string,
      releaseDate: string | null,
      released: boolean,
    ) {
      items.push({
        id: `jira:version/${project}/${name}`,
        source: 'jira',
        kind: 'jira.version',
        occurredAt: day('2026-01-01'),
        author: null,
        content: { project, name, releaseDate, released },
      });
    },
    tag(repo: string, name: string, sha: string, at: number) {
      items.push({
        id: `git:${repo}#tag/${name}`,
        source: 'git',
        kind: 'git.tag',
        occurredAt: at,
        author: null,
        content: { repo, name, sha },
      });
    },
    commit(
      content: Pick<GitCommitContent, 'repo' | 'sha' | 'subject'> &
        Partial<GitCommitContent>,
      at: number,
    ) {
      items.push({
        id: `git:${content.repo}@${content.sha}`,
        source: 'git',
        kind: 'git.commit',
        occurredAt: at,
        author: PEOPLE.ANA,
        content: {
          parents: [],
          body: '',
          mainline: true,
          firstTag: null,
          files: [],
          ...content,
        },
      });
    },
    changelog(issueKey: string, entries: JiraChangelogContent['entries']) {
      items.push({
        id: `jira:${issueKey}#changelog`,
        source: 'jira',
        kind: 'jira.changelog',
        occurredAt: entries.at(-1)?.at ?? 0,
        author: null,
        content: { issueKey, entries },
      });
    },
    /** The paths at a repository's tip. */
    tree(repo: string, paths: string[], at = day('2026-10-01')) {
      items.push({
        id: `git:${repo}#tree`,
        source: 'git',
        kind: 'git.tree',
        occurredAt: at,
        author: null,
        content: { repo, paths },
      });
    },
    build: () => [...items],
  };
}
