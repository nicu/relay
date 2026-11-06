import { parseJql, type JqlUnsupported } from '../../shared/jql';
import type { JqlFilterState } from '../hooks/useJqlFilter';
import type { FilterNoteView } from '../presenters/IssueFilterBarPresenter';

/** `“status WAS Done” (Relay keeps no history…)`, each clause Jira answers. */
const clauses = (unsupported: JqlUnsupported[]) =>
  unsupported.map((item) => `“${item.clause}” (${item.reason})`).join(', ');

/**
 * The line under the filter bar for its JQL: what can't be read in what's
 * typed (`draft`, while it's written) or in what runs, else what only Jira
 * answers: being asked, or out of reach (the issues that may match show).
 */
export function jqlNote(
  jql: JqlFilterState,
  draft: string | null,
): FilterNoteView | undefined {
  if (draft !== null) {
    if (!draft.trim()) return undefined;
    const parsed = parseJql(draft);
    if (parsed.ok) return undefined;
    return {
      tone: 'error',
      text: parsed.error.message,
      code: { text: draft, mark: parsed.error },
    };
  }
  if (!jql.jql) return undefined;
  if (jql.error) {
    return {
      tone: 'error',
      text: jql.error.message,
      code: { text: jql.jql, mark: jql.error },
    };
  }
  if (jql.asking) {
    return {
      tone: 'info',
      text: `Asking Jira about ${clauses(jql.unsupported)}; meanwhile, the issues that may match.`,
    };
  }
  if (jql.partial) {
    return {
      tone: 'info',
      text: `Only Jira answers ${clauses(jql.unsupported)}, and it can’t be reached: showing the issues that may match.`,
    };
  }
  return undefined;
}
