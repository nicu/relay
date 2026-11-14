// Triage's dismissed suggestions (docs/plans/triage-suggestions.md): local
// only, undone by taking the dismissal back. Nothing reaches Jira; what
// Accept does is the real verb's own write (issueSetField, issueAssign,
// issueRelationAdd).

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { isTriageKind } from '../../shared/triage/suggest';
import type { TriageRepository } from '../db/triage';
import type { MutationImpl } from './mutations';

type TriageMutationName = Extract<MutationName, `triage${string}`>;

export type TriageMutations = {
  [M in TriageMutationName]: MutationImpl<MutationParams<M>>;
};

const KIND_WORDS = {
  epic: 'epic',
  assignee: 'assignee',
  sameWords: 'same-words match',
} as const;

export function createTriageMutations(deps: {
  triage: Pick<TriageRepository, 'dismiss' | 'undismiss' | 'dismissed'>;
  now?: () => number;
}): TriageMutations {
  const now = deps.now ?? Date.now;
  const checked = (params: MutationParams<'triageDismiss'>) => {
    if (!isTriageKind(params.kind)) {
      throw new Error(`${String(params.kind)} isn’t a kind of suggestion.`);
    }
    if (!params.key || !params.value) {
      throw new Error('A dismissal needs an issue and a value.');
    }
    return {
      key: params.key,
      kind: params.kind,
      value: params.value,
      label: params.label ?? params.value,
    };
  };
  const has = (one: ReturnType<typeof checked>) =>
    deps.triage
      .dismissed([one.key])
      .some((row) => row.kind === one.kind && row.value === one.value);
  return {
    triageDismiss: {
      run: (params) => deps.triage.dismiss(checked(params), now()),
      undoable: (params) => {
        const one = checked(params);
        if (has(one)) return null;
        return {
          label: `Dismiss the suggested ${KIND_WORDS[one.kind]} of ${one.key}`,
          done: `Dismissed ${one.label} for ${one.key}`,
          capture: () => () => deps.triage.undismiss(one),
          apply: () => deps.triage.dismiss(one, now()),
        };
      },
    },
  };
}
