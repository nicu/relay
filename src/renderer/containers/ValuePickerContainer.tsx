import { useRef, type ComponentProps } from 'react';
import { ValuePickerPresenter } from '../presenters/ValuePickerPresenter';
import type { PickerGroupView } from '../view-models/ruleCondition';
import { PickerListContainer } from './PickerListContainer';
import type { VirtualListHandle } from './VirtualListContainer';

/**
 * A popover's picker: a field (filter, or a value to add) over a virtual
 * checklist (the rule editor's values, the epic's people). The keys pass
 * between them as in a combobox: ↑ ↓ in the field go to the list, a letter
 * typed in the list goes back to the field.
 */
export function ValuePickerContainer({
  label,
  groups,
  onToggle,
  input,
  ...picker
}: Omit<ComponentProps<typeof ValuePickerPresenter>, 'list'> & {
  label: string;
  groups: PickerGroupView[];
  onToggle: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const list = useRef<VirtualListHandle>(null);
  const any = groups.some((group) => group.options.length > 0);
  return (
    <ValuePickerPresenter
      {...picker}
      input={
        input && {
          ...input,
          inputRef,
          onArrow: any ? () => list.current?.focus() : undefined,
        }
      }
      list={
        any && (
          <PickerListContainer
            label={label}
            groups={groups}
            onToggle={onToggle}
            handleRef={list}
            onTypeKey={input ? () => inputRef.current?.focus() : undefined}
          />
        )
      }
    />
  );
}
