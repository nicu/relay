import { useState } from 'react';
import {
  SEARCH_GROUPS,
  SEARCH_OPERATORS,
  type SearchOperatorGroup,
  type SearchOperatorSpec,
} from '../../shared/issue-search';
import { matchIn } from '../../shared/text-match';
import { runCommand } from '../hooks/useCommands';
import { ShortcutsEditorLayout } from '../layouts/ShortcutsEditorLayout';
import { SearchOperatorRowPresenter } from '../presenters/SearchOperatorRowPresenter';
import { ShortcutGroupPresenter } from '../presenters/ShortcutGroupPresenter';
import { Button, SearchField, SettingsEmpty } from '../primitives';

/** How an operator reads in its row: its syntax, then its other names. */
const labelOf = (spec: SearchOperatorSpec) =>
  [spec.syntax, ...(spec.aliases ?? []).map((alias) => `${alias}:`)].join(
    ' · ',
  );

/**
 * Settings › Search: every search operator from the catalog
 * (shared/issue-search.ts), grouped, with a filter. An example runs in ⌘K
 * with Settings closed.
 */
export function SearchOperatorsContainer() {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();

  const tryQuery = (typed?: string) => {
    void runCommand('settings.close', undefined);
    void runCommand('view.focusSearch', typed ? { query: typed } : undefined);
  };

  const groups = (Object.keys(SEARCH_GROUPS) as SearchOperatorGroup[])
    .map((id) => ({
      id,
      ...SEARCH_GROUPS[id],
      rows: SEARCH_OPERATORS.filter(
        (spec) =>
          spec.group === id &&
          (!needle ||
            `${labelOf(spec)} ${spec.detail} ${spec.examples.join(' ')}`
              .toLowerCase()
              .includes(needle)),
      ),
    }))
    .filter((group) => group.rows.length > 0);

  return (
    <ShortcutsEditorLayout
      search={
        <SearchField
          label="Search operators"
          placeholder="Search operators"
          value={query}
          onChange={setQuery}
        />
      }
      groups={
        groups.length > 0 ? (
          groups.map((group) => (
            <ShortcutGroupPresenter
              key={group.id}
              title={group.title}
              note={group.note}
            >
              {group.rows.map((spec) => {
                const label = labelOf(spec);
                return (
                  <SearchOperatorRowPresenter
                    key={spec.name}
                    row={{
                      name: spec.name,
                      label,
                      match: needle ? matchIn(label, needle) : undefined,
                      detail: spec.detail,
                      examples: spec.examples,
                    }}
                    onTry={tryQuery}
                  />
                );
              })}
            </ShortcutGroupPresenter>
          ))
        ) : (
          <SettingsEmpty
            title="No operators found"
            note="Try “comment”, “me” or “date”."
          />
        )
      }
      footer={
        <Button size="control" variant="raised" onClick={() => tryQuery()}>
          Open search
        </Button>
      }
    />
  );
}
