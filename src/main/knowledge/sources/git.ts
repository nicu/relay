// Git ingest for Product knowledge (docs/plans/product-knowledge.md §7,
// stream B): each linked repository's default branch, read into the
// knowledge log as `git.commit`, `git.tag` and `git.file` items. Runs
// without Electron; integration wires it to a sync and the indexer.
//
// - `createGitKnowledgeSource(deps)` → `{ sync({ repos, signal?, onProgress? }) }`:
//   appends what changed since the last sync, repository by repository;
//   one that's missing or isn't a git repository is reported in `errors`
//   and the others still run.
// - `gitStateTopic(repoName)`: where a repository's cursor is kept
//   (`knowledge:git:<name>`, through `deps.state`, which a
//   `SyncStateRepository` satisfies).
//
// Per repository, deterministically (the same repository state gives the
// same items, byte for byte):
// - the default branch: `origin/HEAD`'s target, else `main`, `master`,
//   else the current branch;
// - every commit it contains (`git:<repo>@<12 hex>`, full shas inside),
//   with its files (`--name-status`, renames; a merge's against its first
//   parent) and `firstTag`, the earliest release tag by date that contains
//   it; the first sync reads the whole history, later ones what's new, and
//   commits whose `firstTag` a new or moved tag changes, which get a new version;
// - release tags (`releaseName`), as `git:<repo>#tag/<name>`;
// - files knowledge reads (`git-files.ts`) at the branch's tip
//   (`git:<repo>#HEAD/<path>`), only those whose blob changed; one gone gets
//   a version with `deleted: true`;
// - files at each release tag that changed since the release before
//   (`git:<repo>#<tag>/<path>`; every file read at the first), once.

import { redactSecrets } from '../../../shared/knowledge/redact';
import { existsSync } from 'node:fs';
import {
  compareReleaseNames,
  releaseName,
} from '../../../shared/knowledge/releases-names';
import type {
  GitCommitContent,
  IdentityRef,
  ItemOf,
  SourceItem,
} from '../../../shared/knowledge/types';
import type { Repository } from '../../../shared/assistant';
import { git, NO_DRIVERS } from '../../assistant/tools/run';
import type { KnowledgeRepository } from '../../db/knowledge';
import { mapLimit } from '../../jira/worklogs';
import { isBinary, MAX_FILE_BYTES, readsFile } from './git-files';
import { gitLines, gitRecords, readBlobs } from './git-stream';

/** Where each repository's cursor lives: a `SyncStateRepository` fits. */
export interface GitSourceState {
  cursor(topic: string): string | null;
  setCursor(topic: string, cursor: string | null): void;
}

export interface GitKnowledgeDeps {
  log: Pick<KnowledgeRepository, 'appendItems'>;
  state: GitSourceState;
  /** For each append's `ingestedAt`. */
  now: () => number;
}

export interface GitSyncProgress {
  /** `Reading relay-web · 1,240 of 3,900 commits`. */
  label: string;
  done: number;
  total: number;
}

export interface GitSyncResult {
  /** Item versions appended to the log. */
  appended: number;
  /** Repositories that couldn't be read, with why. */
  errors: { repo: string; error: string }[];
}

export interface GitKnowledgeSource {
  sync(options: {
    repos: readonly Repository[];
    signal?: AbortSignal;
    onProgress?: (progress: GitSyncProgress) => void;
  }): Promise<GitSyncResult>;
}

export const gitStateTopic = (repo: string) => `knowledge:git:${repo}`;

/** What a sync remembers of a repository, for the next to read only what changed. */
interface RepoState {
  /** The default branch's tip, as last read. */
  head: string | null;
  /** Release tags as last read, by date. */
  tags: Tag[];
  /** Tags whose files were emitted. */
  tagFiles: string[];
  /** Files at HEAD as last emitted: path → blob (`!blob`: binary, not emitted). */
  files: Record<string, string>;
}

interface Tag {
  name: string;
  /** The commit it points to. */
  sha: string;
}

interface ReleaseTag extends Tag {
  at: number;
  release: string;
  tagger: IdentityRef | null;
}

