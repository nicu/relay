import { byCodeUnits, canonicalJson, idOf, stableHash } from './hash';
import type {
  Extractors,
  GitCommitContent,
  JiraIssueContent,
  KnowledgeSet,
  Passage,
  PassageDraft,
  SourceItem,
} from './types';

/** An extractor broke its contract: a bug in the extractor, never in the data. */
export class ExtractorError extends Error {}

const byId = <T extends { id: string }>(a: T, b: T) => byCodeUnits(a.id, b.id);

/** How often a projection reports progress, in items. */
const PROGRESS_EVERY = 500;

/**
 * The index from the log (docs/plans/product-knowledge.md): the latest
 * version of every item the extractors read, split into passages for
 * search, each with the state of its issue or commit. Pure: the same items
 * and extractors give the same passages, in the same order, whatever order
 * they came in.
 */
export function project(
  items: readonly SourceItem[],
  extractors: Extractors,
  onProgress?: (progress: {
    label: string;
    done: number;
    total: number;
  }) => void,
): KnowledgeSet {
  const sortedItems = [...items].sort(byId);
  for (let i = 1; i < sortedItems.length; i++) {
    if (sortedItems[i].id === sortedItems[i - 1].id) {
      throw new Error(`The log gave ${sortedItems[i].id} twice`);
    }
  }
  const issues = new Map<string, JiraIssueContent>();
  const commits = new Map<string, GitCommitContent>();
  for (const item of sortedItems) {
    if (item.kind === 'jira.issue') issues.set(item.content.key, item.content);
    if (item.kind === 'git.commit') {
      commits.set(`${item.content.repo}@${item.content.sha}`, item.content);
    }
  }

  const itemExtractors = [...extractors.items].sort(byId);
  const passages = new Map<string, Passage>();
  for (const [at, item] of sortedItems.entries()) {
    const done = at + 1;
    if (done % PROGRESS_EVERY === 0 || done === sortedItems.length) {
      onProgress?.({
        label: 'Reading issues, comments, commits and docs',
        done,
        total: sortedItems.length,
      });
    }
    for (const extractor of itemExtractors) {
      if (!extractor.kinds.includes(item.kind)) continue;
      for (const draft of extractor.extract(item).passages ?? []) {
        const passage = toPassage(item.id, draft, issues, commits);
        if (passages.has(passage.id)) {
          throw new ExtractorError(
            `${extractor.id} gave ${item.id} › ${draft.locator} twice`,
          );
        }
        passages.set(passage.id, passage);
      }
    }
  }
  return { passages: [...passages.values()].sort(byId) };
}

function toPassage(
  itemId: string,
  draft: PassageDraft,
  issues: Map<string, JiraIssueContent>,
  commits: Map<string, GitCommitContent>,
): Passage {
  const { issueKey, commit, ...rest } = draft;
  const issue = issueKey ? issues.get(issueKey) : undefined;
  const commitContent = commit
    ? commits.get(`${commit.repo}@${commit.sha}`)
    : undefined;
  return {
    ...rest,
    id: idOf('passage', itemId, draft.locator),
    itemId,
    context: {
      ...(issue && {
        issue: {
          key: issue.key,
          category: issue.status.category,
          resolution: issue.resolution,
          fixVersions: [...issue.fixVersions].sort(byCodeUnits),
          project: issue.project,
        },
      }),
      ...(commit && {
        commit: { ...commit, mainline: commitContent?.mainline ?? false },
      }),
    },
  };
}

/** An item's content hash: what decides whether the log gets a new version. */
export const itemHash = (item: SourceItem) => stableHash(canonicalJson(item));

/**
 * The log's hash from each latest item's id and content hash, so it can be
 * worked out from stored hashes without reading the items.
 */
export const logHash = (entries: readonly { id: string; hash: string }[]) =>
  stableHash(
    [...entries]
      .sort(byId)
      .map((entry) => `${entry.id}\u0000${entry.hash}`)
      .join('\n'),
  );

/** The extractors' ids and versions: what their output depends on. */
export const extractorsHash = (extractors: Extractors) =>
  stableHash(
    canonicalJson(
      extractors.items
        .map((one) => `item:${one.id}@${one.version}`)
        .sort(byCodeUnits),
    ),
  );

/** One hash of a whole set: equal sets, equal hashes. */
export const knowledgeHash = (set: KnowledgeSet) =>
  stableHash(canonicalJson(set));
