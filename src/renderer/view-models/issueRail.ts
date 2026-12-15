// An issue's rail, shaped for its presenters (`IssueFieldsPresenter`, …): Details' rows, its
// Development and Links, an epic's Releases.

import type { StatusAction } from './plugins';
import type { IssueDevelopment, IssueWebLink } from '../../shared/data/models';
import type { IssueDetails } from '../../shared/data/queries';
import type { EpicRelease } from '../../shared/epic';
import { epicDay } from '../../shared/epic-page';
import {
  listValue,
  personValue,
  pointsValue,
} from '../../shared/field-choices';
import { formatAge, plural } from '../../shared/format';
import type { RailField } from '../../shared/issue-rail';
import { epicView, priorityLevel, statusKind } from '../../shared/workflow';
import type { RailFieldEditor } from '../hooks/useRailFieldEditor';
import type { Face } from '../../shared/data/models';
import type { ReleasePlace } from '../../shared/release-lanes';
import type { StatusKind } from '../../shared/workflow';
import { testPart } from '../primitives';
import type {
  IconName,
  LinkBrand,
  PropDot,
  RailItemAction,
  RailReason,
  RailRun,
  SyncMarkView,
} from '../primitives';
import type { IssueTypeView } from './issueRow';
import { syncMarkView } from './syncStatus';

export interface FieldView {
  label: string;
  value: string;
  dot?: PropDot;
  /** A person: their avatar before the name. */
  person?: Face;
  /** A change to it not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Set where it can change here (status, assignee): the value opens its menu. */
  onChange?: () => void;
  /**
   * Pages its values open (a fix version's release): a button each after
   * the value, which itself still opens the field's menu.
   */
  opens?: { name: string; onOpen: () => void }[];
  /** Plugins' buttons beside it (the status's, slot `issue.status`). */
  actions?: StatusAction[];
  /** Resting on the value previews what it names (the epic), in place of a tooltip. */
  onPreview?: (element: Element | null) => void;
  /** Being edited in place (labels, a date, points): the field instead of the value. */
  editing?: {
    value: string;
    type: 'text' | 'date' | 'number';
    placeholder?: string;
    onChange: (value: string) => void;
    onCommit: () => void;
    onCancel: () => void;
  };
}

/** A Details row as drawn: its test id (its chip's) and what a click does. */
export interface FieldRowView extends FieldView {
  testId: string;
  /** The value's tooltip, while a click changes it. */
  title?: string;
}