interface TreeEntry {
  path: string;
  blob: string;
  size: number;
}

const EMPTY_STATE: RepoState = {
  head: null,
  tags: [],
  tagFiles: [],
  files: {},
};

const BATCH = 500;
/** Blob bytes held at once while reading files. */
const BLOB_BATCH_BYTES = 16 * 1024 * 1024;
const CONCURRENCY = 4;
const SHORT_SHA = 12;

const FIELD = '\x1f';
const END = '\x1d';
const RECORD = '\x1e';
const LOG_FORMAT = `--format=%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%ct%x1f%s%x1f%b%x1d`;

const count = new Intl.NumberFormat('en-US');

function readState(state: GitSourceState, repo: string): RepoState {
  const raw = state.cursor(gitStateTopic(repo));
  if (!raw) return EMPTY_STATE;
  try {
    return { ...EMPTY_STATE, ...(JSON.parse(raw) as Partial<RepoState>) };
  } catch {
    return EMPTY_STATE;
  }
}

/** Git's output, or an error with git's own words. */
async function gitOut(
  repo: string,
  args: string[],
  signal?: AbortSignal,
): Promise<string> {
  const result = await git(repo, args, signal);
  if (!result.ok)
    throw new Error(result.stderr.trim() || `git ${args[0]} failed`);
  return result.stdout;
}

