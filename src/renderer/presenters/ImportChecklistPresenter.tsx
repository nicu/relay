import { Button, Checkbox, Chip, Dialog, Text } from '../primitives';
import styles from './ImportChecklistPresenter.module.css';

export interface ImportChecklistRowView {
  id: string;
  name: string;
  /** `unchanged`: already here with the same content, shown but not tickable. */
  state: 'new' | 'replaces' | 'unchanged';
  /** A line under it ("Unknown here: QA. It arrives turned off."). */
  detail?: string;
  checked: boolean;
}

const STATE_LABELS = {
  new: 'new',
  replaces: 'replaces',
  unchanged: 'already here',
} as const;

interface ImportChecklistPresenterProps {
  /** "Import skills". */
  title: string;
  fileName: string;
  /** What one row is, singular and plural: `['skill', 'skills']`. */
  noun: readonly [string, string];
  rows: ImportChecklistRowView[];
  onToggle: (id: string) => void;
  onApply: () => void;
  onCancel: () => void;
}

/**
 * What an import would add or replace, one checkbox per entry; what's
 * already here shows ticked off and can't be picked. Any import file's
 * checklist (rules, skills).
 */
export function ImportChecklistPresenter({
  title,
  fileName,
  noun: [one, many],
  rows,
  onToggle,
  onApply,
  onCancel,
}: ImportChecklistPresenterProps) {
  const chosen = rows.filter(
    (row) => row.checked && row.state !== 'unchanged',
  ).length;
  return (
    <Dialog
      testId="import-checklist"
      title={title}
      meta={fileName}
      onDismiss={onCancel}
      footer={
        <>
          <Button
            testId="import-checklist-cancel"
            variant="flat"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            testId="import-checklist-apply"
            variant="primary"
            disabled={chosen === 0}
            onClick={onApply}
          >
            {`Import ${chosen} ${chosen === 1 ? one : many}`}
          </Button>
        </>
      }
    >
      {rows.length === 0 && (
        <Text
          testId="import-checklist-empty"
          variant="detailMuted"
        >{`This file has no ${many}.`}</Text>
      )}
      {rows.map((row) => (
        <div
          data-testid="import-checklist-row"
          data-row-id={row.id}
          key={row.id}
          className={styles.row}
        >
          <span className={styles.head}>
            <Checkbox
              testId={{
                id: 'import-checklist-row-check',
                'data-row-id': row.id,
              }}
              checked={row.checked && row.state !== 'unchanged'}
              disabled={row.state === 'unchanged'}
              title={
                row.state === 'unchanged'
                  ? `The same ${one} is already here.`
                  : undefined
              }
              onChange={() => onToggle(row.id)}
            >
              {row.name}
            </Checkbox>
            <span className={styles.state}>
              <Chip
                variant="outlined"
                shape="pill"
                size="sm"
                testId="import-checklist-row-state"
              >
                {STATE_LABELS[row.state]}
              </Chip>
            </span>
          </span>
          {row.detail && (
            <span className={styles.detail}>
              <Text testId="import-checklist-row-detail" variant="detailMuted">
                {row.detail}
              </Text>
            </span>
          )}
        </div>
      ))}
    </Dialog>
  );
}
