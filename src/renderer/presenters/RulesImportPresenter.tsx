import { Button, Checkbox, Dialog, Label, Text } from '../primitives';
import styles from './RulesImportPresenter.module.css';

export interface RulesImportRowView {
  id: string;
  name: string;
  state: 'new' | 'replaces' | 'unchanged';
  unknownStatuses: string[];
  checked: boolean;
}

const STATE_LABELS = {
  new: 'new',
  replaces: 'replaces',
  unchanged: 'unchanged',
} as const;

interface RulesImportPresenterProps {
  fileName: string;
  rows: RulesImportRowView[];
  onToggle: (id: string) => void;
  onApply: () => void;
  onCancel: () => void;
}

/** What an import would add or replace, one checkbox per rule. */
export function RulesImportPresenter({
  fileName,
  rows,
  onToggle,
  onApply,
  onCancel,
}: RulesImportPresenterProps) {
  const chosen = rows.filter((row) => row.checked).length;
  return (
    <Dialog
      title="Import rules"
      meta={fileName}
      onDismiss={onCancel}
      footer={
        <>
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={chosen === 0} onClick={onApply}>
            {chosen === 1 ? 'Import 1 rule' : `Import ${chosen} rules`}
          </Button>
        </>
      }
    >
      {rows.length === 0 && (
        <Text variant="detailMuted">This file has no rules.</Text>
      )}
      {rows.map((row) => (
        <div key={row.id} className={styles.row}>
          <span className={styles.head}>
            <Checkbox checked={row.checked} onChange={() => onToggle(row.id)}>
              {row.name}
            </Checkbox>
            <span className={styles.state}>
              <Label>{STATE_LABELS[row.state]}</Label>
            </span>
          </span>
          {row.unknownStatuses.length > 0 && (
            <span className={styles.detail}>
              <Text variant="detailMuted">
                {`Unknown here: ${row.unknownStatuses.join(', ')}. It arrives turned off.`}
              </Text>
            </span>
          )}
        </div>
      ))}
    </Dialog>
  );
}