/** The commit `rev` names, or null. */
async function commitOf(repo: string, rev: string, signal?: AbortSignal) {
  const result = await git(
    repo,
    ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`],
    signal,
  );
  return result.ok ? result.stdout.trim() || null : null;
}

/** The default branch's tip: `origin/HEAD`'s target, `main`, `master`, the current branch. */
async function defaultBranch(repo: string, signal?: AbortSignal) {
  const origin = await git(
    repo,
    ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'],
    signal,
  );
  const refs = [
    ...(origin.ok && origin.stdout.trim() ? [origin.stdout.trim()] : []),
    'refs/heads/main',
    'refs/heads/master',
    'HEAD',
  ];
  for (const ref of refs) {
    const sha = await commitOf(repo, ref, signal);
    if (sha) return sha;
  }
  return null;
}

/** `rev-list` of revisions given on stdin (`sha`, `^sha`), newest first. */
const revList = (repo: string, revs: string[], signal?: AbortSignal) =>
  gitLines(repo, ['rev-list', '--stdin'], {
    signal,
    input: `${revs.join('\n')}\n`,
  });

const identity = (email: string, name: string): IdentityRef | null =>
  email
    ? { kind: 'git', value: email.toLowerCase(), ...(name ? { name } : {}) }
    : null;

/** Release tags, by date, then version, then name. */
async function releaseTags(
  repo: string,
  signal?: AbortSignal,
): Promise<ReleaseTag[]> {
  const lines = await gitLines(
    repo,
    [
      'for-each-ref',
      `--format=%(refname)${FIELD}%(objectname)${FIELD}%(objecttype)${FIELD}%(*objectname)${FIELD}%(*objecttype)${FIELD}%(creatordate:unix)${FIELD}%(taggername)${FIELD}%(taggeremail)`,
      'refs/tags',
    ],
    { signal },
  );
  const tags: ReleaseTag[] = [];
  for (const line of lines) {
    const [ref, object, type, peeled, peeledType, date, name, email] =
      line.split(FIELD);
    const tagName = ref.replace(/^refs\/tags\//, '');
    const release = releaseName(tagName);
    const sha = peeled || object;
    if (!release || (peeled ? peeledType : type) !== 'commit') continue;
    tags.push({
      name: tagName,
      sha,
      at: Number(date) * 1000,
      release,
      tagger: identity((email ?? '').replace(/^<|>$/g, ''), name ?? ''),
    });
  }
  return tags.sort(
    (a, b) =>
      a.at - b.at ||
      compareReleaseNames(a.release, b.release) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

/** Where two tag lists first differ (name or commit). */
function divergence(before: readonly Tag[], after: readonly Tag[]) {
  let at = 0;
  while (
    at < before.length &&
    at < after.length &&
    before[at].name === after[at].name &&
    before[at].sha === after[at].sha
  )
    at++;
  return at;
}

/**
 * Each wanted commit's first release tag: a tag's range is what it contains
 * and no earlier tag does (`rev-list tag ^earlier…`), never per commit.
 */
async function firstTags(
  repo: string,
  tags: readonly ReleaseTag[],
  wanted: ReadonlySet<string>,
  signal?: AbortSignal,
) {
  const ranges = await mapLimit(
    tags.map((_, at) => at),
    CONCURRENCY,
    (at) =>
      revList(
        repo,
        [tags[at].sha, ...tags.slice(0, at).map((tag) => `^${tag.sha}`)],
        signal,
      ),
  );
  const first = new Map<string, string>();
  ranges.forEach((range, at) => {
    for (const sha of range)
      if (wanted.has(sha) && !first.has(sha)) first.set(sha, tags[at].name);
  });
  return first;
}

/** One record of `git log -z --name-status` with `LOG_FORMAT`. */
function parseCommit(record: string) {
  const end = record.indexOf(END);
  if (end < 0) return null;
  const [sha, parents, name, email, authored, committed, subject, body] = record
    .slice(0, end)
    .split(FIELD);
  if (!sha) return null;
  const files: GitCommitContent['files'] = [];
  const tokens = record.slice(end + 1).split('\0');
  for (let at = 0; at < tokens.length; at++) {
    const status = tokens[at].trim();
    if (!status) continue;
    const letter = status[0];
    if (letter === 'R' || letter === 'C') {
      const from = tokens[++at];
      const path = tokens[++at];
      files.push(
        letter === 'R' ? { path, change: 'R', from } : { path, change: 'A' },
      );
    } else {
      const path = tokens[++at];
      const change = letter === 'A' || letter === 'D' ? letter : 'M';
      files.push({ path, change });
    }
  }
  return {
    sha,
    parents: parents ? parents.split(' ') : [],
    author: identity(email ?? '', name ?? ''),
    authoredAt: Number(authored) * 1000,
    committedAt: Number(committed) * 1000,
    subject: subject ?? '',
    body: (body ?? '').trimEnd(),
    files,
  };
}

/** Every file at `rev` that knowledge reads, within the size cap. */
async function filesAt(
  repo: string,
  rev: string,
  signal?: AbortSignal,
): Promise<TreeEntry[]> {
  const lines = await gitLines(repo, ['ls-tree', '-r', '-l', '-z', rev], {
    signal,
    separator: '\0',
  });
  const entries: TreeEntry[] = [];
  for (const line of lines) {
    // `<mode> <type> <blob> <size>\t<path>`
    const tab = line.indexOf('\t');
    const [mode, type, blob, size] = line.slice(0, tab).split(/ +/);
    const path = line.slice(tab + 1);
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    if (Number(size) > MAX_FILE_BYTES || !readsFile(path)) continue;
    entries.push({ path, blob, size: Number(size) });
  }
  return entries;
}

/** Reads entries' blobs in batches of bounded size; `null` text: binary. */
async function eachText(
  repo: string,
  entries: readonly TreeEntry[],
  onBatch: (texts: { entry: TreeEntry; text: string | null }[]) => void,
  signal?: AbortSignal,
) {
  let at = 0;
  while (at < entries.length) {
    signal?.throwIfAborted();
    const batch: TreeEntry[] = [];
    let bytes = 0;
    while (
      at < entries.length &&
      (batch.length === 0 || bytes + entries[at].size <= BLOB_BATCH_BYTES)
    ) {
      bytes += entries[at].size;
      batch.push(entries[at++]);
    }
    const blobs = await readBlobs(
      repo,
      [...new Set(batch.map((entry) => entry.blob))],
      signal,
    );
    onBatch(
      batch.flatMap((entry) => {
        const bytes = blobs.get(entry.blob);
        if (!bytes) return [];
        // Secrets never enter the log (shared/knowledge/redact.ts).
        return [
          {
            entry,
            text: isBinary(bytes)
              ? null
              : redactSecrets(bytes.toString('utf8')),
          },
        ];
      }),
    );
  }
}

const fileItem = (
  repo: string,
  rev: string,
  path: string,
  occurredAt: number,
  blob: string,
  text: string,
  deleted = false,
): ItemOf<'git.file'> => ({
  id: `git:${repo}#${rev}/${path}`,
  source: 'git',
  kind: 'git.file',
  occurredAt,
  author: null,
  content: {
    repo,
    rev,
    path,
    blob,
    text,
    ...(deleted ? { deleted: true } : {}),
  },
});

