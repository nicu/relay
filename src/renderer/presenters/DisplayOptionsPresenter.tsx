import type { Ref } from 'react';
import type { IssueGrouping, IssueProperty } from '../../shared/issue-display';
import {
  Button,
  Chip,
  Popover,
  Segmented,
  Switch,
  Text,
  type SegmentedOption,
} from '../primitives';
import styles from './DisplayOptionsPresenter.module.css';

interface DisplayOptionsPresenterProps {
  groupings: SegmentedOption<IssueGrouping>[];
  grouping: IssueGrouping;
  showSubIssues: boolean;
  properties: { value: IssueProperty; label: string; shown: boolean }[];
  /** This view has its own options (Reset brings back the default). */
  canReset: boolean;
  /** This view's options already are the default. */
  isDefault: boolean;
  popoverRef?: Ref<HTMLDivElement>;
  onGroupingChange: (grouping: IssueGrouping) => void;
  onShowSubIssuesChange: (show: boolean) => void;
  onToggleProperty: (property: IssueProperty) => void;
  onReset: () => void;
  onSetDefault: () => void;
}

/** The Display popover: grouping, sub-issues, visible properties. */
export function DisplayOptionsPresenter({
  groupings,
  grouping,
  showSubIssues,
  properties,
  canReset,
  isDefault,
  popoverRef,
  onGroupingChange,
  onShowSubIssuesChange,
  onToggleProperty,
  onReset,
  onSetDefault,
}: DisplayOptionsPresenterProps) {
  return (
    <Popover
      label="Display options"
      popoverRef={popoverRef}
      footer={
        <>
          <Button variant="flat" disabled={!canReset} onClick={onReset}>
            Reset
          </Button>
          <Button disabled={isDefault} onClick={onSetDefault}>
            Set as default
          </Button>
        </>
      }
    >
      <div className={styles.field}>
        <Text variant="detail">Grouping</Text>
        <Segmented
          variant="labels"
          fill
          label="Grouping"
          options={groupings}
          value={grouping}
          onChange={onGroupingChange}
        />
      </div>
      <div className={styles.row}>
        <Text variant="detail">Show sub-issues</Text>
        <Switch
          label="Show sub-issues"
          checked={showSubIssues}
          onChange={onShowSubIssuesChange}
        />
      </div>
      <div className={styles.field}>
        <Text variant="sideHeading">Display properties</Text>
        <div className={styles.chips}>
          {properties.map((property) => (
            <Chip
              key={property.value}
              selected={property.shown}
              onToggle={() => onToggleProperty(property.value)}
            >
              {property.label}
            </Chip>
          ))}
        </div>
      </div>
    </Popover>
  );
}
