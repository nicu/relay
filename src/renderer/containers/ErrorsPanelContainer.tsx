import { runCommand } from '../hooks/useCommands';
import { useErrorsCursor } from '../hooks/useErrorsCursor';
import { usePlatform } from '../hooks/usePlatform';
import { Icon } from '../primitives';
import { errorTools } from '../view-models/errorsPage';
import { ErrorDetailContainer } from './ErrorDetailContainer';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { PagePanelContainer } from './PagePanelContainer';
import { useError } from '../data/useErrors';

/**
 * The Errors page's right side: the selected error in full, and what can be
 * done about it on the toolbar (Open, for the issue it was about).
 */
export function ErrorsPanelContainer() {
  const cursor = useErrorsCursor();
  const { shortcutFor } = usePlatform();
  const id = cursor.current ? Number(cursor.current) : null;
  const read = useError(id);
  const error = read.data?.items[0] ?? null;
  // The open error still loading: nothing yet, not "No error selected".
  if (!error && id !== null && read.status === 'loading') return null;
  if (!error) return <EmptyPanelPresenter kind="error" />;
  const page = {
    label: 'Error',
    lead: <Icon name="warning" size="sm" />,
    body: <ErrorDetailContainer error={error} />,
    padded: true,
    // What can be done about it: the toolbar's, each a command.
    tools: errorTools(error).map(({ command, ...tool }) => ({
      ...tool,
      command,
      shortcut: shortcutFor(command),
      onClick: () => void runCommand(command, undefined),
    })),
  };
  return <PagePanelContainer page={page} />;
}
