import { useMenuButton } from '../hooks/useContextMenu';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';

export type SettingsSelectOption<T> =
  | { value: T; label: string }
  | { separator: true };

/**
 * A one-of setting: a button showing the current choice that drops a native
 * menu of the options, the current one checked.
 */
export function SettingsSelectContainer<T>({
  label,
  options,
  value,
  shown,
  onSelect,
}: {
  label: string;
  options: SettingsSelectOption<T>[];
  value: T;
  /** The button's text, when it says more than the current option's label. */
  shown?: string;
  onSelect: (value: T) => void;
}) {
  const menu = useMenuButton();
  const current = options.find(
    (option) => !('separator' in option) && option.value === value,
  );
  return (
    <SettingsSelectPresenter
      label={label}
      value={
        shown ??
        (current && !('separator' in current) ? current.label : String(value))
      }
      open={menu.open}
      buttonRef={menu.buttonRef}
      onOpen={() =>
        void menu.show(
          options.map((option) =>
            'separator' in option
              ? option
              : {
                  label: option.label,
                  checked: option === current,
                  run: () => onSelect(option.value),
                },
          ),
        )
      }
    />
  );
}
