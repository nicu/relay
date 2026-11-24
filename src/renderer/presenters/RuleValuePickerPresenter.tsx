import type { Face } from '../../shared/data/models';
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Chip, InlineInput, Text } from '../primitives';
import styles from './RuleValuePickerPresenter.module.css';

export interface PickerOptionView {
  id: string;
  label: string;
  checked: boolean;
  meta?: string;
  /** People's options show their face. */
  person?: Face;
}

export interface PickerGroupView {
  heading?: string;
  options: PickerOptionView[];
}

interface RuleValuePickerPresenterProps {
  /** The options (a `PickerListContainer`); none when there are none. */
  list?: ReactNode;
  /** Typed values: free text chips, or an account to add. */
  input?: {
    value: string;
    placeholder: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    inputRef?: Ref<HTMLInputElement>;
    /** ↑ or ↓: the keys go to the list under it. */
    onArrow?: () => void;
  };
  /** Free-text values already chosen; a click removes one. */
  chips?: { id: string; label: string }[];
  onRemoveChip?: (id: string) => void;
  /** Shown when there is nothing to pick. */
  empty?: string;
}

/** A popover picker: an optional text field and chips, then the options. */
export function RuleValuePickerPresenter({
  list,
  input,
  chips,
  onRemoveChip,
  empty,
}: RuleValuePickerPresenterProps) {
  const submit = (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      input?.onArrow
    ) {
      event.preventDefault();
      input.onArrow();
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    input?.onSubmit();
  };
  return (
    <>
      {input && (
        <InlineInput
          testId="rule-value-picker-input"
          label={input.placeholder}
          placeholder={input.placeholder}
          value={input.value}
          autoFocus
          inputRef={input.inputRef}
          onChange={input.onChange}
          onKeyDown={submit}
        />
      )}
      {chips && chips.length > 0 && (
        <span className={styles.row}>
          {chips.map((chip) => (
            <Chip
              on={true}
              pressed={true}
              onClick={() => onRemoveChip?.(chip.id)}
              testId={{ id: 'rule-value-picker-chip', 'data-chip-id': chip.id }}
              key={chip.id}
            >
              {`${chip.label} ×`}
            </Chip>
          ))}
        </span>
      )}
      {list
        ? list
        : empty && (
            <Text testId="rule-value-picker-empty" variant="detailMuted">
              {empty}
            </Text>
          )}
    </>
  );
}
