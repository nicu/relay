import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';
import styles from './IssuesViewHeaderPresenter.module.css';

export type IssuesViewMode = 'list' | 'board';

const MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
];

interface IssuesViewHeaderPresenterProps {
  title: string;
  count?: number;
  mode: IssuesViewMode;
  onModeChange: (mode: IssuesViewMode) => void;
  displayOpen: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay: () => void;
}

/** `Title  count` on the left; Display and the list/board switch on the right. */
export function IssuesViewHeaderPresenter({
  title,
  count,
  mode,
  onModeChange,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar>
      <Text variant="viewTitle" as="h1">
        {title}
      </Text>
      {count !== undefined && <Text variant="count">{count}</Text>}
      <span className={styles.actions}>
        <GhostButton
          icon="sliders"
          label="Display"
          popup="dialog"
          pressed={displayOpen}
          buttonRef={displayButtonRef}
          onClick={onToggleDisplay}
        />
        <Segmented
          options={MODES}
          value={mode}
          label="Layout"
          onChange={onModeChange}
        />
      </span>
    </HeaderBar>
  );
}
