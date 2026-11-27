import { useAutomationViews } from '../hooks/useAutomationViews';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { usePlaybooksPage } from '../hooks/usePlaybooksPage';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { playbookImportRows } from '../view-models/playbooksPage';
import { importChecklistView } from '../view-models/skillsPage';
import { PlaybooksListContainer } from './PlaybooksListContainer';

/**
 * The Playbooks page (page `playbooks`, docs/plans/playbooks.md ›
 * Playbooks): the ordered list, drag to reorder, and the playbook commands
 * (⌘N, ⌘D, ⌘⌫), ⋯ import and export, like the Skills page. The editor is in the right panel
 * (`PlaybookEditorContainer`).
 */
export function PlaybooksPageContainer() {
  const { shortcutFor } = usePlatform();
  const page = usePlaybooksPage();
  const { importing } = page;
  const views = useAutomationViews('playbooks');
  return (
    <ListPageLayout
      testId="playbooks-page"
      header={
        <ListPageHeaderPresenter
          title="Playbooks"
          count={page.all.length}
          newLabel="New playbook"
          newShortcut={shortcutFor('automation.new')}
          onNew={() => void runCommand('automation.new', { kind: 'playbook' })}
          menuLabel="Playbooks"
          menuOpen={page.playbooksMenu.open}
          menuButtonRef={page.playbooksMenu.buttonRef}
          onOpenMenu={page.openPlaybooksMenu}
          views={views}
        />
      }
      body={<KeyedListLayout list={<PlaybooksListContainer page={page} />} />}
      overlay={
        importing.state && (
          <ImportChecklistPresenter
            title="Import playbooks"
            fileName={importing.state.preview.fileName}
            view={importChecklistView(
              playbookImportRows(
                importing.state.preview,
                importing.state.chosen,
              ),
              ['playbook', 'playbooks'],
            )}
            onToggle={importing.toggle}
            onApply={page.applyImport}
            onCancel={importing.close}
          />
        )
      }
    />
  );
}
