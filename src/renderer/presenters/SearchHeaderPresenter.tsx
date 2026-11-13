import type { KeyboardEvent, Ref } from 'react';
import { HeaderBar, SearchField } from '../primitives';
import styles from './SearchHeaderPresenter.module.css';

/**
 * The Search page's header: the query field, which takes the search
 * operators (`is:open project:NW from:me`).
 */
export function SearchHeaderPresenter({
  fieldRef,
  query,
  onQueryChange,
  onKeyDown,
}: {
  fieldRef: Ref<HTMLInputElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <HeaderBar testId="search-header" controls>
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
