// What Jira and git prove about how issues, commits, files and releases
// connect (docs/plans/product-knowledge.md): only links with evidence, each
// shown with it. A commit belongs to an issue because its message names the
// issue's key; a file to an issue because one of those commits changed it;
// two issues relate because one names the other or their commits changed
// the same files; a release ships an issue because it first holds one of
// its commits, or is its fix version. Nothing is read from what sentences
// mean. Pure: the same log gives the same links.

import { adfText } from '../adf';
import { issueKeysIn } from '../issue-key';
import type {
  CodeIssues,
  CommitRef,
  AuthorLastCommit,
  FileAuthors,
  FileRef,
  IssueCode,
  IssueRef,
  RelatedIssue,
  ReleaseRef,
  TimelineEntry,
  Topic,
  TopicKind,
  TopicPage,
} from './api';
import { byCodeUnits } from './hash';
import { buildReleaseIndex, type KnowledgeReleases } from './releases';
import type {
  GitCommitContent,
  JiraChangelogContent,
  JiraIssueContent,
  Release,
  SourceItem,
  StatusCategory,
} from './types';

/** A file more issues than this changed is shared ground (a lockfile, a router), not a link. */
export const HUB_ISSUES = 20;
/** Most related issues an issue lists. */
const MAX_RELATED = 15;
/** Status names that mean done, where no issue shows a name's category. */
const DONE_NAME =
  /\b(?:done|closed|resolved|released|complete[d]?|shipped|fixed)\b/i;

interface Commit extends GitCommitContent {
  at: number;
  author: string | null;
  /** The author's commit email, when git recorded one. */
  email: string | null;
  /** The keys of known issues its message names. */
  keys: string[];
}

/** The log, indexed for links once per index run. */
export interface LinkIndex {
  issues: Map<string, JiraIssueContent & { at: number }>;
  commits: Commit[];
  /** Commits naming each issue, newest first. */
  commitsOf: Map<string, Commit[]>;
  /** Commits changing each file (`repo|path`), newest first. */
  commitsOfFile: Map<string, Commit[]>;
  /** Issues whose commits changed each file. */
  issuesOfFile: Map<string, Set<string>>;
  /** Files at HEAD (`repo|path`). */
  atHead: Set<string>;
  /** The issues each issue's description or comments name. */
  names: Map<string, Set<string>>;
  /** The issues naming each issue: `names` the other way. */
  namedBy: Map<string, Set<string>>;
  /** Each epic's issues. */
  children: Map<string, string[]>;
  /** The topics' issues, worked out on first use (`topicIssues`). */
  topicIssues?: Map<string, TopicIssues>;
  changelogs: Map<string, JiraChangelogContent['entries']>;
  releases: KnowledgeReleases;
  /** What each status name means, as issues now in it say. */
  categories: Map<string, StatusCategory>;
  repos: string[];
}

const fileKey = (repo: string, path: string) => `${repo}|${path}`;

/** `map`'s list at `key`, made on first use (pushing never copies). */
function listOf<K, V>(map: Map<K, V[]>, key: K): V[] {
  let list = map.get(key);
  if (!list) map.set(key, (list = []));
  return list;
}

function setOf<K, V>(map: Map<K, Set<V>>, key: K): Set<V> {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  return set;
}
const newestFirst = (a: Commit, b: Commit) =>
  b.at - a.at || byCodeUnits(a.sha, b.sha);

/**
 * The link index from the log's issues, comments, changelogs, versions,
 * tags, commits and trees.
 */
