import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { usePlaybooksPage } from '../hooks/usePlaybooksPage';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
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
    <RulesPageLayout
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
          onOpenMenu={() =>
            void page.playbooksMenu.show([
              {
                label: 'New Playbook',
                run: () => void runCommand('playbooks.new', undefined),
              },
            ])
          }
        />
      }
      list={<PlaybooksListContainer page={page} />}
      footer={null}
      overlay={
        page.confirm && (
          <ConfirmPresenter
            title="Delete playbook?"
            detail={`“${page.confirm.name}” goes, and any playbook that runs it loses that step. Undo puts both back.`}
            confirmLabel="Delete"
            onConfirm={() => page.confirm && page.deleteNow(page.confirm)}
            onCancel={page.cancelConfirm}
          />
        )
      }
    />
  );
}
