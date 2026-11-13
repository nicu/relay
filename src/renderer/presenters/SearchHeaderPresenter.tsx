import type { KeyboardEvent, Ref } from 'react';
import { GhostButton, HeaderBar, SearchField } from '../primitives';
import styles from './SearchHeaderPresenter.module.css';

/**
 * The Search page's header: the query field, which takes the search
 * operators (`is:open project:NW from:me`), and the button to the list of
 * them (Settings › Search).
 */
export function SearchHeaderPresenter({
  fieldRef,
  query,
  hint,
  onQueryChange,
  onKeyDown,
  onOperators,
}: {
  fieldRef: Ref<HTMLInputElement>;
  query: string;
  /** A few operators, as the button's label. */
  hint: string;
  onQueryChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onOperators: () => void;
}) {
  return (
    <HeaderBar
      testId="search-header"
      controls
      actions={
        <GhostButton
          testId="search-operators"
          icon="filter"
          label={hint}
          title="All search operators"
          onClick={onOperators}
        />
      }
    >
      <span className={styles.field}>
        <SearchField
          testId="search-query"
          ref={fieldRef}
          label="Search"
          placeholder="Search issues, comments, code and docs"
          value={query}
          onChange={onQueryChange}
          onKeyDown={onKeyDown}
        />
      </span>
    </HeaderBar>
  );
}