export function buildLinkIndex(items: readonly SourceItem[]): LinkIndex {
  const issues = new Map<string, JiraIssueContent & { at: number }>();
  const changelogs = new Map<string, JiraChangelogContent['entries']>();
  for (const item of items) {
    if (item.kind === 'jira.issue')
      issues.set(item.content.key, { ...item.content, at: item.occurredAt });
    if (item.kind === 'jira.changelog')
      changelogs.set(
        item.content.issueKey,
        [...item.content.entries].sort(
          (a, b) => a.at - b.at || byCodeUnits(a.id, b.id),
        ),
      );
  }
  // Only keys of issues Relay has: `UTF-8` and `ISO-8601` look like keys.
  const known = (text: string) =>
    issueKeysIn(text).filter((key) => issues.has(key));

  const names = new Map<string, Set<string>>();
  const namedBy = new Map<string, Set<string>>();
  const name = (from: string, text: string) => {
    for (const key of known(text)) {
      if (key === from) continue;
      setOf(names, from).add(key);
      setOf(namedBy, key).add(from);
    }
  };
  const children = new Map<string, string[]>();
  for (const issue of issues.values())
    if (issue.epicKey && issues.has(issue.epicKey))
      listOf(children, issue.epicKey).push(issue.key);
  const commits: Commit[] = [];
  const repos = new Set<string>();
  for (const item of items) {
    if (item.kind === 'jira.issue' && item.content.description)
      name(item.content.key, adfText(item.content.description));
    else if (item.kind === 'jira.comment' && item.content.body)
      name(item.content.issueKey, adfText(item.content.body));
    else if (item.kind === 'git.commit') {
      repos.add(item.content.repo);
      commits.push({
        ...item.content,
        at: item.occurredAt,
        author: item.author?.name ?? null,
        email:
          item.author && item.author.kind !== 'jira' ? item.author.value : null,
        keys: known(`${item.content.subject}\n${item.content.body}`),
      });
    }
  }
  commits.sort(newestFirst);

  const commitsOf = new Map<string, Commit[]>();
  const commitsOfFile = new Map<string, Commit[]>();
  const issuesOfFile = new Map<string, Set<string>>();
  // Commits are newest first already, so each list is too.
  for (const commit of commits) {
    for (const key of commit.keys) listOf(commitsOf, key).push(commit);
    for (const file of commit.files) {
      const at = fileKey(commit.repo, file.path);
      listOf(commitsOfFile, at).push(commit);
      for (const key of commit.keys) setOf(issuesOfFile, at).add(key);
    }
  }

  const atHead = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'git.tree') continue;
    for (const path of item.content.paths)
      atHead.add(fileKey(item.content.repo, path));
  }
  const categories = new Map<string, StatusCategory>();
  for (const issue of issues.values())
    categories.set(issue.status.name.toLowerCase(), issue.status.category);

  return {
    issues,
    commits,
    commitsOf,
    commitsOfFile,
    issuesOfFile,
    atHead,
    names,
    namedBy,
    children,
    changelogs,
    releases: buildReleaseIndex(items),
    categories,
    repos: [...repos].sort(byCodeUnits),
  };
}

// ── Views ────────────────────────────────────────────────────────────

const releaseRef = (release: Release): ReleaseRef => ({
  name: release.name,
  date: release.date,
  released: release.released,
});

export function issueRef(index: LinkIndex, key: string): IssueRef | null {
  const issue = index.issues.get(key);
  return issue
    ? {
        key,
        summary: issue.summary,
        type: issue.issueType,
        status: issue.status.name,
        category: issue.status.category,
      }
    : null;
}

function commitRef(index: LinkIndex, commit: Commit): CommitRef {
  const release = index.releases.ofCommit(commit.repo, commit.sha);
  return {
    repo: commit.repo,
    sha: commit.sha,
    subject: commit.subject,
    at: commit.at,
    author: commit.author,
    merged: commit.mainline,
    release: release ? releaseRef(release) : null,
    keys: commit.keys,
    files: commit.files.length,
  };
}

/** Files these commits changed, most changed first; whether each is still at HEAD. */
function filesOf(index: LinkIndex, commits: readonly Commit[]): FileRef[] {
  const files = new Map<string, FileRef>();
  for (const commit of commits) {
    for (const file of commit.files) {
      const at = fileKey(commit.repo, file.path);
      const one = files.get(at) ?? {
        repo: commit.repo,
        path: file.path,
        commits: 0,
        lastAt: commit.at,
        current: index.atHead.has(at),
        issues: index.issuesOfFile.get(at)?.size ?? 0,
      };
      one.commits++;
      one.lastAt = Math.max(one.lastAt, commit.at);
      files.set(at, one);
    }
  }
  return [...files.values()].sort(
    (a, b) =>
      b.commits - a.commits ||
      b.lastAt - a.lastAt ||
      byCodeUnits(`${a.repo}|${a.path}`, `${b.repo}|${b.path}`),
  );
}

