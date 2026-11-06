import { useErrorsCursor } from '../hooks/useErrorsCursor';
import { Icon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { ErrorDetailContainer } from './ErrorDetailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { useError } from '../data/useErrors';

/**
 * The Errors page's right panel: the selected error in full and, when it was
 * about an issue, that issue as My work's panel shows it.
 */
export function ErrorsPanelContainer() {
  const cursor = useErrorsCursor();
  const id = cursor.current ? Number(cursor.current) : null;
  const error = useError(id).data?.entries[0] ?? null;
  const page = {
    label: 'Error',
    lead: <Icon name="warning" size="sm" />,
    body: <ErrorDetailContainer error={error} />,
    padded: true,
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
