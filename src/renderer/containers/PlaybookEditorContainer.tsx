import { usePlaybooksCursor } from '../hooks/usePlaybooksCursor';
import { useStore } from '../hooks/useStore';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PlaybookEditorPanelContainer } from './PlaybookEditorPanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/** The Playbooks page's right panel: the open playbook's editor. */
export function PlaybookEditorContainer() {
  const cursor = usePlaybooksCursor();
  const playbook = useStore('playbooks').find(
    (one) => one.id === cursor.current,
  );
  if (!playbook) {
    return (
      <MessagePresenter
        title="No playbook open"
        detail="Pick a playbook in the list, or start a new one."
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
