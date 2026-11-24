import type { RuleEntry } from '../../shared/data/rules';
import type { RuleListRow } from '../../shared/rules/list';
import type { RulesPage } from '../hooks/useRulesPage';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RuleRowPresenter } from '../presenters/RuleRowPresenter';
import { ruleRowView } from '../view-models/rulesPage';
import { EntityListContainer } from './EntityListContainer';

/** The Rules page's list, on the list pages' container. */
export function RulesListContainer({ page }: { page: RulesPage }) {
  const { rules, all } = page;
  return (
    <EntityListContainer<RuleEntry, RuleListRow>
      page={page}
      read={{ status: rules.status, error: rules.error, loaded: !!rules.data }}
      noun="rules"
      label="Rules"
      rowToken="--entry-row-min-h"
      measure
      getKey={(row) =>
        row.kind === 'rule' ? row.entry.rule.id : 'section:specific'
      }
      getLabel={(row) => (row.kind === 'rule' ? row.entry.rule.name : '')}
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
