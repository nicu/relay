import type { ReactNode } from 'react';
import { Button, Surface, Text } from '../primitives';
import { ChecklistPresenter, type ChecklistSearch } from './ChecklistPresenter';
import styles from './SetupProjectsPresenter.module.css';

interface SetupProjectsPresenterProps {
  lead: string;
  search: ChecklistSearch;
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
        <Text testId="setup-projects-title" variant="title" as="h1">
          Choose your projects
        </Text>
        <Text testId="setup-projects-lead" variant="lead" as="p">
          {lead}
        </Text>
      </div>
      <ChecklistPresenter
        searchLabel="Search projects"
        fill
        search={search}
        list={
          <Surface
            testId="setup-projects-list"
            tone="card"
            className={styles.list}
          >
            {list}
          </Surface>
        }
        onAll={onAll}
        onNone={onNone}
      />
      <div className={styles.footer}>
        <Text testId="setup-projects-count" variant="meta">
          {count}
        </Text>
        <div className={styles.actions}>
          <Button
            testId="setup-projects-skip"
            variant="flat"
            size="md"
            onClick={onSkip}
          >
            Skip
          </Button>
          <Button
            testId="setup-projects-continue"
            variant="primary"
            size="md"
            onClick={onContinue}
          >
            Continue
          </Button>
        </div>
      </div>
    </div>
  );
}
