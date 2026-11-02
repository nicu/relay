import type { RuleListRow } from '../../shared/rules/list';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { selectRule } from '../hooks/useRulesCursor';
import type { RulesPage } from '../hooks/useRulesPage';
import { useTokenPx } from '../hooks/useTokenPx';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RuleRowPresenter } from '../presenters/RuleRowPresenter';
import { Loader } from '../primitives';
import { ruleRowView } from '../view-models/rulesPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Rules page's list, or what stands in for it while it can't show. */
export function RulesListContainer({ page }: { page: RulesPage }) {
  const { rules, all, rows, openId } = page;
  const rowHeight = useTokenPx('--rule-row-min-h');
  const phase = useLoaderVisible(rules.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' && <Loader size="page" label="Loading rules" />;
  }
  if (rules.status === 'error' && !rules.data) {
    return (
      <MessagePresenter
        title="Couldn’t load rules"
        detail={rules.error}
        tone="error"
      />
    );
  }
  return (
    <VirtualListContainer<RuleListRow>
      handleRef={page.listRef}
      items={rows}
      getKey={(row) =>
        row.kind === 'rule' ? row.entry.rule.id : 'section:specific'
      }
      estimateSize={() => rowHeight}
      measure
      multiple={false}
      isSelectable={(row) => row.kind === 'rule'}
      skipUnselectable
      label="Rules"
      getLabel={(row) => (row.kind === 'rule' ? row.entry.rule.name : '')}
      selection={openId ? new Set([openId]) : new Set<string>()}
      onSelectionChange={(next) => {
        const id = [...next][0];
        if (id) selectRule(id);
      }}
      onActivate={(ids) => ids[0] && selectRule(ids[0], true)}
      onItemContextMenu={(row, at) =>
        row.kind === 'rule' && page.rowMenu(row.entry, at)
      }
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
      empty={
        <MessagePresenter
          title={all.length === 0 ? 'No rules yet' : 'No rules here'}
          detail={
            all.length === 0
              ? 'Create a rule with New rule, or import some from ⋯.'
              : 'Pick another filter to see the rest.'
          }
        />
      }
      renderItem={(row, state) => {
        if (row.kind === 'section') {
          return (
            <GroupHeaderPresenter
              title={row.title}
              count={row.count}
              focused={state.focused}
            />
          );
        }
        const { rule } = row.entry;
        return (
          <RuleRowPresenter
            {...ruleRowView(rule)}
            onToggle={() => page.toggleRule(rule.id)}
            selected={state.selected}
            focused={state.focused}
            {...page.rowProps(rule.id)}
          />
        );
      }}
    />
  );
}
