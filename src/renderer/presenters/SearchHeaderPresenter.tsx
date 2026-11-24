import type { KeyboardEvent, Ref } from 'react';
import { HeaderBar, SearchField } from '../primitives';
import { PanelTogglePresenter } from './PanelTogglePresenter';
import styles from './SearchHeaderPresenter.module.css';

/**
 * The Search page's header: the query field, which takes the search
 * operators (`is:open project:NW from:me`), and at its end the preview
 * panel's toggle, as every page with a panel that hides.
 */
export function SearchHeaderPresenter({
  fieldRef,
  query,
  onQueryChange,
  onKeyDown,
  previewOpen,
  previewShortcut,
  onTogglePreview,
}: {
  fieldRef: Ref<HTMLInputElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  previewOpen: boolean;
  previewShortcut?: string;
  onTogglePreview: () => void;
}) {
  return (
    <HeaderBar
      testId="search-header"
      controls
      actions={
        <PanelTogglePresenter
          side="right"
          label="Toggle preview panel"
          open={previewOpen}
          shortcut={previewShortcut}
          size="header"
          onToggle={onTogglePreview}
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
