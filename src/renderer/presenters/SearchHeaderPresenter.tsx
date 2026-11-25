import type { KeyboardEvent, Ref } from 'react';
import { HeaderBar, SearchField } from '../primitives';
import { headerPanelToggle } from './PanelTogglePresenter';
import type { PanelToggleView } from '../view-models/panelToggle';
import styles from './SearchHeaderPresenter.module.css';

/**
 * The Search page's header: the query field, which takes the search
 * operators (`is:open project:NW from:me`), and at its end the peek's
 * toggle (Space on a result does the same).
 */
export function SearchHeaderPresenter({
  fieldRef,
  query,
  onQueryChange,
  onKeyDown,
  peekToggle,
}: {
  fieldRef: Ref<HTMLInputElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  peekToggle?: PanelToggleView;
}) {
  return (
    <HeaderBar
      testId="search-header"
      controls
      actions={headerPanelToggle(peekToggle)}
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
