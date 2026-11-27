import { useAutomationViews } from '../hooks/useAutomationViews';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useRulesPage } from '../hooks/useRulesPage';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { RulesFooterPresenter } from '../presenters/RulesFooterPresenter';
import { RULE_FILTERS, ruleImportRows } from '../view-models/rulesPage';
import { RulesListContainer } from './RulesListContainer';
import { RulesListQuestionContainer } from './RulesListQuestionContainer';
import { importChecklistView } from '../view-models/skillsPage';

/**
 * The Rules page: the ordered rule list with its filter, ⋯ import
 * and export, drag to reorder, and the rule commands (⌘D, ⌘⌫, Space), each delete an undo step.
 * The editor in the right panel is `RuleEditorContainer`.
 */
export function RulesPageContainer() {
  const { shortcutFor } = usePlatform();
  const page = useRulesPage();
  const { importing } = page;
  const views = useAutomationViews('rules');
  return (
    <ListPageLayout
      testId="rules-page"
      header={
        <ListPageHeaderPresenter
          title="Rules"
          count={page.all.length}
          newLabel="New rule"
          newShortcut={shortcutFor('automation.new')}
          onNew={() => void runCommand('automation.new', { kind: 'rule' })}
          menuLabel="Rules"
          menuOpen={page.rulesMenu.open}
          menuButtonRef={page.rulesMenu.buttonRef}
          onOpenMenu={page.openRulesMenu}
          views={views}
          filter={{
            label: 'Show rules',
            options: RULE_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      body={<KeyedListLayout list={<RulesListContainer page={page} />} />}
      footer={
        <RulesFooterPresenter question={<RulesListQuestionContainer />} />
      }
      overlay={
        importing.state && (
          <ImportChecklistPresenter
            title="Import rules"
            fileName={importing.state.preview.fileName}
            view={importChecklistView(
              ruleImportRows(importing.state.preview, importing.state.chosen),
              ['rule', 'rules'],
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
