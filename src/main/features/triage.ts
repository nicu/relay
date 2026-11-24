// Triage's suggestions as commands (docs/plans/triage-suggestions.md): each
// takes explicit targets and runs the real verb with the suggested value
// (the epic change, the assignment, a Duplicate link), so the outbox,
// offline and undo are what they are for any change. Dismissing is a local
// write of its own. A window resolves its selection to keys; MCP, plugins
// and rules call these the same way.

import type { CommandContext } from '../core/commands';
import type { AppContext } from '../core/context';
import type { Write, WriteCall } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { TriageAccepted } from '../../shared/commands';
import {
  acceptable,
  type TriageKind,
  type TriageSuggestion,
} from '../../shared/triage/suggest';
import { listed } from '../../shared/format';
import { untaken } from '../../shared/pages';

/** Jira's link type for a duplicate: "duplicates" from the newer issue. */
const DUPLICATE = { type: 'Duplicate', side: 'outward' as const };

/** The write that accepts a suggestion: the real verb, with its value. */
export function acceptCall(
  key: string,
  suggestion: TriageSuggestion,
): WriteCall {
  switch (suggestion.kind) {
    case 'epic':
      return {
        mutation: 'issueSetField',
        params: { key, field: 'epic', value: suggestion.value },
      };
    case 'assignee':
      return {
        mutation: 'issueAssign',
        params: {
          key,
          accountId: suggestion.value,
          ...(suggestion.person
            ? {
                person: {
                  name: suggestion.person.name,
                  ...(suggestion.person.avatarUrl
                    ? { avatarUrl: suggestion.person.avatarUrl }
                    : {}),
                },
              }
            : {}),
        },
      };
    case 'sameWords':
      return {
        mutation: 'issueRelationAdd',
        params: { key, otherKey: suggestion.value, ...DUPLICATE },
      };
  }
}

const KIND_NAMES: Record<TriageKind, string> = {
  epic: 'epic',
  assignee: 'assignee',
  sameWords: 'duplicate',
};

export function registerTriage(
  context: AppContext,
  deps: { write: Write; queries: Queries },
) {
  const { commands } = context;
  const { write, queries } = deps;

  const suggestionsOf = async (keys: readonly string[]) =>
    (await runQuery(queries, 'triageSuggestions', { keys: [...keys] })).data;

  /** The suggestion of that kind now, that value when one is named. */
  const find = async (key: string, kind: TriageKind, value?: string) => {
    const all = (await suggestionsOf([key]))[key] ?? [];
    const found = all.find(
      (one) =>
        one.kind === kind && (value === undefined || one.value === value),
    );
    if (!found) {
      throw new Error(
        value
          ? `${value} isn’t a suggested ${KIND_NAMES[kind]} of ${key} any more.`
          : `${key} has no suggested ${KIND_NAMES[kind]}.`,
      );
    }
    return found;
  };

  const acceptOne = async (
    key: string,
    kind: TriageKind,
    value: string | undefined,
    origin: CommandContext,
  ): Promise<TriageAccepted> => {
    const suggestion = await find(key, kind, value);
    const call = acceptCall(key, suggestion);
    // One write by name: its own undo step, labelled as that verb labels it.
    write(call.mutation as never, call.params as never, {
      record: !!origin.window,
    });
    return {
      accepted: [
        { key, kind, value: suggestion.value, label: suggestion.label },
      ],
      refused: [],
    };
  };

  /**
   * Every Epic and Assignee suggestion of these issues (only those of
   * `kind`, when named), one undo step.
   */
  const acceptAll = async (
    keys: readonly string[],
    origin: CommandContext,
    kind?: TriageKind,
  ): Promise<TriageAccepted> => {
    const unique = [...new Set(keys)];
    const all = await suggestionsOf(unique);
    const planned = unique.flatMap((key) =>
      acceptable(all[key] ?? [])
        .filter((suggestion) => !kind || suggestion.kind === kind)
        .map((suggestion) => ({ key, suggestion })),
    );
    const outcome: TriageAccepted = { accepted: [], refused: [] };
    if (planned.length === 0) return outcome;
    const results = write.all(
      planned.map(({ key, suggestion }) => acceptCall(key, suggestion)),
      {
        record: !!origin.window,
        step: () => {
          const issues = [...new Set(planned.map(({ key }) => key))];
          const what =
            issues.length === 1 ? issues[0] : `${issues.length} issues`;
          return {
            label: `Accept suggestions for ${what}`,
            done: `Accepted suggestions for ${what}`,
          };
        },
      },
    );
    planned.forEach(({ key, suggestion }, index) => {
      const result = results[index];
      if (typeof result === 'object') {
        outcome.refused.push({ key, error: result.error });
      } else {
        outcome.accepted.push({
          key,
          kind: suggestion.kind,
          value: suggestion.value,
          label: suggestion.label,
        });
      }
    });
    return outcome;
  };

  commands.handle('triage.accept', ({ key, kind, value }, origin) =>
    acceptOne(key, kind, value, origin),
  );
  // One row: its suggestion (a missing one says so); a selection: each
  // that has one, one undo step.
  commands.handle('triage.acceptEpic', ({ key, keys }, origin) =>
    keys && keys.length > 1
      ? acceptAll(keys, origin, 'epic')
      : acceptOne(keys?.[0] ?? key, 'epic', undefined, origin),
  );
  commands.handle('triage.acceptAssignee', ({ key, keys }, origin) =>
    keys && keys.length > 1
      ? acceptAll(keys, origin, 'assignee')
      : acceptOne(keys?.[0] ?? key, 'assignee', undefined, origin),
  );
  // Named issues, else every issue Triage lists (the page's ⇧⌥Y).
  commands.handle('triage.acceptAll', async (params, origin) =>
    acceptAll(
      params?.keys ??
        (await runQuery(queries, 'issueList', { view: 'triage' })).data
          .filter(untaken)
          .map((issue) => issue.key),
      origin,
    ),
  );
  commands.handle('triage.acceptSuggestions', ({ key, keys }, origin) =>
    acceptAll(keys && keys.length > 0 ? keys : [key], origin),
  );

  commands.handle('triage.dismiss', async ({ key, kind, value }, origin) => {
    const suggestion = await find(key, kind, value);
    write(
      'triageDismiss',
      { key, kind, value: suggestion.value, label: suggestion.label },
      { record: !!origin.window },
    );
  });
  // The row's Epic and Assignee suggestions, or the selection's: one undo
  // step.
  commands.handle(
    'triage.dismissSuggestions',
    async ({ key, keys }, origin) => {
      const targets = [...new Set(keys && keys.length > 0 ? keys : [key])];
      const all = await suggestionsOf(targets);
      const shown = targets.flatMap((one) =>
        acceptable(all[one] ?? []).map((suggestion) => ({
          key: one,
          suggestion,
        })),
      );
      if (shown.length === 0) return;
      const what =
        targets.length === 1 ? targets[0] : `${targets.length} issues`;
      write.all(
        shown.map(({ key: one, suggestion }) => ({
          mutation: 'triageDismiss' as const,
          params: {
            key: one,
            kind: suggestion.kind,
            value: suggestion.value,
            label: suggestion.label,
          },
        })),
        {
          record: !!origin.window,
          step: () => ({
            label: `Dismiss suggestions for ${what}`,
            done:
              targets.length === 1
                ? `Dismissed ${listed(shown.map(({ suggestion }) => suggestion.label))} for ${what}`
                : `Dismissed suggestions for ${what}`,
          }),
        },
      );
    },
  );
}
