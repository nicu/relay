import { buildGlossary } from './concepts';
import { byCodeUnits, canonicalJson, idOf, stableHash } from './hash';
import type {
  CodeEvidence,
  ConceptCandidate,
  Correction,
  Extractors,
  GitCommitContent,
  JiraIssueContent,
  KnowledgeSet,
  Mention,
  Passage,
  PassageDraft,
  ProjectionInputs,
  SourceItem,
  Statement,
} from './types';

/** An extractor broke its contract: a bug in the extractor, never in the data. */
export class ExtractorError extends Error {}

const byId = <T extends { id: string }>(a: T, b: T) => byCodeUnits(a.id, b.id);

/**
 * Product knowledge from the log (plan §7): the latest version of every
 * item, the extractors, and the user's corrections. Pure: the same inputs
 * give the same set, in the same order, whatever order they came in.
 *
 * 1. Item extractors read each item into passages, concept candidates and
 *    code evidence; passages get the state of their issue or commit.
 * 2. The glossary is built from the candidates and corrections.
 * 3. Passage extractors read each passage against the glossary into
 *    mentions and statements; code linkers tie code evidence to concepts.
 */
export function project(
  items: readonly SourceItem[],
  extractors: Extractors,
  corrections: readonly Correction[],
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
  const seen: { itemId: string; candidate: ConceptCandidate }[] = [];
  const codeDrafts: Omit<CodeEvidence, 'conceptIds'>[] = [];
  for (const item of sortedItems) {
    for (const extractor of itemExtractors) {
      if (!extractor.kinds.includes(item.kind)) continue;
      const output = extractor.extract(item);
      for (const passageDraft of output.passages ?? []) {
        const passage = toPassage(item.id, passageDraft, issues, commits);
        if (passages.has(passage.id)) {
          throw new ExtractorError(
            `${extractor.id} gave ${item.id} › ${passageDraft.locator} twice`,
          );
        }
        passages.set(passage.id, passage);
      }
      for (const candidate of output.candidates ?? []) {
        seen.push({ itemId: item.id, candidate });
      }
      for (const code of output.code ?? []) {
        codeDrafts.push({
          ...code,
          id: idOf(
            'code',
            item.id,
            code.repo,
            code.rev,
            code.path,
            code.line,
            code.kind,
            code.detail,
          ),
          itemId: item.id,
        });
      }
    }
  }

  const glossary = buildGlossary(seen, corrections);
  const known = new Set(
    glossary.concepts
      .filter((concept) => concept.state !== 'rejected')
      .map((concept) => concept.id),
  );

  const passageExtractors = [...extractors.passages].sort(byId);
  const mentions = new Map<string, Mention>();
  const statements = new Map<string, Statement>();
  const sortedPassages = [...passages.values()].sort(byId);
  for (const passage of sortedPassages) {
    for (const extractor of passageExtractors) {
      const output = extractor.extract(passage, glossary);
      for (const mention of output.mentions ?? []) {
        inBounds(extractor.id, passage, mention.start, mention.end);
        if (!known.has(mention.conceptId)) continue;
        const one = { ...mention, passageId: passage.id };
        mentions.set(canonicalJson(one), one);
      }
      for (const statement of output.statements ?? []) {
        inBounds(extractor.id, passage, statement.start, statement.end);
        if (
          passage.text.slice(statement.start, statement.end) !==
          statement.sentence
        ) {
          throw new ExtractorError(
            `${extractor.id}: a statement in ${passage.id} isn't its passage's words`,
          );
        }
        const id = idOf(
          'statement',
          passage.id,
          statement.start,
          statement.end,
          statement.kind,
        );
        statements.set(id, {
          ...statement,
          concepts: statement.concepts
            .filter((one) => known.has(one.conceptId))
            .sort((a, b) =>
              byCodeUnits(a.conceptId + a.role, b.conceptId + b.role),
            ),
          id,
          passageId: passage.id,
        });
      }
    }
  }

  const linkers = [...extractors.code].sort(byId);
  const code = codeDrafts
    .map((draft) => ({
      ...draft,
      conceptIds: [
        ...new Set(
          linkers.flatMap((linker) => linker.concepts(draft, glossary)),
        ),
      ]
        .filter((id) => known.has(id))
        .sort(byCodeUnits),
    }))
    .sort(byId);
  for (let i = 1; i < code.length; i++) {
    if (code[i].id === code[i - 1].id) {
      throw new ExtractorError(
        `Code evidence ${code[i].detail} at ${code[i].path}:${code[i].line} came twice`,
      );
    }
  }

  return {
    concepts: [...glossary.concepts],
    passages: sortedPassages,
    mentions: [...mentions.values()].sort(
      (a, b) =>
        byCodeUnits(a.passageId, b.passageId) ||
        a.start - b.start ||
        a.end - b.end ||
        byCodeUnits(a.conceptId, b.conceptId),
    ),
    statements: [...statements.values()].sort(byId),
    code,
  };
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

function inBounds(
  extractor: string,
  passage: Passage,
  start: number,
  end: number,
) {
  if (!(start >= 0 && end > start && end <= passage.text.length)) {
    throw new ExtractorError(
      `${extractor}: ${start}–${end} is outside ${passage.id}`,
    );
  }
}

/** The hashes that say whether a projection is current. */
export function projectionInputs(
  items: readonly SourceItem[],
  extractors: Extractors,
  corrections: readonly Correction[],
): ProjectionInputs {
  return {
    logHash: logHash(
      items.map((item) => ({ id: item.id, hash: itemHash(item) })),
    ),
    extractorsHash: extractorsHash(extractors),
    correctionsHash: correctionsHash(corrections),
  };
}

/** An item's content hash: what decides whether the log gets a new version. */
export const itemHash = (item: SourceItem) => stableHash(canonicalJson(item));

/**
 * The log's hash from each latest item's id and content hash, so main can
 * work it out from stored hashes without reading the items.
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
      [
        ...extractors.items.map((one) => `item:${one.id}@${one.version}`),
        ...extractors.passages.map((one) => `passage:${one.id}@${one.version}`),
        ...extractors.code.map((one) => `code:${one.id}@${one.version}`),
      ].sort(byCodeUnits),
    ),
  );

export const correctionsHash = (corrections: readonly Correction[]) =>
  stableHash(canonicalJson([...corrections].sort(byId)));

/** One hash of a whole set: equal sets, equal hashes. */
export const knowledgeHash = (set: KnowledgeSet) =>
  stableHash(canonicalJson(set));
