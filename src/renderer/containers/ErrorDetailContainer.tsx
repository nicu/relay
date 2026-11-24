import type { ErrorEntry } from '../../shared/errors';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { ErrorDetailPresenter } from '../presenters/ErrorDetailPresenter';
import { errorDetailFacts } from '../view-models/errorsPage';

/** One error in full; what can be done about it is the panel's toolbar. */
export function ErrorDetailContainer({ error }: { error: ErrorEntry | null }) {
  if (!error) return <EmptyPanelPresenter kind="error" />;
  return (
    <ErrorDetailPresenter
      message={error.message}
      facts={errorDetailFacts(error)}
      payload={error.details.payload}
    />
  );
}
