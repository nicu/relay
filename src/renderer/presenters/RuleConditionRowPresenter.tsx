import type { MouseEvent, ReactNode } from 'react';
import {
  Avatar,
  Button,
  FragInput,
  FragPart,
  FragRemove,
  FragRow,
  Notice,
  StatusIcon,
} from '../primitives';
import type {
  ConditionValueView,
  ConditionWarningView,
} from '../view-models/ruleCondition';
import styles from './RuleConditionRowPresenter.module.css';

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
      <FragRow
        testId={{ id: 'rule-condition-row', 'data-field': field }}
        label={`${field} ${op}`}
      >
        <FragPart testId="rule-condition-row-field" chevron onClick={onField}>
          {field}
        </FragPart>
        <FragPart
          testId="rule-condition-row-op"
          variant="muted"
          chevron
          onClick={onOp}
        >
          {op}
        </FragPart>
        {value.mode === 'picker' && (
          <FragPart
            testId="rule-condition-row-value"
            variant={value.text ? 'grow' : 'placeholder'}
            expanded={value.open}
            autoFocus={value.autoFocus}
            lead={
              value.marks?.length ? (
                <>
                  {value.marks.map((mark, index) =>
                    mark.kind === 'status' ? (
                      <StatusIcon key={index} kind={mark.status} />
                    ) : (
                      <Avatar key={index} name={mark.name} size="xs" />
                    ),
                  )}
                </>
              ) : undefined
            }
            onClick={value.onOpen}
          >
            {value.text || 'Value'}
          </FragPart>
        )}
        {value.mode === 'number' && (
          <FragInput
            testId="rule-condition-row-value"
            label={`${field} value`}
            value={value.text}
            suffix={value.suffix}
            onChange={value.onChange}
          />
        )}
        {value.mode === 'toggle' && (
          <FragPart
            testId="rule-condition-row-value"
            variant="grow"
            onClick={value.onToggle}
          >
            {value.text}
          </FragPart>
        )}
        {value.mode === 'none' && (
          <FragPart
            testId="rule-condition-row-value"
            variant="grow"
            onClick={onOp}
          >
            {''}
          </FragPart>
        )}
        <FragRemove
          testId="rule-condition-row-remove"
          label="Remove condition"
          onClick={onRemove}
        />
      </FragRow>
      {warnings?.map((warning, index) => (
        <Notice
          testId="rule-condition-row-warning"
          key={index}
          icon="warning"
          tone="warning"
          actions={
            warning.actionLabel && warning.onAction ? (
              <Button
                testId="rule-condition-row-warning-action"
                variant="flat"
                onClick={warning.onAction}
              >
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
