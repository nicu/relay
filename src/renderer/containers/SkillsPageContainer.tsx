import { useAutomationViews } from '../hooks/useAutomationViews';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useSkillsPage } from '../hooks/useSkillsPage';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { startCleanText } from '../../shared/skills';
import {
  SKILL_FILTERS,
  skillImportRows,
  importChecklistView,
} from '../view-models/skillsPage';
import { SkillsListContainer } from './SkillsListContainer';

/**
 * Assistant › Skills (page `skills`): the ordered skill list with its
 * filter, ⋯ import, export, Restore defaults and Start clean, drag to
 * reorder, and the skill commands (⌘N, ⌘D, ⌘⌫), like the Rules page. The
 * editor is in the right panel (`SkillEditorContainer`).
 */
export function SkillsPageContainer() {
  const { shortcutFor } = usePlatform();
  const page = useSkillsPage();
  const { importing } = page;
  const views = useAutomationViews('skills');
  return (
    <ListPageLayout
      testId="skills-page"
      header={
        <ListPageHeaderPresenter
          title="Skills"
          count={page.all.length}
          newLabel="New skill"
          newShortcut={shortcutFor('automation.new')}
          onNew={() => void runCommand('automation.new', { kind: 'skill' })}
          menuLabel="Skills"
          menuOpen={page.skillsMenu.open}
          menuButtonRef={page.skillsMenu.buttonRef}
          onOpenMenu={page.openSkillsMenu}
          views={views}
          filter={{
            label: 'Show skills',
            options: SKILL_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      body={<KeyedListLayout list={<SkillsListContainer page={page} />} />}
      overlay={
        <>
          {importing.state && (
            <ImportChecklistPresenter
              title="Import skills"
              fileName={importing.state.preview.fileName}
              view={importChecklistView(
                skillImportRows(
                  importing.state.preview,
                  importing.state.chosen,
                ),
                ['skill', 'skills'],
              )}
              onToggle={importing.toggle}
              onApply={page.applyImport}
              onCancel={importing.close}
            />
          )}
          {page.confirmStart && (
            <ConfirmPresenter
              title="Remove the default skills?"
              detail={startCleanText()}
              confirmLabel="Remove defaults"
              onConfirm={page.confirmStartClean}
              onCancel={page.cancelConfirm}
            />
          )}
        </>
      }
    />
  );
}
