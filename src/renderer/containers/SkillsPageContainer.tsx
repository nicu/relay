import { skillDeleteText } from '../../shared/skill-edit';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useSkillsPage } from '../hooks/useSkillsPage';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { startCleanText } from '../../shared/skills';
import { SKILL_FILTERS, skillImportRows } from '../view-models/skillsPage';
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
  const { importing, confirm } = page;
  return (
    <RulesPageLayout
      header={
        <ListPageHeaderPresenter
          title="Skills"
          count={page.all.length}
          newLabel="New skill"
          newShortcut={shortcutFor('skills.new')}
          onNew={() => void runCommand('skills.new', undefined)}
          menuLabel="Skills"
          menuOpen={page.skillsMenu.open}
          menuButtonRef={page.skillsMenu.buttonRef}
          onOpenMenu={page.openSkillsMenu}
          filter={{
            label: 'Show skills',
            options: SKILL_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      list={<SkillsListContainer page={page} />}
      footer={null}
      overlay={
        <>
          {importing.state && (
            <ImportChecklistPresenter
              title="Import skills"
              fileName={importing.state.preview.fileName}
              noun={['skill', 'skills']}
              rows={skillImportRows(
                importing.state.preview,
                importing.state.chosen,
              )}
              onToggle={importing.toggle}
              onApply={page.applyImport}
              onCancel={importing.close}
            />
          )}
          {confirm?.kind === 'delete' && (
            <ConfirmPresenter
              title="Delete skill?"
              detail={skillDeleteText(confirm.skill)}
              confirmLabel="Delete"
              onConfirm={() => page.deleteNow(confirm.skill)}
              onCancel={page.cancelConfirm}
            />
          )}
          {confirm?.kind === 'startClean' && (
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