export function createGitKnowledgeSource({
  log,
  state,
  now,
}: GitKnowledgeDeps): GitKnowledgeSource {
  return {
    async sync({ repos, signal, onProgress }) {
      let appended = 0;
      const errors: GitSyncResult['errors'] = [];
      const append = (items: readonly SourceItem[]) => {
        if (items.length > 0) appended += log.appendItems(items, now());
      };
      for (const repo of repos) {
        signal?.throwIfAborted();
        try {
          await syncRepo(repo, append, state, signal, onProgress);
        } catch (error) {
          if (signal?.aborted) throw error;
          errors.push({
            repo: repo.name,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return { appended, errors };
    },
  };
}

async function syncRepo(
  { name, path }: Repository,
  append: (items: readonly SourceItem[]) => void,
  store: GitSourceState,
  signal?: AbortSignal,
  onProgress?: (progress: GitSyncProgress) => void,
) {
  if (!existsSync(path))
    throw new Error(`${name}: the folder ${path} doesn't exist.`);
  const inside = await git(path, ['rev-parse', '--git-dir'], signal);
  if (!inside.ok) throw new Error(`${name}: ${path} isn't a git repository.`);
  const head = await defaultBranch(path, signal);
  if (!head) return; // No commits yet: nothing to read.
  const before = readState(store, name);
  const progress = (what: string, done: number, total: number) =>
    onProgress?.({
      label: `Reading ${name} · ${count.format(done)} of ${count.format(total)} ${what}`,
      done,
      total,
    });

  // Release tags.
  const tags = await releaseTags(path, signal);
  append(
    tags.map((tag): ItemOf<'git.tag'> => ({
      id: `git:${name}#tag/${tag.name}`,
      source: 'git',
      kind: 'git.tag',
      occurredAt: tag.at,
      author: tag.tagger,
      content: { repo: name, name: tag.name, sha: tag.sha },
    })),
  );

  // Commits: new since the last tip, and any whose first tag may have
  // changed (not in a tag both reads agree on).
  const known =
    before.head != null && (await commitOf(path, before.head, signal)) != null;
  let shas: string[];
  if (!known) shas = await revList(path, [head], signal);
  else {
    shas =
      before.head === head
        ? []
        : await revList(path, [head, `^${before.head}`], signal);
    const same = divergence(before.tags, tags);
    if (same < Math.max(before.tags.length, tags.length)) {
      const recheck = await revList(
        path,
        [head, ...tags.slice(0, same).map((tag) => `^${tag.sha}`)],
        signal,
      );
      shas = [...new Set([...shas, ...recheck])];
    }
  }

  /** When each path last changed: the latest commit date that touched it. */
  const touched = new Map<string, number>();
  if (shas.length > 0) {
    const first = await firstTags(path, tags, new Set(shas), signal);
    let batch: ItemOf<'git.commit'>[] = [];
    let done = 0;
    progress('commits', 0, shas.length);
    await gitRecords(
      path,
      [
        'log',
        '--no-walk=unsorted',
        '--stdin',
        '-z',
        '--name-status',
        '-M',
        '--diff-merges=first-parent',
        '--encoding=UTF-8',
        '--no-color',
        ...NO_DRIVERS,
        LOG_FORMAT,
      ],
      RECORD,
      (record) => {
        const commit = parseCommit(record);
        if (!commit) return;
        for (const file of commit.files)
          for (const one of [file.path, file.from])
            if (one && (touched.get(one) ?? 0) < commit.committedAt)
              touched.set(one, commit.committedAt);
        batch.push({
          id: `git:${name}@${commit.sha.slice(0, SHORT_SHA)}`,
          source: 'git',
          kind: 'git.commit',
          occurredAt: commit.authoredAt,
          author: commit.author,
          content: {
            repo: name,
            sha: commit.sha,
            parents: commit.parents,
            subject: commit.subject,
            body: commit.body,
            mainline: true,
            firstTag: first.get(commit.sha) ?? null,
            files: commit.files,
          },
        });
        done++;
        if (batch.length >= BATCH) {
          append(batch);
          batch = [];
          progress('commits', done, shas.length);
        }
      },
      { signal, input: `${shas.join('\n')}\n` },
    );
    append(batch);
    progress('commits', done, shas.length);
  }

  // Files at HEAD whose blob changed; those gone, deleted.
  const tipDate =
    Number(
      (await gitOut(path, ['log', '-1', '--format=%ct', head], signal)).trim(),
    ) * 1000;
  const changedAt = (file: string) => touched.get(file) ?? tipDate;
  const atHead = await filesAt(path, head, signal);
  const files: Record<string, string> = {};
  const changed: TreeEntry[] = [];
  for (const entry of atHead) {
    const was = before.files[entry.path];
    if (was === entry.blob || was === `!${entry.blob}`) files[entry.path] = was;
    else changed.push(entry);
  }
  let read = 0;
  progress('files', 0, changed.length);
  await eachText(
    path,
    changed,
    (texts) => {
      const items: ItemOf<'git.file'>[] = [];
      for (const { entry, text } of texts) {
        if (text == null) {
          files[entry.path] = `!${entry.blob}`;
          continue;
        }
        files[entry.path] = entry.blob;
        items.push(
          fileItem(
            name,
            'HEAD',
            entry.path,
            changedAt(entry.path),
            entry.blob,
            text,
          ),
        );
      }
      append(items);
      read += texts.length;
      progress('files', read, changed.length);
    },
    signal,
  );
  const present = new Set(atHead.map((entry) => entry.path));
  append(
    Object.keys(before.files)
      .filter(
        (file) => !present.has(file) && !before.files[file].startsWith('!'),
      )
      .sort()
      .map((file) =>
        fileItem(name, 'HEAD', file, changedAt(file), '', '', true),
      ),
  );

  // Files at each release tag not read yet: what changed since the release before.
  const emitted = new Set(before.tagFiles);
  const pending = tags.filter((tag) => !emitted.has(tag.name));
  for (const [done, tag] of pending.entries()) {
    signal?.throwIfAborted();
    progress('releases', done, pending.length);
    const previous = tags[tags.indexOf(tag) - 1];
    const changedSince = previous
      ? new Set(
          await gitLines(
            path,
            [
              'diff',
              '--name-only',
              '-z',
              '--no-renames',
              '--diff-filter=ACMRT',
              ...NO_DRIVERS,
              previous.sha,
              tag.sha,
            ],
            { signal, separator: '\0' },
          ),
        )
      : null;
    const entries = (await filesAt(path, tag.sha, signal)).filter(
      (entry) => !changedSince || changedSince.has(entry.path),
    );
    await eachText(
      path,
      entries,
      (texts) =>
        append(
          texts.flatMap(({ entry, text }) =>
            text == null
              ? []
              : [
                  fileItem(
                    name,
                    tag.name,
                    entry.path,
                    tag.at,
                    entry.blob,
                    text,
                  ),
                ],
          ),
        ),
      signal,
    );
    emitted.add(tag.name);
  }
  if (pending.length > 0) progress('releases', pending.length, pending.length);

  const after: RepoState = {
    head,
    tags: tags.map((tag) => ({ name: tag.name, sha: tag.sha })),
    tagFiles: tags.filter((tag) => emitted.has(tag.name)).map((t) => t.name),
    files,
  };
  store.setCursor(gitStateTopic(name), JSON.stringify(after));
}