export interface DevRowView {
  id: string;
  /** `commits`: the commits, or one commit; `file`: files read (the Assistant's Used in this chat). */
  kind: 'branch' | 'pull-request' | 'commits' | 'checks' | 'file';
  label: string;
  mono?: boolean;
  meta?: string;
  pill?: { tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted'; label: string };
  /** Checks: passing or not, for the glyph's colour. */
  ok?: boolean;
  /** Its glyph: the kind's icon, or the checks' status icon (`checks`). */
  icon?: IconName;
  checks?: StatusKind;
  onOpen?: () => void;
}

export interface LinkView {
  id: string;
  title: string;
  host: string;
  url: string;
  brand: LinkBrand;
  letter: string;
  /** What the row says beside the title instead of the host (a doc's scope and snapshot). */
  meta?: string;
  /** Its own button, beside the title. */
  action?: RailItemAction;
}

export interface RelatedView {
  key: string;
  summary: string;
  /** None for an issue Relay doesn't hold yet: the row is its key alone. */
  status?: StatusKind;
  type?: IssueTypeView;
  /** How it relates, after the summary; none where its group says so. */
  relation?: string;
  /** Why it's related, each with its icon (Connections), before `relation`. */
  reasons?: RailReason[];
  /** A link not in Jira yet, or refused (and why). */
  sync?: SyncMarkView;
  /** Its own button at the end (a mention's Link). */
  action?: RailItemAction;
  /** Its summary in pieces, the `hit` ones strong (the words a search matched). */
  runs?: readonly RailRun[];
  /** Its tooltip: why it's listed (a similar issue's reasons). */
  why?: string;
}

/** One place naming the issue: where (`Comment by Ana Pop`), and its words. */
export interface MentionPlaceView {
  id: string;
  icon: IconName;
  /** The excerpt as text (its tooltip, type-to-find). */
  text: string;
  /** The excerpt, the key marked. */
  runs: RailRun[];
  /** Where it is: `Description`, `Comment by Ana Pop`, a field's name. */
  where: string;
}

/** A release's row: its mark (its place in time), name and `done/total`. */
export interface ReleaseRowView {
  name: string;
  /** `3/4`; `Fri 20 Nov · 3/8`. */
  meta: string;
  place: ReleasePlace;
}

/** A link's service, for its tile: by host. */
function brandOf(link: IssueWebLink): { brand: LinkBrand; letter: string } {
  const host = link.host.toLowerCase();
  if (host.endsWith('figma.com')) return { brand: 'figma', letter: 'F' };
  if (host.endsWith('atlassian.net') || host.endsWith('atlassian.com')) {
    return {
      brand: 'atlassian',
      letter: link.url.includes('/wiki') ? 'C' : 'J',
    };
  }
  if (host.endsWith('slack.com')) return { brand: 'slack', letter: 'S' };
  if (host.endsWith('google.com')) return { brand: 'google', letter: 'D' };
  if (host.endsWith('github.com')) return { brand: 'github', letter: 'G' };
  if (host.endsWith('notion.so') || host.endsWith('notion.site')) {
    return { brand: 'notion', letter: 'N' };
  }
  return { brand: 'other', letter: (host[0] ?? '?').toUpperCase() };
}

/**
 * A link's row: its title, and its site beside it unless the title already
 * says it (a link titled by its address, `dev.example.com/…`).
 */
export function linkView(link: IssueWebLink): LinkView {
  const saysHost = link.title.toLowerCase().startsWith(link.host.toLowerCase());
  return {
    id: link.id,
    title: link.title,
    host: link.host,
    url: link.url,
    ...brandOf(link),
    ...(saysHost && { meta: '' }),
  };
}

const REVIEW_PILLS = {
  approved: { tone: 'ok', label: 'Approved' },
  'changes-requested': { tone: 'sel', label: 'Changes requested' },
  pending: { tone: 'muted', label: 'In review' },
} as const;

const STATUS_PILLS = {
  open: { tone: 'ok', label: 'Open' },
  draft: { tone: 'muted', label: 'Draft' },
  merged: { tone: 'rev', label: 'Merged' },
  declined: { tone: 'bad', label: 'Declined' },
} as const;

/**
 * Development's rows: branches, pull requests, the commits and the checks.
 * `open`: what a row with a URL does.
 */
export function devRowViews(
  dev: IssueDevelopment,
  now: number,
  open: (url?: string) => (() => void) | undefined,
): DevRowView[] {
  const rows: DevRowView[] = [
    ...dev.branches.map((branch): DevRowView => ({
      id: `branch:${branch.repo ?? ''}:${branch.name}`,
      kind: 'branch',
      label: branch.name,
      icon: devRowIcon('branch'),
      mono: true,
      onOpen: open(branch.url),
    })),
    ...dev.pullRequests.map((pr): DevRowView => ({
      id: `pr:${pr.id}`,
      kind: 'pull-request',
      icon: devRowIcon('pull-request'),
      label: `${pr.id.startsWith('#') ? pr.id : `#${pr.id}`} ${pr.title}`,
      // An open PR shows its review; a closed one how it closed.
      pill:
        pr.status === 'open' && pr.review
          ? REVIEW_PILLS[pr.review]
          : STATUS_PILLS[pr.status],
      onOpen: open(pr.url),
    })),
  ];
  if (dev.commits.count > 0) {
    const latest = dev.commits.latest;
    rows.push({
      id: 'commits',
      kind: 'commits',
      icon: devRowIcon('commits'),
      label: plural(dev.commits.count, 'commit'),
      meta: latest
        ? [latest.id, latest.at && formatAge(latest.at, now)]
            .filter(Boolean)
            .join(' · ')
        : undefined,
      onOpen: open(latest?.url),
    });
  }
  if (dev.builds && dev.builds.total > 0) {
    const ok = dev.builds.failed === 0;
    rows.push({
      id: 'checks',
      kind: 'checks',
      label: ok ? 'Checks passed' : `${dev.builds.failed} checks failed`,
      meta: `${dev.builds.passed} / ${dev.builds.total}`,
      ok,
      checks: checksStatus(ok),
    });
  }
  return rows;
}

/** A row's glyph, but for the checks': the kind is its icon's name. */
export function devRowIcon(kind: Exclude<DevRowView['kind'], 'checks'>) {
  return kind === 'commits' ? 'commit' : kind;
}

/** The checks' status glyph. */
export function checksStatus(ok: boolean | undefined) {
  return ok ? 'ready' : 'failedQA';
}

/** A release's row: shipped's mark once all its issues are done, else current's. */
export function releaseView(release: EpicRelease): ReleaseRowView {
  return {
    name: release.name,
    meta: `${release.done}/${release.total}`,
    place: {
      role: release.done === release.total ? 'recent' : 'current',
      late: false,
    },
  };
}

/** The Details rows that open a field's menu. */
export type FieldCommand =
  | 'issues.changeStatus'
  | 'issues.changeAssignee'
  | 'issues.changeReporter'
  | 'issues.changePriority'
  | 'issues.changeEpic'
  | 'issues.changeSprint'
  | 'issues.changeFixVersions';

/** What a row can do: open a field's menu, or edit in place. */
export interface FieldActions {
  change: (command: FieldCommand) => () => void;
  editor: RailFieldEditor;
  /** Set where a release's page can open: each fix version gets a button. */
  openRelease?: (name: string) => void;
  /**
   * Fields the issue's edit screen turned down (shared/off-screen.ts): their
   * rows show, and offer no change.
   */
  offScreen?: readonly string[];
  /** Plugins' buttons beside the status (`useStatusActions`). */
  statusActions?: StatusAction[];
  /**
   * Whether the issue's project has a release to pick: false hides an
   * empty Fix version; unknown shows it.
   */
  versions?: boolean;
  /** What previews an issue by its key on hover (the epic's row): `previewIssue`. */
  preview?: (key: string) => (element: Element | null) => void;
}

/** A row's change, unless the issue's screen lacks its field. */
const unless = <T extends object>(
  offScreen: readonly string[] | undefined,
  field: string,
  change: T,
): T | Record<string, never> => (offScreen?.includes(field) ? {} : change);

/** A row edited in place: its value, or the field while it's edited. */
function editable(
  editor: RailFieldEditor,
  field: RailField,
  current: string,
  type: 'text' | 'date' | 'number',
  placeholder?: string,
): Pick<FieldView, 'onChange' | 'editing'> {
  return {
    onChange: () => editor.start(field, current),
    editing:
      editor.edit?.field === field
        ? {
            value: editor.edit.value,
            type,
            placeholder,
            onChange: editor.change,
            onCommit: editor.commit,
            onCancel: editor.cancel,
          }
        : undefined,
  };
}

/** A person's value and face. */
const personField = (
  who: IssueDetails['assignee'] | IssueDetails['reporter'],
  none: string,
) =>
  who
    ? { value: personValue(who, none), person: who }
    : { value: personValue(who, none) };

/** Start, where the site has the field or the issue has a day. */
function startField(
  data: IssueDetails,
  editor: RailFieldEditor,
  value: string,
  offScreen?: readonly string[],
): FieldView[] {
  if (!data.hasStartDate && !data.startDate) return [];
  return [
    {
      label: 'Start',
      value,
      mark: syncMarkView('start date', data.pendingFields.fields.startDate),
      ...(data.hasStartDate
        ? unless(
            offScreen,
            'startDate',
            editable(editor, 'startDate', data.startDate ?? '', 'date'),
          )
        : {}),
    },
  ];
}

/** Story points where the issue has them, else its estimate; else no row. */
function sizeField(
  data: IssueDetails,
  editor: RailFieldEditor,
  offScreen?: readonly string[],
): FieldView[] {
  if (data.points) {
    return [
      {
        label: 'Points',
        value: pointsValue(data.points),
        mark: syncMarkView('story points', data.pendingFields.fields.points),
        ...unless(
          offScreen,
          'points',
          editable(
            editor,
            'points',
            data.points.value === null ? '' : String(data.points.value),
            'number',
          ),
        ),
      },
    ];
  }
  return data.estimate ? [{ label: 'Estimate', value: data.estimate }] : [];
}

/**
 * Which of an issue's menu fields can change here: one rule for its page's
 * rail (`issueFieldViews`) and a peek's chips (`useIssueLabels`), so both
 * offer the same (docs/ui-structure.md › One issue view). A field the
 * issue's edit screen turns down (`offScreen`) offers none; the epic and
 * sprint only with choices.
 */
export function fieldChanges(
  data: IssueDetails,
  offScreen: readonly string[] | undefined,
) {
  const on = (field: string) => !offScreen?.includes(field);
  return {
    status: true,
    assignee: true,
    reporter: on('reporter'),
    priority: on('priority'),
    epic: data.epicChoices.length > 0 && on('epic'),
    sprint: data.canSprint && on('sprint'),
    fixVersions: on('fixVersions'),
  };
}

/**
 * An issue's Details: status, people, priority, type, epic, sprint… A row
 * that has no value and can't be set here isn't shown (Epic, Sprint,
 * Priority, Fix version: docs/modules.md › Shown when there's something).
 */
export function issueFieldViews(
  data: IssueDetails,
  {
    change,
    editor,
    openRelease,
    offScreen,
    statusActions,
    versions,
    preview,
  }: FieldActions,
): FieldView[] {
  const changed = data.pendingFields.fields;
  const { issue } = data;
  const priority = data.priority ? priorityLevel(data.priority) : undefined;
  const epic = issue.epic && epicView(issue.epic);
  const can = fieldChanges(data, offScreen);
  const when = (allowed: boolean, command: FieldCommand) =>
    allowed ? { onChange: change(command) } : {};
  return [
    {
      label: 'Status',
      value: issue.status.name,
      dot: { status: statusKind(issue.status) },
      mark: syncMarkView('status', data.pendingFields.status),
      onChange: change('issues.changeStatus'),
      ...(statusActions?.length ? { actions: statusActions } : {}),
    },
    {
      label: 'Assignee',
      ...personField(data.assignee, 'Unassigned'),
      mark: syncMarkView('assignee', data.pendingFields.assignee),
      onChange: change('issues.changeAssignee'),
    },
    {
      label: 'Reporter',
      ...personField(data.reporter, 'None'),
      mark: syncMarkView('reporter', changed.reporter),
      ...when(can.reporter, 'issues.changeReporter'),
    },
    ...(data.priority || can.priority
      ? [
          {
            label: 'Priority',
            value: data.priority ?? 'None',
            dot: priority ? { priority } : undefined,
            mark: syncMarkView('priority', changed.priority),
            ...when(can.priority, 'issues.changePriority'),
          },
        ]
      : []),
    { label: 'Type', value: issue.type },
    ...(epic || data.epicChoices.length > 0
      ? [
          {
            label: 'Epic',
            value: epic ? epic.name : 'None',
            dot: epic ? { epic: epic.tone } : undefined,
            mark: syncMarkView('epic', changed.epic),
            ...(issue.epic && preview
              ? { onPreview: preview(issue.epic.key) }
              : {}),
            ...when(can.epic, 'issues.changeEpic'),
          },
        ]
      : []),
    ...(data.sprint || data.canSprint
      ? [
          {
            label: 'Sprint',
            value: data.sprint ?? 'Backlog',
            mark: syncMarkView('sprint', changed.sprint),
            ...when(can.sprint, 'issues.changeSprint'),
          },
        ]
      : []),
    ...(data.fixVersions.length > 0 || (can.fixVersions && versions !== false)
      ? [
          {
            label: 'Fix version',
            value: listValue(data.fixVersions),
            mark: syncMarkView('fix versions', changed.fixVersions),
            ...when(can.fixVersions, 'issues.changeFixVersions'),
            opens: openRelease
              ? data.fixVersions.map((name) => ({
                  name,
                  onOpen: () => openRelease(name),
                }))
              : undefined,
          },
        ]
      : []),
    ...sizeField(data, editor, offScreen),
    {
      label: 'Labels',
      value: listValue(data.labels),
      mark: syncMarkView('labels', changed.labels),
      ...unless(
        offScreen,
        'labels',
        editable(
          editor,
          'labels',
          data.labels.join(' '),
          'text',
          'frontend api-v2',
        ),
      ),
    },
    ...startField(data, editor, data.startDate ?? 'None', offScreen),
    {
      label: 'Due',
      value: data.dueDate ?? 'None',
      mark: syncMarkView('due date', changed.duedate),
      ...unless(
        offScreen,
        'duedate',
        editable(editor, 'duedate', data.dueDate ?? '', 'date'),
      ),
    },
  ];
}

/** An epic's Details: its lead and its days, and its labels. */
export function epicFieldViews(
  data: IssueDetails,
  { change, editor }: FieldActions,
  now: number,
): FieldView[] {
  const changed = data.pendingFields.fields;
  const day = (value: string | null | undefined) =>
    value ? epicDay(value, now) : 'None';
  return [
    {
      label: 'Lead',
      ...personField(data.assignee, 'None'),
      mark: syncMarkView('lead', data.pendingFields.assignee),
      onChange: change('issues.changeAssignee'),
    },
    ...startField(data, editor, day(data.startDate)),
    {
      label: 'Target',
      value: day(data.dueDate),
      mark: syncMarkView('target', changed.duedate),
      ...editable(editor, 'duedate', data.dueDate ?? '', 'date'),
    },
    {
      label: 'Labels',
      value: listValue(data.labels),
      mark: syncMarkView('labels', changed.labels),
      ...editable(editor, 'labels', data.labels.join(' '), 'text'),
    },
  ];
}

/** A row's tooltip: what a click does, while there's one to make. */
export function fieldActionTitle(field: FieldView) {
  return field.onChange && !field.editing
    ? `Change ${field.label.toLowerCase()}`
    : undefined;
}

/** Fields whose label here isn't the name they go by under an issue's title. */
const FIELD_TEST_IDS: Partial<Record<string, string>> = {
  Lead: 'issue-assignee',
  Target: 'issue-due-date',
  Due: 'issue-due-date',
  'Fix version': 'issue-fix-versions',
};

/** A field's id, the same as its chip's: `issue-status`. */
export const fieldTestId = (label: string) =>
  FIELD_TEST_IDS[label] ?? testPart('issue', label) ?? 'issue';

/** Details' rows as drawn: each with its test id and tooltip. */
export const fieldRows = (fields: readonly FieldView[]): FieldRowView[] =>
  fields.map((field) => ({
    ...field,
    testId: fieldTestId(field.label),
    // A value that previews has no tooltip: its preview says more.
    title: field.onPreview ? undefined : fieldActionTitle(field),
  }));
