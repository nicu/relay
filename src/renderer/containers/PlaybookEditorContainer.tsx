import { usePlaybooksCursor } from '../hooks/usePlaybooksCursor';
import { useStore } from '../hooks/useStore';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { PlaybookEditorPanelContainer } from './PlaybookEditorPanelContainer';

/** The Playbooks page's right panel: the open playbook's editor. */
export function PlaybookEditorContainer() {
  const cursor = usePlaybooksCursor();
  const playbook = useStore('playbooks').find(
    (one) => one.id === cursor.current,
  );
  if (!playbook) {
    // Nothing open: the empty panel.
    return <EmptyPanelPresenter kind="playbook" />;
  }
  return (
    <PlaybookEditorPanelContainer
      key={playbook.id}
      playbook={playbook}
      focusEditor={cursor.focusEditor}
    />
  );
}
