// Triage's Suggested block as rows (docs/plans/triage-suggestions.md): one
// per Epic and Assignee suggestion, with its evidence sentences and the key
// that accepts it, then the similar issues, the words both name strong.

import type { Face } from '../../shared/data/models';
import type { TriageKind, TriageSuggestion } from '../../shared/triage/suggest';
import { statusKind } from '../../shared/workflow';
import type { RelatedView } from '../presenters/IssueRailPresenter';

/** An Epic or Assignee suggestion as its row draws it. */
export interface TriageSuggestionRow {
  kind: Exclude<TriageKind, 'sameWords'>;
  value: string;
  /** `Epic · Refunds v2`. */
  title: string;
  /** Its face (Assignee). */
  person?: Face;
  /** One sentence per source, issue keys in them. */
  evidence: string[];
}

/** An issue the summary's words found, as an issue row (Connections'). */
export interface SameWordsRow {
  key: string;
  /** Its row: its summary with the words both hold strong. */
  view: RelatedView;
}

export interface TriageBlockView {
  rows: TriageSuggestionRow[];
  sameWords: SameWordsRow[];
}

const TITLES = { epic: 'Epic', assignee: 'Assignee' } as const;

/** `text` cut into runs, each of `words` (any case, whole words) marked. */
export function markedRuns(
  text: string,
  words: readonly string[],
): { text: string; hit?: boolean }[] {
  const wanted = new Set(words.map((word) => word.toLowerCase()));
  const runs: { text: string; hit?: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (!wanted.has(match[0].toLowerCase())) continue;
    if (match.index > last) runs.push({ text: text.slice(last, match.index) });
    runs.push({ text: match[0], hit: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}

export function triageBlockView(
  suggestions: readonly TriageSuggestion[],
): TriageBlockView {
  const rows: TriageSuggestionRow[] = [];
  const sameWords: SameWordsRow[] = [];
  for (const one of suggestions) {
    if (one.kind === 'sameWords') {
      const status = one.status ?? { name: '', category: 'new' as const };
      sameWords.push({
        key: one.value,
        view: {
          key: one.value,
          summary: one.label,
          status: statusKind({ id: '', ...status }),
          runs: markedRuns(one.label, one.words ?? []),
          why: one.evidence.map((evidence) => evidence.text).join('\n'),
        },
      });
      continue;
    }
    rows.push({
      kind: one.kind,
      value: one.value,
      title: `${TITLES[one.kind]} · ${one.label}`,
      ...(one.person
        ? {
            person: {
              name: one.person.name,
              ...(one.person.avatarUrl
                ? { avatarUrl: one.person.avatarUrl }
                : {}),
            },
          }
        : {}),
      evidence: one.evidence.map((evidence) => evidence.text),
    });
  }
  return { rows, sameWords };
}
