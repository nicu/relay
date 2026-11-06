import {
  createElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Issue } from '../../shared/data/models';
import { UNASSIGNED, type EpicPerson } from '../../shared/epic-people';
import { plural } from '../../shared/format';
import { parseJql } from '../../shared/jql';
import { jqlNote } from '../view-models/jqlNote';
import {
  chosenLabels,
  FILTER_FIELDS,
  filterChoices,
  filterPillNames,
  type FilterField,
  type IssueFilters,
} from '../../shared/issue-filters';
import { useWorkedOn } from '../data/useWorkedOn';
import { filterChoiceLead } from '../hooks/filterChoiceLead';
import { icon, nothing } from '../hooks/fieldMenus/fieldMenu';
import { menuOrigin } from '../hooks/menuHost';
import { useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import type { JqlFilterState } from '../hooks/useJqlFilter';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import {
  IssueFilterBarPresenter,
  type FilterPillView,
} from '../presenters/IssueFilterBarPresenter';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import { Avatar, type IconName } from '../primitives';

/** Each field's icon, in the menu and on its pill. */
const ICONS: Record<FilterField, IconName> = {
  assignee: 'person',
  project: 'board',
  status: 'status-change',
  type: 'type-task',
  priority: 'sliders',
  reporter: 'person',
  links: 'link',
  updated: 'clock',
  created: 'clock',
  worked: 'history',
  due: 'calendar',
  pr: 'pull-request',
  jql: 'search',
};

/** What the JQL field shows while empty. */
const JQL_PLACEHOLDER = 'project = NW AND status != Done ORDER BY updated DESC';

/** One value's row in a field's menu: its mark, its count, checked when chosen. */
interface ValueRow {
  id: string;
  label: string;
  count: number;
  lead?: ReturnType<typeof filterChoiceLead>;
}

/**
 * The bar over a view's issues (an epic's page, My work), as an issue's
 * labels are: a pill per filter in place (the assignee's always where
 * people are filtered), and `Filter`. Any pill, or `Filter` (⇧⌘F), opens
 * the filter menu: each field a submenu of its values with how many issues
 * have each (the menu's field finds values in them, as every menu's does),
 * checked when chosen; a pick adds or takes one away (a date window or the
 * pull request replaces), Any clears the field. F opens the people alone,
 * ⌥M only mine. Choices come from `issues`, the view's issues before
 * filtering, so a value doesn't vanish once picked.
 *
 * JQL (⌥⌘F, the menu's JQL…, or its pill) takes the pills' place while
 * it's written, its syntax checked as it's typed; Enter runs it, Esc
 * leaves it as it was. Under the bar, what's wrong with it, or what only
 * Jira answers (docs/data-layer.md › JQL).
 */
export function IssueFilterBarContainer({
  issues,
  filters,
  onToggle,
  onClearField,
  onClearAll,
  people,
  total,
  shown,
  controls,
  jql,
  onSetJql,
}: {
  issues: readonly Issue[];
  filters: IssueFilters;
  onToggle: (field: FilterField, value: string) => void;
  onClearField: (field: FilterField) => void;
  /** Every filter, people too. */
  onClearAll: () => void;
  /** The assignee filter (an epic's people, you first, Unassigned last). */
  people?: {
    people: EpicPerson[];
    chosen: string[];
    onToggle: (id: string) => void;
    onClear: () => void;
  };
  /** Issues in the view, and those the filters leave. */
  total: number;
  shown: number;
  controls?: IssueViewControls;
  /** The view's JQL filter (`useJqlFilter`), and how to change it. */
  jql: JqlFilterState;
  onSetJql: (jql: string) => void;
}) {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const now = useNow();
  const openMenu = useContextMenu();
  // Projects by name, where Jira gave them.
  const projects = useStore('jira.projectList') ?? [];
  // Worked on's windows, read in main.
  const workedOn = useWorkedOn();
  // JQL being written, or null.
  const [draft, setDraft] = useState<string | null>(null);
  const jqlInput = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) jqlInput.current?.focus();
  }, [editing]);
  const editJql = () => setDraft(jql.jql ?? '');
  const typedError = draft?.trim() ? parseJql(draft) : null;
  const runJql = () => {
    if (draft === null) return;
    if (typedError && !typedError.ok) {
      // Point at it: the caret on what can't be read.
      jqlInput.current?.setSelectionRange(
        typedError.error.start,
        typedError.error.end,
      );
      return;
    }
    onSetJql(draft.trim());
    setDraft(null);
  };
  const onJqlKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runJql();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDraft(null);
    }
  };

  const personName = (person: EpicPerson) =>
    person.isMe ? 'You' : person.name;
  const picked = (people?.people ?? []).filter((person) =>
    people?.chosen.includes(person.id),
  );

  /** A field's values as menu rows, then Any. */
  const valueRows = (
    rows: ValueRow[],
    chosen: readonly string[],
    toggle: (id: string) => void,
    clear: () => void,
  ): MenuEntry[] => [
    ...rows.map((row) => ({
      label: row.label,
      lead: row.lead,
      meta: String(row.count),
      checked: chosen.includes(row.id),
      run: () => toggle(row.id),
    })),
    { separator: true },
    {
      label: 'Any',
      checked: chosen.length === 0,
      run: chosen.length > 0 ? clear : nothing,
    },
  ];

  const peopleRows = (): MenuEntry[] =>
    people
      ? valueRows(
          people.people.map((person) => ({
            id: person.id,
            label: personName(person),
            count: person.count,
            lead: createElement(Avatar, {
              name: personName(person),
              src: person.avatarUrl,
              empty: person.id === UNASSIGNED,
              size: 'xs',
            }),
          })),
          people.chosen,
          people.onToggle,
          people.onClear,
        )
      : [];

  const fieldRows = (field: FilterField): MenuEntry[] =>
    valueRows(
      filterChoices(issues, field, now, projects, workedOn).map((choice) => ({
        ...choice,
        lead: filterChoiceLead(choice),
      })),
      filters[field] ?? [],
      (id) => onToggle(field, id),
      () => onClearField(field),
    );

  /** What a field filters by, as its pill and menu row say it. */
  const summaryOf = (field: FilterField) => {
    const values = filters[field] ?? [];
    if (values.length === 0) return undefined;
    const labels = chosenLabels(
      field,
      values,
      filterChoices(issues, field, now, projects, workedOn),
    );
    const single = FILTER_FIELDS.find((info) => info.field === field)?.single;
    return filterPillNames(
      single
        ? labels.map((label) => label[0].toLowerCase() + label.slice(1))
        : labels,
    );
  };
  const peopleSummary = filterPillNames(picked.map(personName));

  // Every field, each a submenu of its values.
  const filterMenu = (): MenuEntry[] => [
    ...(people
      ? [
          {
            label: 'Assignee',
            lead: icon('person'),
            meta: picked.length > 0 ? peopleSummary : 'Any',
            submenu: peopleRows,
            run: nothing,
          },
        ]
      : []),
    ...FILTER_FIELDS.map(({ field, label }) => ({
      label,
      lead: icon(ICONS[field]),
      meta: summaryOf(field) ?? 'Any',
      submenu: () => fieldRows(field),
      run: nothing,
    })),
    {
      label: 'JQL…',
      lead: icon('search'),
      meta: jql.jql ? 'On' : undefined,
      accelerator: acceleratorFor('issues.editJql'),
      run: editJql,
    },
    { separator: true },
    { label: 'Clear filters', enabled: filtering, run: onClearAll },
  ];
  const showMenu = () =>
    void openMenu(filterMenu(), menuOrigin(), { label: 'Filter issues' });

  // F: the people alone; ⇧⌘F: every field, or the one asked for.
  useCommandHandler(
    'epic.choosePeople',
    () => void openMenu(peopleRows(), menuOrigin(), { label: 'Assignee' }),
    !!people,
  );
  useCommandHandler('issues.addFilter', (params) =>
    params?.field
      ? void openMenu(fieldRows(params.field), menuOrigin(), {
          label: FILTER_FIELDS.find((info) => info.field === params.field)
            ?.label,
        })
      : showMenu(),
  );
  useCommandHandler('issues.clearFilters', onClearAll);
  useCommandHandler('issues.editJql', editJql);

  const pills: FilterPillView[] = [
    ...(people
      ? [
          {
            id: 'assignee',
            text:
              picked.length > 0
                ? `Assignee: ${peopleSummary}`
                : 'Assignee: anyone',
            title: shortcutFor('epic.choosePeople')
              ? `Filter by assignee (${shortcutFor('epic.choosePeople')})`
              : 'Filter by assignee',
            icon: 'person' as const,
            faces: picked
              .filter((person) => person.id !== UNASSIGNED)
              .map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl })),
            ...(picked.length > 0
              ? {
                  onRemove: people.onClear,
                  removeLabel: 'Remove the assignee filter',
                }
              : {}),
          },
        ]
      : []),
    ...FILTER_FIELDS.flatMap(({ field, label }) => {
      const summary = summaryOf(field);
      return summary
        ? [
            {
              id: field,
              text: `${label}: ${summary}`,
              title: `Change the ${label.toLowerCase()} filter`,
              icon: ICONS[field],
              onRemove: () => onClearField(field),
              removeLabel: `Remove the ${label.toLowerCase()} filter`,
            },
          ]
        : [];
    }),
    ...(jql.jql
      ? [
          {
            id: 'jql',
            text: `JQL: ${jql.jql}`,
            title: shortcutFor('issues.editJql')
              ? `Change the JQL (${shortcutFor('issues.editJql')})`
              : 'Change the JQL',
            icon: ICONS.jql,
            onRemove: () => onSetJql(''),
            removeLabel: 'Remove the JQL filter',
          },
        ]
      : []),
  ];
  const filtering =
    picked.length > 0 ||
    !!jql.jql ||
    FILTER_FIELDS.some(({ field }) => !!summaryOf(field));

  return (
    <IssueFilterBarPresenter
      pills={pills}
      onOpen={(id) => (id === 'jql' ? editJql() : showMenu())}
      addShortcut={shortcutFor('issues.addFilter')}
      filtering={filtering}
      onClear={onClearAll}
      count={
        filtering
          ? `${shown} of ${plural(total, 'issue')}`
          : plural(total, 'issue')
      }
      controls={controls}
      jqlField={
        editing
          ? {
              value: draft,
              onChange: setDraft,
              onKeyDown: onJqlKey,
              inputRef: jqlInput,
              placeholder: JQL_PLACEHOLDER,
              onRun: runJql,
              onCancel: () => setDraft(null),
            }
          : undefined
      }
      note={jqlNote(jql, editing ? draft : null)}
    />
  );
}
