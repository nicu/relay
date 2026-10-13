import {
  EmptyPanelPresenter,
  type EmptyPanelKind,
} from '../presenters/EmptyPanelPresenter';

/**
 * Kept for the callers not yet moved to `EmptyPanelPresenter`, which holds
 * the copy now; delete once none import it.
 */
export function EmptyPanelContainer({ kind }: { kind: EmptyPanelKind }) {
  return <EmptyPanelPresenter kind={kind} />;
}
