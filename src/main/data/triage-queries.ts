// Triage's suggestions, as a query
// (docs/plans/triage-suggestions.md): what is stored in relay.db (issues,
// their links and the keys their text names, the reporter's history, the
// issue search) and what product knowledge relates (code, its authors),
// gathered and handed to the pure functions that decide
// (shared/triage/suggest.ts). Answered by main, later:
// knowledge runs in its own process, so the read worker can't answer these.

import type { Snapshot } from '../../shared/data/models';
import type { Person } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import { matchAuthors } from '../../shared/code-authors';
import type { FileAuthors, RelatedIssue } from '../../shared/knowledge/api';
import {
  HISTORY_DAYS,
  suggestTriage,
  type RelatedVia,
  type TriageRecord,
  type TriageSuggestions,
} from '../../shared/triage/suggest';
import type { TriageRepository } from '../db/triage';
import type { Queries } from './queries';
import { eachInSlices } from './slices';
import {
  NEIGHBOURS,
  queryTerms,
  similarIssues,
  withMeaning,
  type SimilarIssue,
} from '../../shared/triage/duplicates';

export type TriageQueries = Pick<Queries, 'triageSuggestions'>;

const DAY = 86_400_000;
/** Most issues one read suggests for: Triage's list at most. */
const MAX_KEYS = 600;

export interface TriageQueryDeps {
  triage: TriageRepository;
  /** Each issue's Jira links (the other issues' keys). */
  links: (keys: readonly string[]) => Map<string, string[]>;
  /** The keys each issue's text names, and those whose text names it. */
  mentions: (keys: readonly string[]) => {
    names: Map<string, string[]>;
    namedBy: Map<string, string[]>;
  };
  /** The open epics of the followed projects. */
  openEpics: () => { key: string; summary: string }[];
  /** Everyone the app has seen: whom commit authors are. */
  people: () => Person[];
  me: () => string | null;
  now: () => number;
  /** Product knowledge: issues related by code, and who wrote that code. */
  related: (
    keys: string[],
  ) => Promise<Snapshot<Record<string, RelatedIssue[]>>>;
  fileAuthors: (groups: string[][]) => Promise<Snapshot<FileAuthors[]>>;
  /**
   * With an embedding model (product knowledge's reader process): the issues
   * whose summary is nearest a text in meaning, and the model's floor. None:
   * words alone.
   */
  meaning?: () => {
    issues(
      text: string,
      limit: number,
      key?: string,
    ): Promise<{ key: string; similarity: number }[]>;
    minSimilarity: number;
  } | null;
}

const keysOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((key): key is string => typeof key === 'string')
    : [];

/**
 * How long the people commit authors are matched against are kept: reading
 * them all takes a few hundred ms on a big site, too much for every read.
 */
const PEOPLE_KEPT_MS = 60_000;

const unknown = <T>(read: Promise<Snapshot<T>>, fallback: T) =>
  read.then((snap) => snap.data).catch(() => fallback);