/** Releases that hold these commits, or are these issues' fix versions; oldest first. */
function releasesOf(
  index: LinkIndex,
  commits: readonly Commit[],
  keys: readonly string[],
): ReleaseRef[] {
  const found = new Map<string, Release>();
  for (const commit of commits) {
    const release = index.releases.ofCommit(commit.repo, commit.sha);
    if (release) found.set(release.id, release);
  }
  for (const key of keys) {
    const issue = index.issues.get(key);
    for (const name of issue?.fixVersions ?? []) {
      const release = index.releases.find(name, { project: issue!.project });
      if (release) found.set(release.id, release);
    }
  }
  return [...found.values()]
    .sort(
      (a, b) =>
        (index.releases.timeOf(a) ?? Infinity) -
          (index.releases.timeOf(b) ?? Infinity) || byCodeUnits(a.id, b.id),
    )
    .map(releaseRef);
}

/**
 * Issues related to one by evidence: they name each other (in a
 * description or comment), or their commits changed the same files (not
 * hubs many issues change). Strongest first.
 */
function relatedTo(index: LinkIndex, key: string): RelatedIssue[] {
  const out = new Map<string, RelatedIssue>();
  const add = (other: string, why: RelatedIssue['why'][number], files = 0) => {
    const issue = issueRef(index, other);
    if (!issue || other === key) return;
    const one = out.get(other) ?? { issue, why: [], files: 0 };
    if (!one.why.includes(why)) one.why.push(why);
    one.files = Math.max(one.files, files);
    out.set(other, one);
  };
  for (const other of index.names.get(key) ?? []) add(other, 'names');
  for (const other of index.namedBy.get(key) ?? []) add(other, 'named-by');
  const shared = new Map<string, number>();
  const seen = new Set<string>();
  for (const commit of index.commitsOf.get(key) ?? []) {
    for (const file of commit.files) {
      const at = fileKey(commit.repo, file.path);
      if (seen.has(at)) continue;
      seen.add(at);
      const issues = index.issuesOfFile.get(at);
      if (!issues || issues.size > HUB_ISSUES) continue;
      for (const other of issues)
        if (other !== key) shared.set(other, (shared.get(other) ?? 0) + 1);
    }
  }
  for (const [other, files] of shared) add(other, 'files', files);
  const weight = (one: RelatedIssue) =>
    (one.why.includes('names') || one.why.includes('named-by') ? 100 : 0) +
    one.files;
  return [...out.values()]
    .sort(
      (a, b) => weight(b) - weight(a) || byCodeUnits(a.issue.key, b.issue.key),
    )
    .slice(0, MAX_RELATED);
}

/** These issues' commits, each once, newest first. */
function commitsOfAll(index: LinkIndex, keys: readonly string[]): Commit[] {
  if (keys.length === 1) return index.commitsOf.get(keys[0]) ?? [];
  const found = new Map<string, Commit>();
  for (const key of keys)
    for (const commit of index.commitsOf.get(key) ?? [])
      found.set(`${commit.repo}@${commit.sha}`, commit);
  return [...found.values()].sort(newestFirst);
}

/**
 * An issue's code: the commits naming it, the files they changed, the
 * releases holding them, and the issues related by evidence. An epic's is
 * its issues' too; its own issues aren't listed as related.
 */
export function issueCode(index: LinkIndex, key: string): IssueCode | null {
  const issue = issueRef(index, key);
  if (!issue) return null;
  const keys = [key, ...(index.children.get(key) ?? [])];
  const commits = commitsOfAll(index, keys);
  const own = new Set(keys);
  return {
    issue,
    commits: commits.map((one) => commitRef(index, one)),
    files: filesOf(index, commits),
    releases: releasesOf(index, commits, keys),
    related: relatedTo(index, key).filter((one) => !own.has(one.issue.key)),
    repos: index.repos,
    children: keys.length - 1,
  };
}

