import { errorActions, type ErrorEntry } from '../../shared/errors';
import { errorCommands } from '../hooks/useErrorsPage';
import { usePlatform } from '../hooks/usePlatform';
import {
  ErrorDetailPresenter,
  type ErrorDetailAction,
} from '../presenters/ErrorDetailPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { errorDetailFacts } from '../view-models/errorsPage';

/** One error in full, with what can be done about it, each a command. */
export function ErrorDetailContainer({ error }: { error: ErrorEntry | null }) {
  const { shortcutFor } = usePlatform();
  if (!error) {
    return (
      <MessagePresenter
        title="No error selected"
        detail="Pick one in the list to read it in full."
      />
    );
  }
  const can = errorActions(error);
  const actions: ErrorDetailAction[] = [
    ...(can.issue
      ? [
          {
            label: `Open ${can.issue}`,
            icon: 'external' as const,
            onClick: () => errorCommands.openIssue(error),
          },
        ]
      : []),
    ...(can.opId !== null
      ? [
          {
            label: 'Retry',
            icon: 'refused' as const,
            onClick: () => errorCommands.retry(error),
          },
          {
            label: 'Discard',
            icon: 'trash' as const,
            onClick: () => errorCommands.discard(error),
          },
        ]
      : []),
    ...(can.plugin
      ? [
          {
            label: 'Restart Plugin',
            icon: 'plug' as const,
            onClick: () => errorCommands.restartPlugin(error),
          },
        ]
      : []),
    {
      label: 'Copy Details',
      icon: 'copy' as const,
      shortcut: shortcutFor('errors.copySelected'),
      onClick: () => errorCommands.copy(error),
    },
  ];
  return (
    <ErrorDetailPresenter
      message={error.message}
      facts={errorDetailFacts(error)}
      payload={error.details.payload}
      actions={actions}
    />
  );
}
