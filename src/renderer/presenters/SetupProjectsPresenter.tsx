import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Button, SearchField, Surface, Text } from '../primitives';
import styles from './SetupProjectsPresenter.module.css';

interface SetupProjectsPresenterProps {
  lead: string;
  search: {
    value: string;
    onChange: (value: string) => void;
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
    inputRef: Ref<HTMLInputElement>;
  };
  /** The projects' checklist (a `PickerListContainer`), filling the room. */
  list: ReactNode;
  /** `3 of 24 projects`. */
  count: string;
  onAll: () => void;
  onNone: () => void;
  onSkip: () => void;
  onContinue: () => void;
}

/** The Projects setup step: which projects' work Relay shows. */
export function SetupProjectsPresenter({
  lead,
  search,
  list,
  count,
  onAll,
  onNone,
  onSkip,
  onContinue,
}: SetupProjectsPresenterProps) {
  return (
    <div className={styles.step}>
      <div className={styles.copy}>
        <Text variant="title" as="h1">
          Choose your projects
        </Text>
        <Text variant="lead" as="p">
          {lead}
        </Text>
      </div>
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
      <Surface tone="card" className={styles.list}>
        {list}
      </Surface>
      <div className={styles.footer}>
        <Text variant="meta">{count}</Text>
        <div className={styles.actions}>
          <Button variant="flat" size="md" onClick={onSkip}>
            Skip
          </Button>
          <Button variant="primary" size="md" onClick={onContinue}>
            Continue
          </Button>
        </div>
      </div>
    </div>
  );
}
