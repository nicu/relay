// The code index's run (docs/plans/code-index.md › Engine): every linked
// repository's files at HEAD (`git ls-tree`), parsed only when their blob
// is new, then the graph built from all of them and written whole.
// Electron-free: the code index's utility process runs it (worker.ts), and
// so do tests, on a real repository.

import { buildCodeGraph } from '../../shared/code/build';
import {
  DETECTORS,
  detectorsKey,
  type Detector,
} from '../../shared/code/detectors';
import type {
  CodeGrammar,
  FileFacts,
  IndexedFile,
} from '../../shared/code/types';
import { canonicalJson } from '../../shared/knowledge/hash';
import type { CodeIndexRepository, CodeRun } from '../db/code-index';
import { isBinary, isExcluded } from '../knowledge/sources/git-files';
import { gitLines, readBlobs } from '../knowledge/sources/git-stream';
import { extractFacts, grammarOf } from './extract';

/** A file larger than this isn't parsed: generated, or data. */
export const MAX_CODE_BYTES = 512 * 1024;
/** Blobs read from git at once, by their total size. */
const BATCH_BYTES = 8 * 1024 * 1024;

/** Generated files by name: minified bundles, designer and generated C#. */
const GENERATED =
  /(\.min\.js|\.bundle\.js|\.generated\.\w+|\.g\.cs|\.g\.i\.cs|\.Designer\.cs|\.d\.ts)$/i;

export interface CodeRepoInput {
  name: string;
  path: string;
}

export interface CodeIndexProgress {
  label: string;
  done: number;
  total: number;
}

export interface CodeIndexResult {
  run: CodeRun;
  rebuilt: boolean;
  /** Repositories git couldn't read, each with why. */
  errors: { repo: string; error: string }[];
}

/** Whether the index parses the file at `path` (of `size` bytes). */
export function indexesFile(path: string, size: number): CodeGrammar | null {
  if (size > MAX_CODE_BYTES || isExcluded(path) || GENERATED.test(path))
    return null;
  return grammarOf(path);
}

const EMPTY: FileFacts = { symbols: [], imports: [], calls: [], detected: [] };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Indexes `repos`: unless `force`, nothing runs when every repository is
 * at the head the last run read (and the detectors are the same).
 */
export async function runCodeIndex({
  repository,
  repos,
  now,
  onProgress,
  force = false,
  detectors = DETECTORS,
  signal,
}: {
  repository: CodeIndexRepository;
  repos: readonly CodeRepoInput[];
  now: () => number;
  onProgress?: (progress: CodeIndexProgress) => void;
  force?: boolean;
  detectors?: readonly Detector[];
  signal?: AbortSignal;
}): Promise<CodeIndexResult> {
  const startedAt = now();
  const version = detectorsKey(detectors);
  const errors: CodeIndexResult['errors'] = [];

  // 1. Where each repository is.
  const heads: { name: string; path: string; head: string }[] = [];
  for (const repo of repos) {
    try {
      const [head] = await gitLines(repo.path, ['rev-parse', 'HEAD'], {
        signal,
      });
      if (head) heads.push({ name: repo.name, path: repo.path, head });
    } catch (error) {
      errors.push({ repo: repo.name, error: messageOf(error) });
    }
  }
  const inputs = canonicalJson({ heads, version });
  const last = repository.lastRun();
  if (!force && last && last.inputs === inputs)
    return { run: last, rebuilt: false, errors };

  // 2. Their files at HEAD, and which blobs are new.
  const files: {
    repo: string;
    path: string;
    blob: string;
    grammar: CodeGrammar;
    size: number;
  }[] = [];
  for (const repo of heads) {
    onProgress?.({ label: `Listing ${repo.name}`, done: 0, total: 0 });
    const records = await gitLines(
      repo.path,
      ['ls-tree', '-r', '-l', '-z', repo.head],
      {
        separator: '\0',
        signal,
      },
    );
    for (const record of records) {
      // `<mode> <type> <blob> <size>\t<path>`
      const tab = record.indexOf('\t');
      const [, type, blob, size] = record.slice(0, tab).split(/\s+/);
      const path = record.slice(tab + 1);
      if (type !== 'blob') continue;
      const grammar = indexesFile(path, Number(size));
      if (grammar)
        files.push({
          repo: repo.name,
          path,
          blob,
          grammar,
          size: Number(size),
        });
    }
  }
  const cached = repository.cachedBlobs(version);
  const missing = new Map<string, (typeof files)[number]>();
  for (const file of files)
    if (!cached.has(`${file.blob}:${file.grammar}`))
      missing.set(`${file.blob}:${file.grammar}`, file);

  // 3. Parse what's new, a batch of blobs at a time.
  const todo = [...missing.values()];
  let done = 0;
  const folderOf = new Map(heads.map((one) => [one.name, one.path]));
  for (let at = 0; at < todo.length;) {
    const batch: typeof todo = [];
    let bytes = 0;
    while (
      at < todo.length &&
      (batch.length === 0 || bytes + todo[at].size <= BATCH_BYTES)
    ) {
      bytes += todo[at].size;
      batch.push(todo[at++]);
    }
    // A batch reads from one repository at a time.
    const byRepo = new Map<string, typeof batch>();
    for (const file of batch)
      byRepo.set(file.repo, [...(byRepo.get(file.repo) ?? []), file]);
    for (const [repo, list] of byRepo) {
      const blobs = await readBlobs(
        folderOf.get(repo)!,
        list.map((one) => one.blob),
        signal,
      );
      for (const file of list) {
        const bytes = blobs.get(file.blob);
        let facts: FileFacts = EMPTY;
        if (bytes && !isBinary(bytes)) {
          try {
            facts =
              (await extractFacts(
                file.path,
                bytes.toString('utf8'),
                detectors,
              )) ?? EMPTY;
          } catch {
            // A file the parser can't read is indexed as empty.
          }
        }
        repository.saveBlob(file.blob, file.grammar, version, facts);
        done++;
        onProgress?.({ label: `Parsing ${repo}`, done, total: todo.length });
      }
    }
  }

  // 4. The graph, from every file's facts.
  onProgress?.({ label: 'Linking code', done: 0, total: 0 });
  const indexed: IndexedFile[] = files.map((file) => ({
    repo: file.repo,
    path: file.path,
    facts: repository.blobFacts(file.blob, file.grammar) ?? EMPTY,
  }));
  const graph = buildCodeGraph(indexed);
  const run: CodeRun = {
    inputs,
    startedAt,
    finishedAt: now(),
    files: files.length,
    parsed: todo.length,
    symbols: graph.nodes.filter((node) => node.kind === 'symbol').length,
    edges: graph.edges.filter((edge) => edge.kind !== 'contains').length,
    routes: graph.nodes.filter((node) => node.kind === 'route').length,
  };
  onProgress?.({ label: 'Saving the code index', done: 0, total: 0 });
  repository.writeIndex(
    heads,
    files.map(({ repo, path, blob }) => ({ repo, path, blob })),
    graph,
    run,
  );
  return { run, rebuilt: true, errors };
}
