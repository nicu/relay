import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Button, SearchField, Text } from '../primitives';
import styles from './ChecklistPresenter.module.css';

export interface ChecklistSearch {
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef: Ref<HTMLInputElement>;
}

/**
 * A checklist with its search and All / None (the Projects setup step,
 * Settings › Projects, Settings › Access › Choose tools…). `fill`: the list takes the
 * room left.
 */
export function ChecklistPresenter({
  searchLabel,
  search,
  list,
  count,
  fill,
  onAll,
  onNone,
}: {
  /** "Search projects". */
  searchLabel: string;
  search: ChecklistSearch;
  /** The checklist (a `PickerListContainer`), in its frame. */
  list: ReactNode;
  /** `3 of 24 projects`, under the list; the setup step shows it in its footer. */
  count?: string;
  fill?: boolean;
  onAll: () => void;
  onNone: () => void;
}) {
  return (
    <div
      data-testid="checklist"
      className={fill ? `${styles.checklist} ${styles.fill}` : styles.checklist}
    >
      <div className={styles.tools}>
        <div className={styles.search}>
          <SearchField
            testId="checklist-search"
            ref={search.inputRef}
            label={searchLabel}
            placeholder={searchLabel}
            value={search.value}
            onChange={search.onChange}
            onKeyDown={search.onKeyDown}
          />
        </div>
        <Button testId="checklist-all" variant="flat" size="md" onClick={onAll}>
          All
        </Button>
        <Button
          testId="checklist-none"
          variant="flat"
          size="md"
          onClick={onNone}
        >
          None
        </Button>
      </div>
      {list}
      {count && (
        <Text testId="checklist-count" variant="meta">
          {count}
        </Text>
      )}
    </div>
  );
}
