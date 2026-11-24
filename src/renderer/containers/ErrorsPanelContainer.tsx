import { runCommand } from '../hooks/useCommands';
import { useErrorsCursor } from '../hooks/useErrorsCursor';
import { usePlatform } from '../hooks/usePlatform';
import { Icon } from '../primitives';
import { errorTools } from '../view-models/errorsPage';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { ErrorDetailContainer } from './ErrorDetailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { useError } from '../data/useErrors';

/**
 * The Errors page's right panel: the selected error in full, what can be
 * done about it on the toolbar, and, when it was about an issue, that issue
 * as My work's panel shows it.
 */
export function ErrorsPanelContainer() {
  const cursor = useErrorsCursor();
  const { shortcutFor } = usePlatform();
  const id = cursor.current ? Number(cursor.current) : null;
  const error = useError(id).data?.entries[0] ?? null;
  const page = {
    label: 'Error',
    lead: <Icon name="warning" size="sm" />,
    body: <ErrorDetailContainer error={error} />,
    padded: true,
    // What can be done about it: the toolbar's, each a command.
    tools: error
      ? errorTools(error).map(({ command, ...tool }) => ({
          ...tool,
          shortcut: shortcutFor(command),
          onClick: () => void runCommand(command, undefined),
        }))
      : [],
  };
  const selected = error?.key ?? null;
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected)}
      reset={cursor.current}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
        />
      )}
    />
  );
}