/**
 * What changed a file or folder (`path` a prefix ending in `/`): its
 * commits, newest first, and the issues they name, most commits first.
 */
export function codeIssues(
  index: LinkIndex,
  repo: string | null,
  path: string,
): CodeIssues {
  const folder = path.endsWith('/');
  const matches = (at: string) => {
    const [itsRepo, itsPath] = [
      at.slice(0, at.indexOf('|')),
      at.slice(at.indexOf('|') + 1),
    ];
    if (repo && itsRepo !== repo) return false;
    return folder ? itsPath.startsWith(path) : itsPath === path;
  };
  const commits = new Map<string, Commit>();
  for (const [at, list] of index.commitsOfFile)
    if (matches(at))
      for (const one of list) commits.set(`${one.repo}@${one.sha}`, one);
  const sorted = [...commits.values()].sort(newestFirst);
  const counts = new Map<string, number>();
  for (const commit of sorted)
    for (const key of commit.keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return {
    repo,
    path,
    commits: sorted.map((one) => commitRef(index, one)),
    issues: [...counts]
      .sort(([a, x], [b, y]) => y - x || byCodeUnits(a, b))
      .flatMap(([key, count]) => {
        const issue = issueRef(index, key);
        return issue ? [{ issue, commits: count }] : [];
      }),
  };
}

/** Files whose path holds `text` (case aside), most changed first. */
export function matchingFiles(
  index: LinkIndex,
  text: string,
  limit = 20,
): FileRef[] {
  const needle = text.toLowerCase();
  const out: FileRef[] = [];
  for (const [at, commits] of index.commitsOfFile) {
    const [repo, path] = [
      at.slice(0, at.indexOf('|')),
      at.slice(at.indexOf('|') + 1),
    ];
    if (!path.toLowerCase().includes(needle)) continue;
    out.push({
      repo,
      path,
      commits: commits.length,
      lastAt: commits[0]?.at ?? 0,
      current: index.atHead.has(at),
      issues: index.issuesOfFile.get(at)?.size ?? 0,
    });
  }
  return out
    .sort(
      (a, b) =>
        b.issues - a.issues ||
        b.commits - a.commits ||
        byCodeUnits(a.path, b.path),
    )
    .slice(0, limit);
}

// ── Topics ───────────────────────────────────────────────────────────

/** A topic's id: `epic:PAY-1`, `component:PAY/Checkout`, `label:payments`. */
export const topicId = (kind: TopicKind, name: string, project?: string) =>
  kind === 'component' ? `component:${project}/${name}` : `${kind}:${name}`;

interface TopicIssues {
  kind: TopicKind;
  name: string;
  issues: string[];
}

/** The issues of each topic: an epic's children, a component's or label's issues. Once per index. */
function topicIssues(index: LinkIndex): Map<string, TopicIssues> {
  if (index.topicIssues) return index.topicIssues;
  const out = new Map<string, TopicIssues>();
  const add = (id: string, kind: TopicKind, name: string, key: string) => {
    const one = out.get(id) ?? { kind, name, issues: [] };
    one.issues.push(key);
    out.set(id, one);
  };
  for (const issue of index.issues.values()) {
    if (issue.epicKey && index.issues.has(issue.epicKey))
      add(
        topicId('epic', issue.epicKey),
        'epic',
        index.issues.get(issue.epicKey)!.summary,
        issue.key,
      );
    for (const component of issue.components)
      add(
        topicId('component', component, issue.project),
        'component',
        component,
        issue.key,
      );
    for (const label of issue.labels)
      add(topicId('label', label), 'label', label, issue.key);
  }
  index.topicIssues = out;
  return out;
}

/** A topic as listed: its issues' and commits' counts, and when it last moved. */
function topicOf(index: LinkIndex, id: string, one: TopicIssues): Topic {
  const commits = commitsOfAll(index, one.issues);
  // A loop, not Math.max(...): an epic can have thousands.
  let lastAt = commits[0]?.at ?? 0;
  for (const key of one.issues)
    lastAt = Math.max(lastAt, index.issues.get(key)?.at ?? 0);
  return {
    id,
    kind: one.kind,
    name: one.name,
    issues: one.issues.length,
    commits: commits.length,
    lastAt,
  };
}

/** Every topic, the ones with most linked code first; `filter` matches names. */
export function topics(index: LinkIndex, filter?: string): Topic[] {
  const needle = filter?.trim().toLowerCase() ?? '';
  return [...topicIssues(index)]
    .filter(([, one]) => !needle || one.name.toLowerCase().includes(needle))
    .map(([id, one]) => topicOf(index, id, one))
    .sort(
      (a, b) =>
        b.commits - a.commits ||
        b.issues - a.issues ||
        byCodeUnits(a.name, b.name),
    );
}

/** A topic whole: its issues, the code their commits changed, its releases and its timeline. */
export function topicPage(index: LinkIndex, id: string): TopicPage | null {
  const one = topicIssues(index).get(id);
  if (!one) return null;
  const keys = [...new Set(one.issues)].sort(byCodeUnits);
  const commits = commitsOfAll(index, keys);
  const issues = keys
    .flatMap((key) => {
      const issue = issueRef(index, key);
      return issue
        ? [{ issue, commits: index.commitsOf.get(key)?.length ?? 0 }]
        : [];
    })
    .sort(
      (a, b) =>
        (index.issues.get(b.issue.key)?.at ?? 0) -
          (index.issues.get(a.issue.key)?.at ?? 0) ||
        byCodeUnits(a.issue.key, b.issue.key),
    );
  return {
    topic: topicOf(index, id, one),
    issues,
    files: filesOf(index, commits),
    releases: releasesOf(index, commits, keys),
    timeline: timeline(index, keys),
  };
}

// ── Timeline ─────────────────────────────────────────────────────────

const isDone = (index: LinkIndex, name: string | null) =>
  !!name &&
  (index.categories.get(name.toLowerCase()) ??
    (DONE_NAME.test(name) ? 'done' : 'new')) === 'done';

/**
 * What happened to these issues, newest first: status moves (reopening
 * called out, a regression when a fix version had shipped by then), fix
 * version moves, their commits, and the releases that shipped them.
 */
export function timeline(
  index: LinkIndex,
  keys: readonly string[],
): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  const issueSource = (key: string, label: string) => ({
    kind: 'issue' as const,
    label: `${key} · ${label}`,
    issueKey: key,
  });
  for (const key of keys) {
    const issue = index.issues.get(key);
    if (!issue) continue;
    out.push({
      at: issue.at,
      kind: 'created',
      issueKey: key,
      text: `${key} created: ${issue.summary}`,
      source: issueSource(key, 'Created'),
    });
    for (const entry of index.changelogs.get(key) ?? []) {
      if (entry.field === 'status') {
        const reopened = isDone(index, entry.from) && !isDone(index, entry.to);
        const shipped = reopened
          ? issue.fixVersions
              .map((name) =>
                index.releases.find(name, { project: issue.project }),
              )
              .find((release) => {
                const at = release && index.releases.timeOf(release);
                return (
                  release?.released &&
                  at !== null &&
                  at !== undefined &&
                  at <= entry.at
                );
              })
          : undefined;
        out.push({
          at: entry.at,
          kind: reopened ? 'reopened' : 'status',
          issueKey: key,
          text: shipped
            ? `${key} reopened after ${shipped.name} shipped: ${entry.from} → ${entry.to}`
            : reopened
              ? `${key} reopened: ${entry.from} → ${entry.to}`
              : `${key}: ${entry.from ?? '—'} → ${entry.to ?? '—'}`,
          source: issueSource(key, 'Status'),
        });
      } else if (entry.field === 'Fix Version') {
        out.push({
          at: entry.at,
          kind: 'version',
          issueKey: key,
          text: entry.to
            ? `${key} planned for ${entry.to}${entry.from ? ` (was ${entry.from})` : ''}`
            : `${key} taken out of ${entry.from}`,
          source: issueSource(key, 'Fix version'),
        });
      }
    }
  }
  const commits = new Map<string, Commit>();
  for (const key of keys)
    for (const commit of index.commitsOf.get(key) ?? [])
      commits.set(`${commit.repo}@${commit.sha}`, commit);
  for (const commit of commits.values()) {
    out.push({
      at: commit.at,
      kind: 'commit',
      issueKey: commit.keys.find((key) => keys.includes(key)),
      text: commit.subject,
      source: {
        kind: 'commit',
        label: `${commit.sha.slice(0, 7)} · ${commit.repo}`,
        repo: commit.repo,
        sha: commit.sha,
      },
    });
  }
  for (const release of releasesOf(index, [...commits.values()], keys)) {
    if (!release.released || !release.date) continue;
    out.push({
      at: Date.parse(`${release.date}T00:00:00Z`),
      kind: 'release',
      text: `${release.name} released`,
      source: { kind: 'release', label: release.name },
    });
  }
  return out.sort(
    (a, b) =>
      b.at - a.at || byCodeUnits(a.kind, b.kind) || byCodeUnits(a.text, b.text),
  );
}

