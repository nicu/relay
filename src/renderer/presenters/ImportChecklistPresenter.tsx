import { Button, Checkbox, Chip, Dialog, Text } from '../primitives';
import type { ImportChecklistView } from '../view-models/skillsPage';
import styles from './ImportChecklistPresenter.module.css';

interface ImportChecklistPresenterProps {
  /** "Import skills". */
  title: string;
  fileName: string;
  /** Its rows and words (`importChecklistView`). */
  view: ImportChecklistView;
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
  view,
  onToggle,
  onApply,
  onCancel,
}: ImportChecklistPresenterProps) {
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
            disabled={!view.canApply}
            onClick={onApply}
          >
            {view.applyLabel}
          </Button>
        </>
      }
    >
      {view.rows.length === 0 && (
        <Text testId="import-checklist-empty" variant="detailMuted">
          {view.emptyText}
        </Text>
      )}
      {view.rows.map((row) => (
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
              checked={row.ticked}
              disabled={!!row.disabledTitle}
              title={row.disabledTitle}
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
                {row.stateLabel}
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