export function createTriageQueries(deps: TriageQueryDeps): TriageQueries {
  // An issue's similar issues, while nothing was written since.
  // (and while meaning is as it was: a model added or removed reads again).
  const similarKept = new Map<
    string,
    { version: number; meaning: boolean; similar: SimilarIssue[] }
  >();
  const similarOf = async (
    issue: TriageRecord,
    now: number,
  ): Promise<SimilarIssue[]> => {
    const version = deps.triage.version();
    const meaning = deps.meaning?.() ?? null;
    const kept = similarKept.get(issue.key);
    if (kept?.version === version && kept.meaning === !!meaning)
      return kept.similar;
    const text = deps.triage.issueText(issue.key);
    if (!text) return [];
    const byWords = deps.triage.neighbours(queryTerms(text), NEIGHBOURS);
    // A model that fails (a damaged file) leaves words working.
    const hits = meaning
      ? await meaning
          .issues(text.summary, NEIGHBOURS, issue.key)
          .catch(() => [])
      : [];
    const neighbours = withMeaning(byWords, hits, (keys) =>
      deps.triage.texts(keys),
    );
    const similar = similarIssues({
      issue,
      text,
      neighbours,
      linked: new Set(deps.links([issue.key]).get(issue.key) ?? []),
      now,
      ...(meaning && hits.length > 0
        ? { meaningFloor: meaning.minSimilarity }
        : {}),
    });
    // A few issues at a time: Triage shows one.
    if (similarKept.size > 50) similarKept.clear();
    similarKept.set(issue.key, { version, meaning: !!meaning, similar });
    return similar;
  };
  let kept: { at: number; people: Person[] } | null = null;
  const people = () => {
    const now = deps.now();
    if (!kept || now - kept.at > PEOPLE_KEPT_MS)
      kept = { at: now, people: deps.people() };
    return kept.people;
  };
  return {
    triageSuggestions: async ({ keys }) => {
      const asked = [...new Set(keysOf(keys))].slice(0, MAX_KEYS);
      const now = deps.now();
      const records = deps.triage.records(asked);
      const present = [...records.keys()];
      const links = deps.links(present);
      const { names, namedBy } = deps.mentions(present);
      // Knowledge: related by code (and the keys commits name), once for all.
      const byCode = await unknown(deps.related(present), {});

      // Each issue's related keys and how, its closest tie first.
      const relatedKeys = new Map<string, { key: string; via: RelatedVia }[]>();
      for (const key of present) {
        const list: { key: string; via: RelatedVia }[] = [];
        const add = (other: string, via: RelatedVia) => {
          if (other !== key && !list.some((one) => one.key === other))
            list.push({ key: other, via });
        };
        for (const other of links.get(key) ?? []) add(other, 'link');
        for (const other of names.get(key) ?? []) add(other, 'names');
        for (const other of namedBy.get(key) ?? []) add(other, 'namedBy');
        for (const one of byCode[key] ?? []) {
          add(
            one.issue.key,
            one.why.includes('files')
              ? 'code'
              : one.why.includes('names')
                ? 'names'
                : 'namedBy',
          );
        }
        relatedKeys.set(key, list);
      }
      const others = deps.triage.records([
        ...new Set([...relatedKeys.values()].flat().map((one) => one.key)),
      ]);

      // Who wrote the code of each issue's related issues.
      const groups = present.map((key) =>
        (relatedKeys.get(key) ?? []).map((one) => one.key),
      );
      const authorsOf = await unknown(
        deps.fileAuthors(groups),
        [] as FileAuthors[],
      );
      const everyone = people();
      const me = deps.me();
      const openEpics = deps.openEpics();
      const dismissed = deps.triage.dismissed(present);
      const history = new Map<string, TriageRecord[]>();
      const assignable = new Map<string, Person[]>();
      const data: TriageSuggestions = {};

      // Similar issues: for the one issue open only (docs/plans/duplicates.md).
      const openSimilar =
        present.length === 1
          ? await similarOf(records.get(present[0])!, now)
          : [];
      // In slices: hundreds of issues, each a search and its project's
      // history, would hold main (and every window) for seconds.
      await eachInSlices(present, (key, index) => {
        const issue = records.get(key)!;
        const project = issue.projectKey;
        if (!history.has(project)) {
          history.set(
            project,
            deps.triage.projectRecords(project, now - HISTORY_DAYS * DAY),
          );
          assignable.set(project, deps.triage.assignees(project));
        }
        // Similar issues: only for the issue open in the panel (one key),
        // never for every row of the list, and cached until the data
        // changes (docs/plans/duplicates.md).
        const similar = present.length === 1 ? openSimilar : [];
        const authors = authorsOf[index]?.authors ?? [];
        data[key] = suggestTriage({
          issue,
          me,
          now,
          related: (relatedKeys.get(key) ?? []).flatMap((one) => {
            const other = others.get(one.key);
            return other ? [{ issue: other, via: one.via }] : [];
          }),
          history: history.get(project) ?? [],
          openEpics,
          authors: matchAuthors(authors, everyone),
          assignable: assignable.get(project) ?? [],
          similar,
          dismissed: dismissed.filter((one) => one.key === key),
        });
      });
      return {
        data,
        syncedAt: null,
        dependsOn: [
          topics.triage(),
          topics.search(),
          topics.knowledge(),
          topics.list('epics'),
        ],
      };
    },
  };
}
