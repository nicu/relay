// Evidence turned down (docs/plans/product-knowledge.md › 10): a possible
// regression marked Not related stays local, and undo takes the mark back.
// Nothing reaches Jira.

import type { MutationParams } from '../../shared/data/mutations';
import type { EvidenceRepository } from '../db/evidence';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

export interface EvidenceMutations {
  regressionDismiss: MutationImpl<MutationParams<'regressionDismiss'>>;
}

export function createEvidenceMutations(deps: {
  evidence: EvidenceRepository;
  now?: () => number;
}): EvidenceMutations {
  const { evidence } = deps;
  const now = deps.now ?? Date.now;
  const dismiss = ({ key, otherKey }: MutationParams<'regressionDismiss'>) =>
    evidence.put({
      kind: 'regression',
      issueKey: key,
      otherKey,
      dismissedAt: now(),
    });

  return {
    regressionDismiss: {
      run: dismiss,
      undoable: (params): UndoPlan | null => {
        const { key, otherKey } = params;
        if (evidence.get('regression', key, otherKey)) return null;
        return {
          label: `Mark ${otherKey} not related to ${key}`,
          done: `${otherKey} isn’t suggested as a regression of ${key} again`,
          capture: () => () => evidence.remove('regression', key, otherKey),
          apply: () => dismiss(params),
        };
      },
    },
  };
}
