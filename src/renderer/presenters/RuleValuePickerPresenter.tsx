import type { KeyboardEvent } from 'react';
import {
  Chip,
  InlineInput,
  PickerHeading,
  PickerItem,
  PickerList,
  Text,
} from '../primitives';
import styles from './RuleValuePickerPresenter.module.css';

export interface PickerOptionView {
  id: string;
  label: string;
  checked: boolean;
  meta?: string;
}

export interface PickerGroupView {
  heading?: string;
  options: PickerOptionView[];
}

interface RuleValuePickerPresenterProps {
  label: string;
  groups: PickerGroupView[];
  onToggle: (id: string) => void;
  /** Typed values: free text chips, or an account to add. */
  input?: {
    value: string;
    placeholder: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
  };
  /** Free-text values already chosen; a click removes one. */
  chips?: { id: string; label: string }[];
  onRemoveChip?: (id: string) => void;
  /** Shown when there is nothing to pick. */
  empty?: string;
}

/** A popover picker: grouped options with check marks, and an optional text field. */
export function RuleValuePickerPresenter({
  label,
  groups,
  onToggle,
  input,
  chips,
  onRemoveChip,
  empty,
}: RuleValuePickerPresenterProps) {
  const hasOptions = groups.some((group) => group.options.length > 0);
  const submit = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    input?.onSubmit();
  };
  return (
    <>
      {input && (
        <InlineInput
          label={input.placeholder}
          placeholder={input.placeholder}
          value={input.value}
          autoFocus
          onChange={input.onChange}
          onKeyDown={submit}
        />
      )}
      {chips && chips.length > 0 && (
        <span className={styles.row}>
          {chips.map((chip) => (
            <Chip
              key={chip.id}
              selected
              onToggle={() => onRemoveChip?.(chip.id)}
            >
              {`${chip.label} ×`}
            </Chip>
          ))}
        </span>
      )}
      {hasOptions ? (
        <PickerList label={label}>
          {groups.map((group, index) =>
            group.options.length === 0 ? null : (
              <span key={group.heading ?? index} className={styles.stack}>
                {group.heading && (
                  <PickerHeading>{group.heading}</PickerHeading>
                )}
                <span>
                  {group.options.map((option) => (
                    <PickerItem
                      key={option.id}
                      checked={option.checked}
                      meta={option.meta}
                      onToggle={() => onToggle(option.id)}
                    >
                      {option.label}
                    </PickerItem>
                  ))}
                </span>
              </span>
            ),
          )}
        </PickerList>
      ) : (
        empty && <Text variant="detailMuted">{empty}</Text>
      )}
    </>
  );
}
