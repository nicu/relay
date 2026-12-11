import { createElement, useRef } from 'react';
import type { Issue } from '../../shared/data/models';
import { UNASSIGNED, type EpicPerson } from '../../shared/epic-people';
import { plural } from '../../shared/format';
import {
  chosenLabels,
  FILTER_FIELDS,
  filterChoices,
  filterPillNames,
  NONE,
  type FilterField,
  type FilterSubject,
  type IssueFilters,
} from '../../shared/issue-filters';
import { useFilterContext } from '../data/useFilterContext';
import { filterChoiceLead } from '../view-models/menuLeads';
import { iconLead } from '../view-models/menuLeads';
import { nothing } from '../hooks/fieldMenus/fieldMenu';
import { menuOrigin } from '../hooks/menuHost';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { IssueFilterBarPresenter } from '../presenters/IssueFilterBarPresenter';
import {
  filterValueRows,
  type FilterPillView,
} from '../view-models/issueFilterBar';
import type { IssueViewControls } from '../view-models/issuesView';
import { Avatar, type IconName } from '../primitives';

/** Each field's icon, in the menu and on its pill. */
const ICONS: Record<FilterField, IconName> = {
  assignee: 'person',
  project: 'board',
  epic: 'type-epic',
  status: 'status-change',
  type: 'type-task',
  release: 'diamond-hollow',
  priority: 'sliders',
  reporter: 'person',
  links: 'link',
  updated: 'clock',
  created: 'clock',
  worked: 'history',
  due: 'calendar',
  pr: 'pull-request',
};

