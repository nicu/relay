import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Button, SearchField, Text } from '../primitives';
import styles from './ProjectChecklistPresenter.module.css';

export interface ProjectChecklistSearch {
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef: Ref<HTMLInputElement>;
}

/**
 * The projects' checklist with its search and All / None (the Projects
 * setup step, Settings › Projects). `fill`: the list takes the room left.
 */
export function ProjectChecklistPresenter({
  search,
  list,
  count,
  fill,
  onAll,
  onNone,
}: {
  search: ProjectChecklistSearch;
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
      className={fill ? `${styles.checklist} ${styles.fill}` : styles.checklist}
    >
      <div className={styles.tools}>
        <div className={styles.search}>
          <SearchField
            ref={search.inputRef}
            label="Search projects"
            placeholder="Search projects"
            value={search.value}
            onChange={search.onChange}
            onKeyDown={search.onKeyDown}
          />
        </div>
        <Button variant="flat" size="md" onClick={onAll}>
          All
        </Button>
        <Button variant="flat" size="md" onClick={onNone}>
          None
        </Button>
      </div>
      {list}
      {count && <Text variant="meta">{count}</Text>}
    </div>
  );
}
