import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { usePlaybooksPage } from '../hooks/usePlaybooksPage';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { PlaybooksListContainer } from './PlaybooksListContainer';

/**
 * The Playbooks page (page `playbooks`, docs/plans/playbooks.md ›
 * Playbooks): the ordered list, drag to reorder, and the playbook commands
 * (⌘N, ⌘D, ⌘⌫), like the Skills page. The editor is in the right panel
 * (`PlaybookEditorContainer`).
 */
export function PlaybooksPageContainer() {
  const { shortcutFor } = usePlatform();
  const page = usePlaybooksPage();
  return (
    <ListPageLayout
      testId="playbooks-page"
      header={
        <ListPageHeaderPresenter
          title="Playbooks"
          count={page.all.length}
          newLabel="New playbook"
          newShortcut={shortcutFor('playbooks.new')}
          onNew={() => void runCommand('playbooks.new', undefined)}
          menuLabel="Playbooks"
          menuOpen={page.playbooksMenu.open}
          menuButtonRef={page.playbooksMenu.buttonRef}
          onOpenMenu={page.openPlaybooksMenu}
        />
      }
      body={<KeyedListLayout list={<PlaybooksListContainer page={page} />} />}
    />
  );
}
