// Triage's suggestions and Inbox's Quiet reviewer, as queries
// (docs/plans/triage-suggestions.md): what is stored in relay.db (issues,
// their links and the keys their text names, the reporter's history, the
// issue search) and what product knowledge relates (code, its authors),
// gathered and handed to the pure functions that decide
// (shared/triage/suggest.ts, shared/waiting.ts). Answered by main, later:
// knowledge runs in its own process, so the read worker can't answer these.

import type { Snapshot } from '../../shared/data/models';
import type { Person } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import { matchAuthors } from '../../shared/code-authors';
import type { FileAuthors, RelatedIssue } from '../../shared/knowledge/api';
import { STOP_WORDS, stem, tokens } from '../../shared/knowledge/words';
import {
  HISTORY_DAYS,
  suggestTriage,
  type RelatedVia,
  type SameWordsHit,
  type TriageRecord,
  type TriageSuggestions,
} from '../../shared/triage/suggest';
import type { WaitingOn } from '../../shared/waiting';
import type { TriageRepository } from '../db/triage';
import type { Queries } from './queries';
import type { WaitingReader } from './waiting';

export type TriageQueries = Pick<Queries, 'triageSuggestions' | 'waitingOn'>;

const DAY = 86_400_000;
/** Most issues one read suggests for: Triage's list at most. */
const MAX_KEYS = 600;
/** How many issues the summary's words find before the bar. */
const SEARCH_HITS = 20;
/** How many people Who else knows lists. */
const OTHERS = 3;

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
  waiting: WaitingReader;
}

const keysOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((key): key is string => typeof key === 'string')
    : [];

/** The words of a summary worth searching: no stop words, no one-letter ones. */
export function summaryWords(summary: string): string[] {
  const seen = new Set<string>();
  return tokens(summary)
    .map((token) => token.text.toLowerCase())
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
    .filter((word) => !seen.has(stem(word)) && !!seen.add(stem(word)));
}

/** The words of `summary` (as written there) whose stem is one of `stems`. */
function wordsIn(summary: string, stems: ReadonlySet<string>): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens(summary)) {
    const word = token.text.toLowerCase();
    const root = stem(word);
    if (stems.has(root) && !seen.has(root)) {
      seen.add(root);
      found.push(token.text);
    }
  }
  return found;
}

const unknown = <T>(read: Promise<Snapshot<T>>, fallback: T) =>
  read.then((snap) => snap.data).catch(() => fallback);

export function createTriageQueries(deps: TriageQueryDeps): TriageQueries {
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
      const people = deps.people();
      const me = deps.me();
      const openEpics = deps.openEpics();
      const dismissed = deps.triage.dismissed(present);
      const history = new Map<string, TriageRecord[]>();
      const assignable = new Map<string, Person[]>();
      const data: TriageSuggestions = {};

      present.forEach((key, index) => {
        const issue = records.get(key)!;
        const project = issue.projectKey;
        if (!history.has(project)) {
          history.set(
            project,
            deps.triage.projectRecords(project, now - HISTORY_DAYS * DAY),
          );
          assignable.set(project, deps.triage.assignees(project));
        }
        // Same words: the summary's words over every stored summary.
        const words = summaryWords(issue.summary);
        const stems = new Set(words.map(stem));
        const matches = deps.triage.summaryMatches(words, SEARCH_HITS);
        const found = deps.triage.records(matches.map((one) => one.key));
        const sameWords: SameWordsHit[] = matches.flatMap((one) => {
          const hit = found.get(one.key);
          return hit
            ? [
                {
                  issue: hit,
                  score: one.score,
                  words: wordsIn(hit.summary, stems),
                },
              ]
            : [];
        });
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
          authors: matchAuthors(authors, people),
          assignable: assignable.get(project) ?? [],
          sameWords,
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

    waitingOn: async ({ key }) => {
      const waiting = deps.waiting([key]).get(key) ?? null;
      if (!waiting) {
        return { data: null, syncedAt: null, dependsOn: [topics.knowledge()] };
      }
      // Who else knows its code: most commits to the files of the issue in
      // review (or the blocker) and the issues it links.
      const on = waiting.issue.key;
      const group = [
        ...new Set([
          key,
          on,
          ...(deps.links([key, on]).get(key) ?? []),
          ...(deps.links([on]).get(on) ?? []),
        ]),
      ];
      const [authors] = await unknown(deps.fileAuthors([group]), []);
      const me = deps.me();
      const others = matchAuthors(authors?.authors ?? [], deps.people())
        .filter(
          (one) => one.person.id !== waiting.person.id && one.person.id !== me,
        )
        .slice(0, OTHERS);
      const data: WaitingOn = { ...waiting, others };
      return {
        data,
        syncedAt: null,
        dependsOn: [topics.knowledge(), topics.issue(key)],
      };
    },
  };
}
