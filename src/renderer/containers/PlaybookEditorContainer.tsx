import { usePlaybooksCursor } from '../hooks/usePlaybooksCursor';
import { useStore } from '../hooks/useStore';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { PlaybookEditorPanelContainer } from './PlaybookEditorPanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/** The Playbooks page's right panel: the open playbook's editor. */
export function PlaybookEditorContainer() {
  const cursor = usePlaybooksCursor();
  const playbook = useStore('playbooks').find(
    (one) => one.id === cursor.current,
  );
  if (!playbook) {
    // Nothing open: the empty panel, under the editor's own header row.
    return (
      <SidePanelSwitchContainer
        firstLabel="Playbook"
        details={(sideSwitch) => (
          <EmptyPanelPresenter kind="playbook" sideSwitch={sideSwitch} />
        )}
      />
    );
  }
  return (
    <SidePanelSwitchContainer
      firstLabel="Playbook"
      reset={playbook.id}
      details={(sideSwitch) => (
        <PlaybookEditorPanelContainer
          key={playbook.id}
          playbook={playbook}
          focusEditor={cursor.focusEditor}
          sideSwitch={sideSwitch}
        />
      )}
    />
  );
}