/** Most files a Who-knows count reads, the most changed first. */
const MAX_AUTHOR_FILES = 40;

/**
 * Who committed to the files these issues' commits changed: every commit
 * to those files (not shared ground many issues change), counted by author
 * (their email, else their name), most commits first, with the file each
 * changed most. Who knows that code, by the record alone.
 */
export function fileAuthors(
  index: LinkIndex,
  keys: readonly string[],
): FileAuthors {
  const files = filesOf(index, commitsOfAll(index, [...new Set(keys)]))
    .filter((file) => file.issues <= HUB_ISSUES)
    .slice(0, MAX_AUTHOR_FILES);
  const authors = new Map<
    string,
    {
      name: string | null;
      email: string | null;
      /** Each commit once, however many of the files it changed. */
      commits: Set<string>;
      lastAt: number;
      byFile: Map<string, number>;
    }
  >();
  for (const file of files) {
    for (const commit of index.commitsOfFile.get(
      fileKey(file.repo, file.path),
    ) ?? []) {
      const id = commit.email ?? commit.author;
      if (!id) continue;
      const one = authors.get(id) ?? {
        name: commit.author,
        email: commit.email,
        commits: new Set<string>(),
        lastAt: commit.at,
        byFile: new Map<string, number>(),
      };
      one.commits.add(`${commit.repo}@${commit.sha}`);
      one.lastAt = Math.max(one.lastAt, commit.at);
      one.byFile.set(file.path, (one.byFile.get(file.path) ?? 0) + 1);
      authors.set(id, one);
    }
  }
  return {
    files: files.length,
    authors: [...authors.values()]
      .map((one) => {
        const [topFile, topFileCommits] = [...one.byFile].sort(
          ([a, x], [b, y]) => y - x || byCodeUnits(a, b),
        )[0];
        return {
          name: one.name,
          email: one.email,
          commits: one.commits.size,
          lastAt: one.lastAt,
          topFile,
          topFileCommits,
        };
      })
      .sort(
        (a, b) =>
          b.commits - a.commits ||
          b.lastAt - a.lastAt ||
          byCodeUnits(a.email ?? a.name ?? '', b.email ?? b.name ?? ''),
      ),
  };
}

/**
 * The issues related to each of these by evidence (they name each other,
 * or their commits changed the same files), strongest first, as an issue's
 * Code lists them.
 */
export function relatedOfMany(
  index: LinkIndex,
  keys: readonly string[],
): Record<string, RelatedIssue[]> {
  return Object.fromEntries(
    [...new Set(keys)].map((key) => [key, relatedTo(index, key)]),
  );
}

/** Each author's newest commit, by their email, else their name. */
export function lastCommits(index: LinkIndex): AuthorLastCommit[] {
  const last = new Map<string, AuthorLastCommit>();
  for (const commit of index.commits) {
    const id = commit.email ?? commit.author;
    if (!id || last.has(id)) continue;
    // Commits are newest first: the first seen is the newest.
    last.set(id, { name: commit.author, email: commit.email, at: commit.at });
  }
  return [...last.values()];
}
