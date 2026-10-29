import type { ReactNode } from 'react';
import { Button, Surface, Text } from '../primitives';
import {
  ProjectChecklistPresenter,
  type ProjectChecklistSearch,
} from './ProjectChecklistPresenter';
import styles from './SetupProjectsPresenter.module.css';

interface SetupProjectsPresenterProps {
  lead: string;
  search: ProjectChecklistSearch;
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
      <ProjectChecklistPresenter
        fill
        search={search}
        list={
          <Surface tone="card" className={styles.list}>
            {list}
          </Surface>
        }
        onAll={onAll}
        onNone={onNone}
      />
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
