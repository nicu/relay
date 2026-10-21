import type { MouseEvent, ReactNode } from 'react';
import {
  Button,
  FragInput,
  FragPart,
  FragRemove,
  FragRow,
  Notice,
} from '../primitives';
import styles from './RuleConditionRowPresenter.module.css';

export type ConditionValueView =
  | {
      mode: 'picker';
      text: string;
      onOpen: (e: MouseEvent<HTMLElement>) => void;
      open: boolean;
      /** Focused as its dialog opens: the value left to pick. */
      autoFocus?: boolean;
    }
  | {
      mode: 'number';
      text: string;
      suffix?: string;
      onChange: (text: string) => void;
    }
  | { mode: 'toggle'; text: string; onToggle: () => void }
  | { mode: 'none' };

export interface ConditionWarningView {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface RuleConditionRowPresenterProps {
  field: string;
  op: string;
  value: ConditionValueView;
  onField: (event: MouseEvent<HTMLElement>) => void;
  onOp: (event: MouseEvent<HTMLElement>) => void;
  onRemove: () => void;
  warnings?: ConditionWarningView[];
  /** The value picker, floating under the row. */
  popover?: ReactNode;
  /** Shown under the row, inside the flow (a group's inline picker). */
  below?: ReactNode;
}

/** `Field ⌄ | operator ⌄ | value ×` */
export function RuleConditionRowPresenter({
  field,
  op,
  value,
  onField,
  onOp,
  onRemove,
  warnings,
  popover,
  below,
}: RuleConditionRowPresenterProps) {
  return (
    <div className={styles.anchor}>
      <FragRow label={`${field} ${op}`}>
        <FragPart chevron onClick={onField}>
          {field}
        </FragPart>
        <FragPart variant="muted" chevron onClick={onOp}>
          {op}
        </FragPart>
        {value.mode === 'picker' && (
          <FragPart
            variant={value.text ? 'grow' : 'placeholder'}
            expanded={value.open}
            autoFocus={value.autoFocus}
            onClick={value.onOpen}
          >
            {value.text || 'Value'}
          </FragPart>
        )}
        {value.mode === 'number' && (
          <FragInput
            label={`${field} value`}
            value={value.text}
            suffix={value.suffix}
            onChange={value.onChange}
          />
        )}
        {value.mode === 'toggle' && (
          <FragPart variant="grow" onClick={value.onToggle}>
            {value.text}
          </FragPart>
        )}
        {value.mode === 'none' && (
          <FragPart variant="grow" onClick={onOp}>
            {''}
          </FragPart>
        )}
        <FragRemove label="Remove condition" onClick={onRemove} />
      </FragRow>
      {warnings?.map((warning, index) => (
        <Notice
          key={index}
          icon="warning"
          tone="warning"
          actions={
            warning.actionLabel && warning.onAction ? (
              <Button variant="flat" onClick={warning.onAction}>
                {warning.actionLabel}
              </Button>
            ) : undefined
          }
        >
          {warning.text}
        </Notice>
      ))}
      {below}
      {popover}
    </div>
  );
}
