// Triage's suggestions, as a query
// (docs/plans/triage-suggestions.md): what is stored in relay.db (issues,
// their links and the keys their text names, the reporter's history, the
// issue search), gathered and handed to the pure functions that decide
// (shared/triage/suggest.ts). Answered by main, later, in slices.

import type { Person } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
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
  me: () => string | null;
  now: () => number;
}

const keysOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((key): key is string => typeof key === 'string')
    : [];

export function createTriageQueries(deps: TriageQueryDeps): TriageQueries {
  // An issue's similar issues, while nothing was written since.
  const similarKept = new Map<
    string,
    { version: number; similar: SimilarIssue[] }
  >();
  const similarOf = (issue: TriageRecord, now: number): SimilarIssue[] => {
    const version = deps.triage.version();
    const kept = similarKept.get(issue.key);
    if (kept?.version === version) return kept.similar;
    const text = deps.triage.issueText(issue.key);
    if (!text) return [];
    const similar = similarIssues({
      issue,
      text,
      neighbours: deps.triage.neighbours(queryTerms(text), NEIGHBOURS),
      linked: new Set(deps.links([issue.key]).get(issue.key) ?? []),
      now,
    });
    // A few issues at a time: Triage shows one.
    if (similarKept.size > 50) similarKept.clear();
    similarKept.set(issue.key, { version, similar });
    return similar;
  };
  return {
    triageSuggestions: async ({ keys }) => {
      const asked = [...new Set(keysOf(keys))].slice(0, MAX_KEYS);
      const now = deps.now();
      const records = deps.triage.records(asked);
      const present = [...records.keys()];
      const links = deps.links(present);
      const { names, namedBy } = deps.mentions(present);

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
        relatedKeys.set(key, list);
      }
      const others = deps.triage.records([
        ...new Set([...relatedKeys.values()].flat().map((one) => one.key)),
      ]);
      const me = deps.me();
      const openEpics = deps.openEpics();
      const dismissed = deps.triage.dismissed(present);
      const history = new Map<string, TriageRecord[]>();
      const assignable = new Map<string, Person[]>();
      const data: TriageSuggestions = {};

      // Similar issues: for the one issue open only (docs/plans/duplicates.md).
      const openSimilar =
        present.length === 1 ? similarOf(records.get(present[0])!, now) : [];
      // In slices: hundreds of issues, each a search and its project's
      // history, would hold main (and every window) for seconds.
      await eachInSlices(present, (key) => {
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
          assignable: assignable.get(project) ?? [],
          similar,
          dismissed: dismissed.filter((one) => one.key === key),
        });
      });
      return {
        data,
        syncedAt: null,
        dependsOn: [topics.triage(), topics.search(), topics.list('epics')],
      };
    },
  };
}
