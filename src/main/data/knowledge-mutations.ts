// Product knowledge's one write: a correction (docs/plans/product-knowledge.md
// §4.6). Local only, undoable: undo takes the correction back, and both
// re-index, so the projection always follows the corrections.

import type { MutationParams } from '../../shared/data/mutations';
import type { CorrectionBody } from '../../shared/knowledge/types';
import type { KnowledgeRepository } from '../db/knowledge';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

/** `Accept “3DS”`, `Record an answer`: imperative, for menus and ⌘K. */
function labelOf(body: CorrectionBody): string {
  switch (body.kind) {
    case 'concept.add':
      return `Add concept “${body.name}”`;
    case 'concept.accept':
      return 'Accept concept';
    case 'concept.reject':
      return 'Reject concept';
    case 'concept.rename':
      return `Rename concept to “${body.name}”`;
    case 'concept.alias':
      return body.remove
        ? `Remove alias “${body.alias}”`
        : `Add alias “${body.alias}”`;
    case 'concept.parent':
      return body.remove ? 'Remove parent' : 'Add parent';
    case 'concept.path':
      return body.remove ? 'Remove code path' : 'Add code path';
    case 'concept.merge':
      return 'Merge concepts';
    case 'conflict':
      return body.decision === 'confirmed'
        ? 'Confirm conflict'
        : 'Dismiss conflict';
    case 'answer':
      return 'Record answer';
  }
}

/** The past tense of a label, for the toast. */
const pastOf = (label: string) =>
  label
    .replace(/^Add /, 'Added ')
    .replace(/^Accept /, 'Accepted ')
    .replace(/^Reject /, 'Rejected ')
    .replace(/^Rename /, 'Renamed ')
    .replace(/^Remove /, 'Removed ')
    .replace(/^Merge /, 'Merged ')
    .replace(/^Confirm /, 'Confirmed ')
    .replace(/^Dismiss /, 'Dismissed ')
    .replace(/^Record /, 'Recorded ');

export function createKnowledgeMutations(deps: {
  repository: KnowledgeRepository;
  /** Rebuilds the projection (cheap when nothing else changed). */
  reindex: () => void;
  now: () => number;
  /** Who's correcting: the Jira account id. */
  me: () => string;
  newId: () => string;
}): { knowledgeCorrect: MutationImpl<MutationParams<'knowledgeCorrect'>> } {
  const plan = ({ body }: MutationParams<'knowledgeCorrect'>): UndoPlan => {
    // Made once per plan, so a redo records the same correction again.
    const correction = {
      id: deps.newId(),
      at: deps.now(),
      by: deps.me(),
      body,
    };
    const label = labelOf(body);
    return {
      label,
      done: pastOf(label),
      capture: () => () => {
        deps.repository.removeCorrection(correction.id);
        deps.reindex();
      },
      apply: () => {
        deps.repository.addCorrection(correction);
        deps.reindex();
      },
    };
  };
  return {
    knowledgeCorrect: {
      run: (params) => {
        const one = plan(params);
        one.capture();
        one.apply();
      },
      undoable: plan,
    },
  };
}
