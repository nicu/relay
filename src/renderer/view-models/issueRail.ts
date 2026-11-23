// An issue's rail, shaped for `IssueRailPresenter`: Details' rows, its
// Development and Links, an epic's Releases.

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
import type {
  DevRowView,
  FieldView,
  LinkView,
  ReleaseView,
} from '../presenters/IssueRailPresenter';
import type { LinkBrand } from '../primitives';
import { syncMarkView } from './syncStatus';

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
      mono: true,
      onOpen: open(branch.url),
    })),
    ...dev.pullRequests.map((pr): DevRowView => ({
      id: `pr:${pr.id}`,
      kind: 'pull-request',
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

/** A release's row: its diamond fills once all its issues are done. */
export function releaseView(release: EpicRelease): ReleaseView {
  return {
    name: release.name,
    done: release.done === release.total,
    progress: `${release.done}/${release.total}`,
  };
}

/** The Details rows that open a field's menu. */
export type FieldCommand =
  | 'issue.changeStatus'
  | 'issue.changeAssignee'
  | 'issue.changeReporter'
  | 'issue.changePriority'
  | 'issue.changeEpic'
  | 'issue.changeSprint'
  | 'issue.changeFixVersions';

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
      mark: syncMarkView('start date', data.pending.fields.startDate),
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
        mark: syncMarkView('story points', data.pending.fields.points),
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

/** An issue's Details: status, people, priority, type, epic, sprint… */
export function issueFieldViews(
  data: IssueDetails,
  { change, editor, openRelease, offScreen }: FieldActions,
): FieldView[] {
  const changed = data.pending.fields;
  const { issue } = data;
  const priority = data.priority ? priorityLevel(data.priority) : undefined;
  const epic = issue.epic && epicView(issue.epic);
  return [
    {
      label: 'Status',
      value: issue.status.name,
      dot: { status: statusKind(issue.status) },
      mark: syncMarkView('status', data.pending.status),
      onChange: change('issue.changeStatus'),
    },
    {
      label: 'Assignee',
      ...personField(data.assignee, 'Unassigned'),
      mark: syncMarkView('assignee', data.pending.assignee),
      onChange: change('issue.changeAssignee'),
    },
    {
      label: 'Reporter',
      ...personField(data.reporter, 'None'),
      mark: syncMarkView('reporter', changed.reporter),
      ...unless(offScreen, 'reporter', {
        onChange: change('issue.changeReporter'),
      }),
    },
    {
      label: 'Priority',
      value: data.priority ?? 'None',
      dot: priority ? { priority } : undefined,
      mark: syncMarkView('priority', changed.priority),
      ...unless(offScreen, 'priority', {
        onChange: change('issue.changePriority'),
      }),
    },
    { label: 'Type', value: issue.type },
    ...(epic || data.epicChoices.length > 0
      ? [
          {
            label: 'Epic',
            value: epic ? epic.name : 'None',
            dot: epic ? { epic: epic.tone } : undefined,
            mark: syncMarkView('epic', changed.epic),
            onChange:
              data.epicChoices.length > 0 && !offScreen?.includes('epic')
                ? change('issue.changeEpic')
                : undefined,
          },
        ]
      : []),
    ...(data.sprint || data.canSprint
      ? [
          {
            label: 'Sprint',
            value: data.sprint ?? 'Backlog',
            mark: syncMarkView('sprint', changed.sprint),
            onChange:
              data.canSprint && !offScreen?.includes('sprint')
                ? change('issue.changeSprint')
                : undefined,
          },
        ]
      : []),
    {
      label: 'Fix version',
      value: listValue(data.fixVersions),
      mark: syncMarkView('fix versions', changed.fixVersions),
      ...unless(offScreen, 'fixVersions', {
        onChange: change('issue.changeFixVersions'),
      }),
      opens: openRelease
        ? data.fixVersions.map((name) => ({
            name,
            onOpen: () => openRelease(name),
          }))
        : undefined,
    },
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
  const changed = data.pending.fields;
  const day = (value: string | null | undefined) =>
    value ? epicDay(value, now) : 'None';
  return [
    {
      label: 'Lead',
      ...personField(data.assignee, 'None'),
      mark: syncMarkView('lead', data.pending.assignee),
      onChange: change('issue.changeAssignee'),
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