/** One value's row in a field's menu: its mark, its count, checked when chosen. */
interface ValueRow {
  id: string;
  label: string;
  /** How many issues have it, or a release's `3/8`. */
  meta: string;
  metaMono?: boolean;
  /** A heading over it, where its group starts (a release's Shipped). */
  header?: string;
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
 * filtering, so a value doesn't vanish once picked; a bar of something
 * else (`subject`: the Releases calendar's releases) brings its own.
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
  without = [],
  pinned = [],
  subject,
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
  /** Fields that say nothing here (an epic's page: Epic, all its issues being its). */
  without?: readonly FilterField[];
  /**
   * Fields whose pill always shows (`Release: any`), a click opening that
   * field's values, as the assignee's does.
   */
  pinned?: readonly FilterField[];
  /** What it filters when not issues: its fields and choices, what it counts. */
  subject?: FilterSubject;
}) {
  const fields = (subject?.fields ?? FILTER_FIELDS).filter(
    ({ field }) => !without.includes(field),
  );
  const noun = subject?.noun ?? 'issue';
  const { shortcutFor } = usePlatform();
  const now = useNow();
  const openMenu = useContextMenu();
  // Projects by name, where Jira gave them.
  const projects = useStore('jira.projectList') ?? [];
  // Worked on's windows and the upcoming releases, read in main.
  const context = useFilterContext();

  const choicesOf = (field: FilterField) =>
    subject?.choicesOf(field) ??
    filterChoices(issues, field, now, projects, context);

  const personName = (person: EpicPerson) =>
    person.isMe ? 'You' : person.name;
  const picked = (people?.people ?? []).filter((person) =>
    people?.chosen.includes(person.id),
  );

  /**
   * A field's values as menu rows, then Any. Where several can be picked,
   * each row's checkbox toggles it and keeps the menu open; the row itself
   * toggles and closes.
   */
  const valueRows = (
    rows: ValueRow[],
    chosen: readonly string[],
    toggle: (id: string) => void,
    clear: () => void,
    several = true,
  ): MenuEntry[] => [
    ...rows.flatMap((row): MenuEntry[] => [
      ...(row.header ? [{ header: row.header }] : []),
      {
        label: row.label,
        lead: row.lead,
        meta: row.meta,
        metaMono: row.metaMono,
        checked: chosen.includes(row.id),
        ...(several ? { toggle: () => toggle(row.id) } : {}),
        run: () => toggle(row.id),
      },
    ]),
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
            meta: String(person.count),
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
      filterValueRows(choicesOf(field)).map((choice) => ({
        ...choice,
        lead: filterChoiceLead(choice),
      })),
      filters[field] ?? [],
      (id) => onToggle(field, id),
      () => onClearField(field),
      // A date window or the pull request replaces: one at a time.
      !FILTER_FIELDS.find((info) => info.field === field)?.single,
    );

  /** What a field filters by, as its pill and menu row say it. */
  const summaryOf = (field: FilterField) => {
    const values = filters[field] ?? [];
    if (values.length === 0) return undefined;
    const labels = chosenLabels(field, values, choicesOf(field));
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
            lead: iconLead('person'),
            meta: picked.length > 0 ? peopleSummary : 'Any',
            submenu: () => latest.current.peopleRows(),
            run: nothing,
          },
        ]
      : []),
    ...fields
      .filter(({ field }) => offered(field))
      .map(({ field, label }) => ({
        label,
        lead: iconLead(ICONS[field]),
        meta: summaryOf(field) ?? 'Any',
        submenu: () => latest.current.fieldRows(field),
        run: nothing,
      })),
    { separator: true },
    { label: 'Clear filters', enabled: filtering, run: onClearAll },
  ];
  // The menus' rows as this render has them: an open menu reads them again
  // (`live`) whenever the filters change, so a value toggled from inside it
  // shows as the filters now are, Any and the fields' summaries too.
  const latest = useRef({ filterMenu, fieldRows, peopleRows });
  latest.current = { filterMenu, fieldRows, peopleRows };
  const showMenu = () =>
    void openMenu(filterMenu(), menuOrigin(), {
      label: `Filter ${noun}s`,
      live: () => latest.current.filterMenu(),
    });

  // F: the people alone; ⇧⌘F: every field, or the one asked for.
  useCommandHandler(
    'epics.choosePeople',
    () =>
      void openMenu(peopleRows(), menuOrigin(), {
        label: 'Assignee',
        live: () => latest.current.peopleRows(),
      }),
    !!people,
  );
  const showField = (field: FilterField) =>
    void openMenu(fieldRows(field), menuOrigin(), {
      label: FILTER_FIELDS.find((info) => info.field === field)?.label,
      live: () => latest.current.fieldRows(field),
    });
  useCommandHandler('issues.addFilter', (params) => {
    const field = params?.field;
    // None asked for, or one this bar doesn't offer: every one it does.
    if (!field || !fields.some((info) => info.field === field))
      return showMenu();
    showField(field);
  });
  // A field with nothing to pick but its none (No release: no issue has
  // one) isn't offered, unless a filter on it stands: the menu's row and a
  // pinned pill alike.
  const offered = (field: FilterField) =>
    !!summaryOf(field) || choicesOf(field).some((choice) => choice.id !== NONE);
  const pinnedFields = fields.filter(
    ({ field }) => pinned.includes(field) && offered(field),
  );
  useCommandHandler('issues.clearFiltersSelected', onClearAll);

  const pills: FilterPillView[] = [
    ...(people
      ? [
          {
            id: 'assignee',
            text:
              picked.length > 0
                ? `Assignee: ${peopleSummary}`
                : 'Assignee: anyone',
            title: shortcutFor('epics.choosePeople')
              ? `Filter by assignee (${shortcutFor('epics.choosePeople')})`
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
    // Pinned: always, `Release: any` until one is picked.
    ...pinnedFields.map(({ field, label }) => {
      const summary = summaryOf(field);
      return {
        id: field,
        text: `${label}: ${summary ?? 'any'}`,
        title: `Filter by ${label.toLowerCase()}`,
        icon: ICONS[field],
        ...(summary
          ? {
              onRemove: () => onClearField(field),
              removeLabel: `Remove the ${label.toLowerCase()} filter`,
            }
          : {}),
      };
    }),
    ...fields.flatMap(({ field, label }) => {
      const summary = !pinned.includes(field) && summaryOf(field);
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
    picked.length > 0 || fields.some(({ field }) => !!summaryOf(field));

  return (
    <IssueFilterBarPresenter
      pills={pills}
      // A pinned field's pill opens its values (F the assignee's); any
      // other, every field.
      onOpen={(id) => {
        const field = pinnedFields.find((info) => info.field === id);
        if (field) void runCommand('issues.addFilter', { field: field.field });
        else showMenu();
      }}
      addShortcut={shortcutFor('issues.addFilter')}
      filtering={filtering}
      onClear={onClearAll}
      count={
        filtering ? `${shown} of ${plural(total, noun)}` : plural(total, noun)
      }
      controls={controls}
    />
  );
}
