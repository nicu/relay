import { useState } from 'react';
import { scoreOf } from '../../shared/text-match';
import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from '../hooks/useCommands';
import { usePaletteRows, usePaletteSheet } from '../hooks/usePaletteSheet';
import { usePeopleSearch } from '../hooks/usePeopleSearch';
import { useStore } from '../hooks/useStore';
import {
  CommandPalettePresenter,
  type PaletteRowView,
  type PaletteSectionView,
} from '../presenters/CommandPalettePresenter';

const LIST_ID = 'person-picker-list';

const HINTS = [
  { keys: ['↑', '↓'], label: 'Navigate' },
  { keys: ['↵'], label: 'Pick' },
  { keys: ['Esc'], label: 'Close' },
];

/** Whose field is being picked, and who has it now. */
interface Target {
  key: string;
  field: 'assignee' | 'reporter';
  /** The current person's account id. */
  current: string | null;
}

interface Row extends PaletteRowView {
  run: () => void;
}

/**
 * The people picker for an issue's assignee or reporter: the ⌘K sheet
 * listing people as you type (those the app holds, then Jira's). Opened
 * by `issue.changeAssignee` and `issue.changeReporter`; a pick goes
 * through the outbox like every change.
 */
export function PersonPickerContainer() {
  const sheet = usePaletteSheet();
  const { open, close, setActiveId } = sheet;
  const [target, setTarget] = useState<Target | null>(null);
  const [query, setQuery] = useState('');
  const { people } = usePeopleSearch(query, open);
  const assign = useMutation('issueAssign');
  const setField = useMutation('issueSetField');
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;

  const show = (key: string, field: Target['field']) => {
    void readIssueDetails(key).then((details) => {
      if (!details) return;
      const person = field === 'assignee' ? details.assignee : details.reporter;
      setTarget({ key, field, current: person?.id ?? null });
      setQuery('');
      sheet.show();
    });
  };
  useCommandHandler('issue.changeAssignee', ({ key }) => show(key, 'assignee'));
  useCommandHandler('issue.changeReporter', ({ key }) => show(key, 'reporter'));

  const pick = (person: { id: string; name: string; avatarUrl?: string }) => {
    if (!target) return;
    if (target.field === 'assignee') {
      void assign.run({ key: target.key, accountId: person.id });
    } else {
      void setField.run({ key: target.key, field: 'reporter', value: person });
    }
  };

  const needle = query.trim().toLowerCase();
  const rowOf = (
    person: { id: string; name: string; avatarUrl?: string },
    label = person.name,
  ): Row => ({
    id: `person:${person.id}`,
    person,
    label,
    match: needle ? scoreOf(label, '', needle)?.match : undefined,
    meta: person.id === target?.current ? 'Current' : undefined,
    keys: [],
    run: () => pick(person),
  });

  const sections: PaletteSectionView[] = [];
  if (open && target) {
    // You, and Unassigned, on top while nothing is typed (or they match).
    const top: Row[] = [];
    if (me && (!needle || scoreOf('Me', me.name, needle)))
      top.push(rowOf(me, `${me.name} (you)`));
    if (
      target.field === 'assignee' &&
      (!needle || scoreOf('Unassigned', '', needle))
    )
      top.push({
        id: 'person:none',
        icon: 'person',
        label: 'Unassigned',
        meta: target.current === null ? 'Current' : undefined,
        keys: [],
        run: () => void assign.run({ key: target.key, accountId: null }),
      });
    const rest = people
      .filter((person) => person.id !== me?.id)
      .map((person) => rowOf(person));
    sections.push(
      { id: 'top', title: target.key, rows: top },
      { id: 'people', title: 'People', rows: rest },
    );
  }
  const shown = sections.filter((section) => section.rows.length > 0);
  const flat = shown.flatMap((section) => section.rows as Row[]);

  const runRow = (row: Row) => {
    close();
    row.run();
  };
  const { active, onKeyDown } = usePaletteRows(sheet, flat, {
    exactModifiers: true,
    onEnter: runRow,
  });

  if (!open || !target) return null;
  return (
    <CommandPalettePresenter
      chip={{
        issueKey: target.key,
        text: target.field === 'assignee' ? 'Assignee' : 'Reporter',
      }}
      query={query}
      placeholder={
        target.field === 'assignee' ? 'Assign to…' : 'Change reporter to…'
      }
      listId={LIST_ID}
      sections={shown}
      activeId={active?.id}
      hints={HINTS}
      onQueryChange={(next) => {
        setQuery(next);
        setActiveId(undefined);
      }}
      onKeyDown={onKeyDown}
      onHover={setActiveId}
      onRun={(id) => {
        const row = flat.find((candidate) => candidate.id === id);
        if (row) runRow(row);
      }}
      onDismiss={close}
    />
  );
}
