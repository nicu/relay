import { createElement } from 'react';
import type { Issue } from '../../shared/data/models';
import { UNASSIGNED, type EpicPerson } from '../../shared/epic-people';
import { plural } from '../../shared/format';
import {
  chosenLabels,
  FILTER_FIELDS,
  filterChoices,
  type FilterChoice,
  type FilterField,
  type IssueFilters,
} from '../../shared/issue-filters';
import { issueTypeKind, priorityLevel } from '../../shared/workflow';
import { menuOrigin } from '../hooks/menuHost';
import { useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import {
  IssueFilterBarPresenter,
  type FilterPillView,
} from '../presenters/IssueFilterBarPresenter';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import {
  Avatar,
  Icon,
  IssueTypeIcon,
  PropDotMark,
  StatusIcon,
  type IconName,
} from '../primitives';

/** Names spelled out in a pill; the rest are `+N`. */
const MAX_NAMES = 2;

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
  due: 'calendar',
  pr: 'pull-request',
};

const nothing = () => undefined;
const icon = (name: IconName) => createElement(Icon, { name, size: 'sm' });

/** `A, B +2` from a list of names. */
const namesOf = (names: string[]) =>
  names.length <= MAX_NAMES
    ? names.join(', ')
    : `${names.slice(0, MAX_NAMES).join(', ')} +${names.length - MAX_NAMES}`;

/** A choice's mark in its menu: its status, type, priority or face. */
function leadOf(choice: FilterChoice) {
  if (choice.status) return createElement(StatusIcon, { kind: choice.status });
  if (choice.type) {
    return createElement(IssueTypeIcon, {
      kind: issueTypeKind(choice.type),
      label: choice.type,
    });
  }
  if (choice.person) {
    return createElement(Avatar, {
      name: choice.person.name,
      src: choice.person.avatarUrl,
      size: 'xs',
    });
  }
  const level = choice.priority && priorityLevel(choice.priority);
  if (level) return createElement(PropDotMark, { dot: { priority: level } });
  return undefined;
}

/** One value's row in a field's menu: its mark, its count, checked when chosen. */
interface ValueRow {
  id: string;
  label: string;
  count: number;
  lead?: ReturnType<typeof leadOf>;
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
}) {
  const { shortcutFor } = usePlatform();
  const now = useNow();
  const openMenu = useContextMenu();
  // Projects by name, where Jira gave them.
  const projects = useStore('jira.projectList') ?? [];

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
      filterChoices(issues, field, now, projects).map((choice) => ({
        ...choice,
        lead: leadOf(choice),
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
      filterChoices(issues, field, now, projects),
    );
    const single = FILTER_FIELDS.find((info) => info.field === field)?.single;
    return namesOf(
      single
        ? labels.map((label) => label[0].toLowerCase() + label.slice(1))
        : labels,
    );
  };
  const peopleSummary = namesOf(picked.map(personName));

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
  ];
  const filtering =
    picked.length > 0 || FILTER_FIELDS.some(({ field }) => !!summaryOf(field));

  return (
    <IssueFilterBarPresenter
      pills={pills}
      onOpen={showMenu}
      addShortcut={shortcutFor('issues.addFilter')}
      filtering={filtering}
      onClear={onClearAll}
      count={
        filtering
          ? `${shown} of ${plural(total, 'issue')}`
          : plural(total, 'issue')
      }
      controls={controls}
    />
  );
}
