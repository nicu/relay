import { useRef } from 'react';
import { ruleDeleteText } from '../../shared/rules/list';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useRulesPage } from '../hooks/useRulesPage';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { RulesFooterPresenter } from '../presenters/RulesFooterPresenter';
import { RULE_FILTERS, ruleImportRows } from '../view-models/rulesPage';
import { RulesListContainer } from './RulesListContainer';
import { RulesListQuestionContainer } from './RulesListQuestionContainer';

/**
 * The Rules page: the ordered rule list with its filter, ⋯ import
 * and export, drag to reorder, and the rule commands (⌘D, ⌘⌫, Space).
 * The editor in the right panel is `RuleEditorContainer`.
 */
export function RulesPageContainer() {
  const { shortcutFor } = usePlatform();
  const pageRef = useRef<HTMLDivElement>(null);
  const page = useRulesPage();
  const { importing, confirmDelete } = page;
  return (
    <RulesPageLayout
      pageRef={pageRef}
      header={
        <ListPageHeaderPresenter
          title="Rules"
          count={page.all.length}
          newLabel="New rule"
          newShortcut={shortcutFor('rules.new')}
          onNew={() => void runCommand('rules.new', undefined)}
          menuLabel="Rules"
          menuOpen={page.rulesMenu.open}
          menuButtonRef={page.rulesMenu.buttonRef}
          onOpenMenu={page.openRulesMenu}
          filter={{
            label: 'Show rules',
            options: RULE_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      list={<RulesListContainer page={page} />}
      footer={
        <RulesFooterPresenter question={<RulesListQuestionContainer />} />
      }
      overlay={
        <>
          {importing.state && (
            <ImportChecklistPresenter
              title="Import rules"
              noun={['rule', 'rules']}
              fileName={importing.state.preview.fileName}
              rows={ruleImportRows(
                importing.state.preview,
                importing.state.chosen,
              )}
              onToggle={importing.toggle}
              onApply={page.applyImport}
              onCancel={importing.close}
            />
          )}
          {confirmDelete && (
            <ConfirmPresenter
              title="Delete rule?"
              detail={ruleDeleteText(confirmDelete)}
              confirmLabel="Delete"
              onConfirm={() => page.deleteNow(confirmDelete)}
              onCancel={page.cancelDelete}
            />
          )}
        </>
      }
    />
  );
}
