import type { ReactNode } from 'react';
import { Text } from '../primitives';
import styles from './SettingsRepoMappingPresenter.module.css';

/**
 * A repository's settings under its row: each a small label over its
 * control (projects, components, labels), side by side while they fit.
 */
export function SettingsRepoMappingPresenter({
  fields,
  after,
}: {
  fields: { label: string; control: ReactNode }[];
  /** Under the fields (a project key being typed). */
  after?: ReactNode;
}) {
  return (
    <div className={styles.mapping}>
      <div className={styles.fields}>
        {fields.map((field) => (
          <span key={field.label} className={styles.field}>
            <Text variant="detailFaint">{field.label}</Text>
            {field.control}
          </span>
        ))}
      </div>
      {after && <span className={styles.after}>{after}</span>}
    </div>
  );
}
