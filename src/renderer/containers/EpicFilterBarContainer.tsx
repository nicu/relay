import { useEffect, useRef, useState } from 'react';
import { UNASSIGNED, type EpicPerson } from '../../shared/epic-people';
import { plural } from '../../shared/format';
import { matchesBinding } from '../../shared/keymap';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useDismiss } from '../hooks/useDismiss';
import { usePlatform } from '../hooks/usePlatform';
import { EpicFilterBarPresenter } from '../presenters/EpicFilterBarPresenter';
import { RuleValuePickerPresenter } from '../presenters/RuleValuePickerPresenter';
import { GhostButton, Kbd, Popover, Text } from '../primitives';
import { PickerListContainer } from './PickerListContainer';

/** Names spelled out in the filter chip; the rest are `+N`. */
const MAX_NAMES = 2;

/**
 * The bar over an epic's issues: the assignee filter (`is anyone` when
 * nobody is chosen), whose value opens the epic's people in a checklist with their issue counts (F), Clear,
 * and how many issues show.
 */
export function EpicFilterBarContainer({
  people,
  chosen,
  total,
  shown,
  onToggle,
  onClear,
}: {
  /** The epic's people, you first, Unassigned last (`epicPeople`). */
  people: EpicPerson[];
  chosen: string[];
  /** Issues in the epic, and those the filter leaves. */
  total: number;
  shown: number;
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const { shortcutFor, keymap, platform } = usePlatform();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const popRef = useRef<HTMLDivElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  // The checklist floats under what opened it (the chip's value).
  const [chooser, setChooser] = useState<HTMLElement | null>(null);

  const show = () => {
    setSearch('');
    setChooser(chooseRef.current);
    setOpen(true);
  };
  useCommandHandler('epic.choosePeople', () =>
    open ? setOpen(false) : show(),
  );
  // ⌥M while the list is open: its field would type `µ` (a field keeps
  // keys without ⌘), so the list takes it first.
  useEffect(() => {
    const binding = keymap['epic.onlyMine'];
    if (!open || !binding) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!matchesBinding(binding, event, platform)) return;
      event.preventDefault();
      event.stopPropagation();
      void runCommand('epic.onlyMine', undefined);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, keymap, platform]);
  useDismiss(open, [popRef, chooseRef], (reason) => {
    setOpen(false);
    if (reason === 'escape') chooseRef.current?.focus();
  });

  const on = new Set(chosen);
  const nameOf = (person: EpicPerson) => (person.isMe ? 'You' : person.name);
  const picked = people.filter((person) => on.has(person.id));
  const names = picked.map(nameOf);
  const needle = search.trim().toLowerCase();
  const listed = needle
    ? people.filter((person) => nameOf(person).toLowerCase().includes(needle))
    : people;

  const popover = open && (
    <Popover
      anchor={chooser ? { element: chooser } : { x: 0, y: 0 }}
      label="Filter by person"
      popoverRef={popRef}
      footer={
        <>
          <Text variant="detailFaint">
            <Kbd>{shortcutFor('epic.onlyMine') ?? '⌥M'}</Kbd> only mine
          </Text>
          <GhostButton label="Clear" onClick={onClear} />
        </>
      }
    >
      <RuleValuePickerPresenter
        input={{
          value: search,
          placeholder: 'Filter people…',
          onChange: setSearch,
          onSubmit: () => listed[0] && onToggle(listed[0].id),
        }}
        list={
          listed.length > 0 && (
            <PickerListContainer
              label="People"
              groups={[
                {
                  heading: 'With issues in this epic',
                  options: listed.map((person) => ({
                    id: person.id,
                    label: nameOf(person),
                    checked: on.has(person.id),
                    meta: String(person.count),
                    person:
                      person.id === UNASSIGNED
                        ? undefined
                        : { name: person.name, avatarUrl: person.avatarUrl },
                  })),
                },
              ]}
              onToggle={onToggle}
            />
          )
        }
        empty="Nobody by that name."
      />
    </Popover>
  );

  return (
    <EpicFilterBarPresenter
      filter={
        picked.length > 0
          ? {
              op: picked.length > 1 ? 'is any of' : 'is',
              faces: picked
                .filter((person) => person.id !== UNASSIGNED)
                .map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl })),
              names:
                names.length <= MAX_NAMES
                  ? names.join(', ')
                  : `${names.slice(0, MAX_NAMES).join(', ')} +${names.length - MAX_NAMES}`,
            }
          : undefined
      }
      onChoose={() => (open ? setOpen(false) : show())}
      chooseRef={chooseRef}
      chooseShortcut={shortcutFor('epic.choosePeople')}
      popover={popover}
      onClear={onClear}
      count={
        picked.length > 0
          ? `${shown} of ${plural(total, 'issue')}`
          : plural(total, 'issue')
      }
    />
  );
}
