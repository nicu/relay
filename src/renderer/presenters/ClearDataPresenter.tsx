import {
  Button,
  CheckGroup,
  CheckPresets,
  CheckRow,
  Dialog,
  Note,
  Text,
} from '../primitives';
import styles from './ClearDataPresenter.module.css';

export interface ClearDataGroupView {
  title: string;
  tag: string;
  tone: 'safe' | 'danger';
  state: 'on' | 'some' | 'off';
  size: string;
  items: {
    id: string;
    label: string;
    description: string;
    size: string;
    checked: boolean;
  }[];
}

/**
 * Clear data (reference/clear-data): pick what to remove, grouped by what
 * clearing means, with sizes.
 */
export function ClearDataPresenter({
  total,
  presets,
  groups,
  summary,
  confirmLabel,
  danger,
  disabled,
  onToggleGroup,
  onToggle,
  onConfirm,
  onCancel,
}: {
  /** "502 MB on this Mac". */
  total: string;
  presets: { label: string; on: boolean; onPick: () => void }[];
  groups: ClearDataGroupView[];
  /** "Frees 492 MB · downloads again on the next sync". */
  summary: string;
  /** "Clear 5 items". */
  confirmLabel: string;
  danger: boolean;
  disabled: boolean;
  onToggleGroup: (index: number) => void;
  onToggle: (id: string, checked: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      title="Clear data"
      meta={total}
      metaMono
      centered
      open
      closable
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.summary}>
            <Text variant="detailMuted" truncate>
              {summary}
            </Text>
          </span>
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={disabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <span className={styles.intro}>
        <Text variant="detailMuted">
          Pick what to remove from this computer.
        </Text>
        <CheckPresets label="Select" options={presets} />
      </span>
      {groups.map((group, index) => (
        <CheckGroup
          key={group.title}
          title={group.title}
          tag={group.tag}
          tone={group.tone}
          state={group.state}
          size={group.size}
          onToggle={() => onToggleGroup(index)}
        >
          {group.items.map((item) => (
            <CheckRow
              key={item.id}
              label={item.label}
              description={item.description}
              size={item.size}
              tone={group.tone}
              checked={item.checked}
              onChange={(checked) => onToggle(item.id, checked)}
            />
          ))}
        </CheckGroup>
      ))}
      <Note icon="lock" plain>
        Always kept: your Jira connection, rules and settings.
      </Note>
    </Dialog>
  );
}
