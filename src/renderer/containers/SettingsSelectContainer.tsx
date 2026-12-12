import type { ReactElement } from 'react';
import {
  useLiveRows,
  useMenuButton,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';

export type SettingsSelectOption<T> =
  | {
      value: T;
      label: string;
      /** Its value's mark (a priority's dot, a release's icon): `menuLeads`. */
      lead?: ReactElement;
    }
  | { separator: true };

/**
 * A one-of setting: a button showing the current choice that drops a menu
 * of the options, the current one checked (`isChecked`: those it says).
 * `several`: a pick of several, a checklist whose boxes keep the menu open.
 */
export function SettingsSelectContainer<T>({
  label,
  options,
  value,
  shown,
  isChecked,
  several = false,
  onSelect,
}: {
  label: string;
  options: SettingsSelectOption<T>[];
  value: T;
  /** The button's text, when it says more than the current option's label. */
  shown?: string;
  isChecked?: (value: T) => boolean;
  several?: boolean;
  onSelect: (value: T) => void;
}) {
  const menu = useMenuButton();
  const current = options.find(
    (option) => !('separator' in option) && option.value === value,
  );
  // As this render has them: a box ticked in it shows at once.
  const rows = useLiveRows((): MenuEntry[] =>
    options.map((option) => {
      if ('separator' in option) return option;
      const run = () => onSelect(option.value);
      return {
        label: option.label,
        lead: option.lead,
        checked: isChecked ? isChecked(option.value) : option === current,
        ...(several ? { toggle: run } : {}),
        run,
      };
    }),
  );
  return (
    <SettingsSelectPresenter
      label={label}
      value={
        shown ??
        (current && !('separator' in current) ? current.label : String(value))
      }
      lead={
        current && !('separator' in current) && !several
          ? current.lead
          : undefined
      }
      open={menu.open}
      buttonRef={menu.buttonRef}
      onOpen={() => void menu.show(rows(), { live: rows })}
    />
  );
}
