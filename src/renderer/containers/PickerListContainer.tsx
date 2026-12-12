import type { Face } from '../../shared/data/models';
import type { KeyboardEvent, MouseEvent, Ref } from 'react';
import { useTokenPx } from '../hooks/useTokenPx';
import { BoundedListLayout } from '../layouts/BoundedListLayout';
import {
  Avatar,
  PaletteHeading,
  PaletteItem,
  StatusIcon,
  deriveTestId,
} from '../primitives';
import type { StatusKind } from '../../shared/workflow';
import type { PickerGroupView } from '../view-models/ruleCondition';
import {
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';

type PickerRow =
  | { kind: 'heading'; id: string; label: string }
  | {
      kind: 'option';
      id: string;
      label: string;
      checked: boolean;
      meta?: string;
      /** Its avatar; `empty` for nobody (Unassigned), the same size. */
      person?: Face & { empty?: boolean };
      /** Its status's icon. */
      status?: StatusKind;
    };

/**
 * A popover's checklist (a rule's statuses, people, the rule to run, when it
 * runs) as a virtual list under optional headings, at most
 * `--rule-picker-max-h` tall. A click, Space or Enter toggles the row under
 * the cursor; the checked options are the list's selection.
 */
export function PickerListContainer({
  label,
  groups,
  onToggle,
  handleRef,
  onTypeKey,
  fill,
  inset,
  autoFocus = true,
}: {
  label: string;
  groups: readonly PickerGroupView[];
  onToggle: (id: string) => void;
  handleRef?: Ref<VirtualListHandle>;
  /** A letter typed in the list: the field over it takes it. */
  onTypeKey?: () => void;
  /** As tall as the room it's given, not its rows (a setup step's list). */
  fill?: boolean;
  /** Its rows stay inside its frame, not out to a popover's edge (a settings card). */
  inset?: boolean;
  /** False where the keys stay with the page until it's clicked (Settings). */
  autoFocus?: boolean;
}) {
  const optionHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--picker-heading-h');
  const maxHeight = useTokenPx('--rule-picker-max-h');

  const rows: PickerRow[] = groups.flatMap((group, index) =>
    group.options.length === 0
      ? []
      : [
          ...(group.heading
            ? [
                {
                  kind: 'heading' as const,
                  id: `heading:${index}`,
                  label: group.heading,
                },
              ]
            : []),
          ...group.options.map((option) => ({
            kind: 'option' as const,
            ...option,
          })),
        ],
  );
  const sizeOf = (row: PickerRow) =>
    row.kind === 'heading' ? headingHeight : optionHeight;
  const height = rows.reduce((sum, row) => sum + sizeOf(row), 0);
  const checked = new Set(
    rows.flatMap((row) =>
      row.kind === 'option' && row.checked ? [row.id] : [],
    ),
  );

  if (rows.length === 0) return null;
  return (
    <BoundedListLayout
      height={fill ? undefined : Math.min(height, maxHeight)}
      bleed={!fill && !inset}
    >
      <VirtualListContainer<PickerRow>
        items={rows}
        getKey={(row) => row.id}
        estimateSize={sizeOf}
        isSelectable={(row) => row.kind === 'option'}
        // The row under the pointer is the lit one, as in a menu.
        pointerMovesCursor
        skipUnselectable
        selection={checked}
        // Toggled one at a time below, never replaced by a move.
        onSelectionChange={() => undefined}
        getLabel={(row) => row.label}
        label={label}
        // The keys move in it as soon as its popover opens; a field over it
        // (the people filter's) comes first and hands them over on ↑ ↓.
        autoFocus={autoFocus}
        handleRef={handleRef}
        onItemMouseDown={(row, _index, event: MouseEvent) => {
          if (event.button !== 0 || row.kind !== 'option') return false;
          onToggle(row.id);
          return false;
        }}
        onKeyDown={(event: KeyboardEvent, navigation) => {
          if (
            onTypeKey &&
            event.key.length === 1 &&
            event.key !== ' ' &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            // Focus moves first, so the letter lands in the field.
            onTypeKey();
            return true;
          }
          if (event.key !== ' ' && event.key !== 'Enter') return false;
          const row = rows[navigation.focusedIndex];
          if (row?.kind !== 'option') return false;
          event.preventDefault();
          onToggle(row.id);
          return true;
        }}
        renderItem={(row, state) =>
          row.kind === 'heading' ? (
            <PaletteHeading testId="picker-heading" menu>
              {row.label}
            </PaletteHeading>
          ) : (
            <PaletteItem
              testId={deriveTestId('picker-item', row.label)}
              id={row.id}
              menu
              checked={row.checked}
              meta={row.meta}
              active={state.focused}
              label={row.label}
              lead={
                row.status ? (
                  <StatusIcon kind={row.status} />
                ) : (
                  row.person && (
                    <Avatar
                      name={row.person.name}
                      src={row.person.avatarUrl}
                      empty={row.person.empty}
                      size="sm"
                    />
                  )
                )
              }
            />
          )
        }
      />
    </BoundedListLayout>
  );
}
