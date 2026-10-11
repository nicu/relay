import type { MouseEvent, ReactNode } from 'react';
import { GhostButton, Text } from '../primitives';
import styles from './RuleEditor.module.css';

interface RuleEditorSectionPresenterProps {
  title: string;
  /** On the heading's right (the All / Any switch). */
  accessory?: ReactNode;
  addLabel?: string;
  onAdd?: (event: MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}

/** A titled editor section: heading, its rows, and `+ Add …`. */
export function RuleEditorSectionPresenter({
  title,
  accessory,
  addLabel,
  onAdd,
  children,
}: RuleEditorSectionPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.sectionHead}>
        <Text variant="sideHeading" as="h3">
          {title}
        </Text>
        {accessory && (
          <span className={styles.sectionAccessory}>{accessory}</span>
        )}
      </span>
      <div className={styles.stack}>{children}</div>
      {addLabel && onAdd && (
        <span className={styles.add} onClickCapture={(event) => onAdd(event)}>
          <GhostButton icon="plus" label={addLabel} />
        </span>
      )}
    </section>
  );
}
