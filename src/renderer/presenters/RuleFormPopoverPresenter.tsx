import type { ComponentProps, ReactNode } from 'react';
import { Checkbox, Popover } from '../primitives';

interface RuleFormPopoverPresenterProps {
  anchor: ComponentProps<typeof Popover>['anchor'];
  label: string;
  popoverRef: ComponentProps<typeof Popover>['popoverRef'];
  /** After a status pick: "Also change it in N other rules". */
  replacement?: {
    text: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
  } | null;
  children: ReactNode;
}

/** The rule form's popover: a picker or settings, and what else to change. */
export function RuleFormPopoverPresenter({
  anchor,
  label,
  popoverRef,
  replacement,
  children,
}: RuleFormPopoverPresenterProps) {
  return (
    <Popover
      anchor={anchor}
      label={label}
      popoverRef={popoverRef}
      footer={
        replacement ? (
          <Checkbox
            checked={replacement.checked}
            onChange={replacement.onChange}
          >
            {replacement.text}
          </Checkbox>
        ) : undefined
      }
    >
      {children}
    </Popover>
  );
}
