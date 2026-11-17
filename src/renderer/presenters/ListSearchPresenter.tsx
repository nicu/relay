import type { KeyboardEvent, Ref } from 'react';
import { Kbd, SearchField } from '../primitives';
import styles from './ListSearchPresenter.module.css';

/**
 * A page's search over its own list, under its header: `Search chats  /`
 * (the Assistant). The key shows while nothing is typed.
 */
export function ListSearchPresenter({
  testId,
  label,
  query,
  onQueryChange,
  searchRef,
  onKeyDown,
  searchKey,
}: {
  testId: string;
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** The key that puts the cursor in it (`/`). */
  searchKey: string;
}) {
  return (
    <div className={styles.search}>
      <SearchField
        testId={testId}
        ref={searchRef}
        label={label}
        placeholder={label}
        value={query}
        onChange={onQueryChange}
        onKeyDown={onKeyDown}
        trailing={!query && <Kbd>{searchKey}</Kbd>}
      />
    </div>
  );
}
