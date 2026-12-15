// An issue panel's parts, shaped for their presenters: its tabs, its files,
// the chips under its title, and a rich field's row.

import {
  attachmentUrl,
  isLocalAttachment,
  viewerKind,
} from '../../shared/attachments';
import type { Attachment, Face, RelatedIssue } from '../../shared/data/models';
import { formatAge, formatBytes } from '../../shared/format';
import type { ThreadTab } from '../../shared/issue-thread';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import type { PanelTab, PriorityLevel, SyncMarkView } from '../primitives';
import { embeddedFile } from './richImages';
import type { StatusAction } from './plugins';

/**
 * The tabs of an issue with details; none without. Worklogs only once read
 * with some: none logged, it waits for the header's Log time.
 */
export function issueThreadTabs({
  hasDetails,
  fetched,
  comments,
  activity,
  activityNew,
  worklogs,
}: {
  hasDetails: boolean;
  fetched: boolean;
  comments: number;
  activity: number;
  activityNew: boolean;
  worklogs: number;
}): PanelTab<ThreadTab>[] {
  if (!hasDetails) return [];
  return [
    {
      value: 'comments',
      label: 'Comments',
      count: fetched ? comments : undefined,
    },
    {
      value: 'activity',
      label: 'Activity',
      count: activity,
      dot: activityNew,
    },
    ...(fetched && worklogs === 0
      ? []
      : [
          {
            value: 'worklogs' as const,
            label: 'Worklogs',
            count: fetched ? worklogs : undefined,
          },
        ]),
  ];
}

/** The tab shown: the one chosen while it's offered, else the first. */
export function shownThreadTab(
  tabs: readonly PanelTab<ThreadTab>[],
  chosen: ThreadTab,
): ThreadTab {
  return tabs.some((tab) => tab.value === chosen)
    ? chosen
    : (tabs[0]?.value ?? 'comments');
}

/** Images and videos the viewer shows; every other file opens in Jira. */
export const viewable = (attachment: Attachment) =>
  viewerKind(attachment) !== null;

/** What a click on a file does: view it, play it, or open it in Jira. */
export function attachmentAction(attachment: Attachment) {
  const kind = viewerKind(attachment);
  if (kind === 'video') return 'Play';
  if (kind === 'image') return 'View';
  return isLocalAttachment(attachment.id) ? 'Not in Jira yet' : 'Open in Jira';
}

/** A file's tile. */
export function attachmentTile(
  attachment: Attachment,
  now: number,
): AttachmentTileView {
  const kind = viewerKind(attachment);
  return {
    id: attachment.id,
    name: attachment.filename,
    meta: `${formatBytes(attachment.size)} · ${formatAge(attachment.createdAt, now)}`,
    thumbnail: kind ? attachmentUrl(attachment.id, 'thumb') : undefined,
    video: kind === 'video',
    action: attachmentAction(attachment),
  };
}

/** A file the text embeds (posted at `near`), and how to draw it. */
export function attachmentRef(
  attachments: Attachment[],
  name: string,
  block: boolean,
  near?: number,
): { found?: Attachment; view: AttachmentRefView } {
  const file = embeddedFile(attachments, name, near);
  if (!file) return { view: { kind: 'missing', name } };
  const { found, kind, thumb } = file;
  if (kind === 'image') {
    return {
      found,
      view: { kind: 'image', name: found.filename, src: thumb, block },
    };
  }
  if (kind === 'video') {
    return {
      found,
      view: { kind: 'video', name: found.filename, poster: thumb, block },
    };
  }
  return { found, view: { kind: 'file', name: found.filename } };
}

/** The header's Pin button, as it stands. */
export function pinTool(pinned: boolean) {
  return pinned
    ? ({ icon: 'star-filled', tone: 'pin', label: 'Unpin' } as const)
    : ({ icon: 'star', label: 'Pin' } as const);
}

/** The pin button's look, pinned or not. */
export type PinToolView = ReturnType<typeof pinTool>;

/** Why a page isn't here: Jira's reason, else that it comes once online. */
export function issueUnavailable(issueKey: string, error?: string) {
  return error
    ? {
        title: `Couldn’t load ${issueKey}`,
        detail: error,
        tone: 'error' as const,
      }
    : {
        title: `${issueKey} isn’t here yet`,
        detail: 'It loads from Jira once you’re online.',
      };
}

/** A chip under an issue's title. */
interface LabelChip {
  title: string;
  mark?: SyncMarkView;
  /** Set where it can change: the chip opens its menu. */
  onClick?: () => void;
}

/** What `issueLabelsView` shapes: an issue's values and what each chip does. */
export interface IssueLabelsInput {
  status: { kind: StatusKind; name: string };
  /** `isMe` reads "You". */
  assignee?: Face & { isMe: boolean };
  /** What the assignee is called here ("Lead" on an epic); "Assignee". */
  assigneeRole?: string;
  /** `level` colours the dot; a custom priority has none. */
  priority?: { name: string; level?: PriorityLevel };
  /** `onPreview`: resting on its chip previews the epic (`previewIssue`). */
  epic?: {
    name: string;
    tone: EpicTone;
    onPreview?: (element: Element | null) => void;
  };
  sprint?: string;
  /** The due day, shown as a target (`Target 14 Nov`, an epic's). */
  target?: string;
  fixVersions?: string[];
  /** How big it is (`10 issues · 27 pts`, an epic's). */
  size?: string;
  /** What blocks it and isn't done. */
  blockers?: Pick<RelatedIssue, 'key' | 'summary'>[];
  onBlockedBy?: () => void;
  onStatus?: () => void;
  onAssignee?: () => void;
  onPriority?: () => void;
  onEpic?: () => void;
  onSprint?: () => void;
  /** Set where links can be added: a chip opens the relations to pick from. */
  onLink?: () => void;
  /** Set where the issue's other fields show: a last chip opens their menu. */
  onMore?: () => void;
  /** A fix version's chip opens its release's page (`releases.open`). */
  onFixVersion?: (name: string) => void;
  /** Plugins' buttons beside the status (`useStatusActions`). */
  statusActions?: StatusAction[];
  /** A change not in Jira yet, or refused (and why). */
  statusSync?: SyncMarkView;
  assigneeSync?: SyncMarkView;
  prioritySync?: SyncMarkView;
  epicSync?: SyncMarkView;
  sprintSync?: SyncMarkView;
}

/** The chips under an issue's title; the ones without a value are left out. */
export interface IssueLabelsView {
  status: LabelChip & {
    kind: StatusKind;
    name: string;
    /** Plugins' buttons beside it. */
    actions?: StatusAction[];
  };
  assignee?: LabelChip & { name: string; person?: Face };
  priority?: LabelChip & { name: string; level?: PriorityLevel };
  epic?: LabelChip & {
    name: string;
    tone: EpicTone;
    onPreview?: (element: Element | null) => void;
  };
  sprint?: LabelChip & { name: string };
  target?: string;
  fixVersions: string[];
  size?: string;
  /** `Blocked by ONE-12 +1`, its tooltip naming them all. */
  blockedBy?: { text: string; title: string; onClick?: () => void };
  onLink?: () => void;
  onMore?: () => void;
  onFixVersion?: (name: string) => void;
}

const chip = (
  name: string,
  mark: SyncMarkView | undefined,
  onClick: (() => void) | undefined,
): LabelChip => ({
  title: onClick ? `Change ${name.toLowerCase()}` : name,
  mark,
  onClick,
});

/** With a person, your own chip's tooltip says it's you; none, it's a way to pick one. */
function assigneeChip({
  assignee,
  assigneeRole: role = 'Assignee',
  assigneeSync: mark,
  onAssignee: onClick,
}: IssueLabelsInput): IssueLabelsView['assignee'] {
  const name = assignee?.isMe ? 'You' : assignee?.name;
  if (assignee && name) {
    const title = onClick
      ? `Change ${role.toLowerCase()}`
      : assignee.isMe
        ? `${role}: ${assignee.name}`
        : role;
    return { name, person: assignee, title, mark, onClick };
  }
  return onClick
    ? { ...chip(role, mark, onClick), name: 'Unassigned' }
    : undefined;
}

function blockedByChip(
  blockers: IssueLabelsInput['blockers'] = [],
  onClick?: () => void,
): IssueLabelsView['blockedBy'] {
  const [first] = blockers;
  if (!first) return undefined;
  const more = blockers.length - 1;
  const names = blockers.map((item) => `${item.key} ${item.summary}`.trim());
  return {
    text: `Blocked by ${first.key}${more > 0 ? ` +${more}` : ''}`,
    title: `Blocked by ${names.join(', ')}`,
    onClick,
  };
}

export function issueLabelsView(input: IssueLabelsInput): IssueLabelsView {
  const { status, priority, epic, sprint } = input;
  return {
    status: {
      ...chip('Status', input.statusSync, input.onStatus),
      ...status,
      ...(input.statusActions?.length ? { actions: input.statusActions } : {}),
    },
    assignee: assigneeChip(input),
    priority: priority && {
      ...chip('Priority', input.prioritySync, input.onPriority),
      ...priority,
    },
    epic: epic && { ...chip('Epic', input.epicSync, input.onEpic), ...epic },
    sprint: sprint
      ? { ...chip('Sprint', input.sprintSync, input.onSprint), name: sprint }
      : undefined,
    target: input.target,
    fixVersions: input.fixVersions ?? [],
    size: input.size,
    blockedBy: blockedByChip(input.blockers, input.onBlockedBy),
    onLink: input.onLink,
    onMore: input.onMore,
    onFixVersion: input.onFixVersion,
  };
}

/** How a rich field's row shows, from what it holds and what's going on in it. */
export interface RichFieldRow {
  empty: boolean;
  /** `add`: empty, can be edited; `name`: empty, can't; `fold`: has text. */
  heading: 'add' | 'name' | 'fold';
  /** Its first words beside the name: only while folded and not edited. */
  detail?: string;
  /** Its text shows under the heading. */
  showsText: boolean;
  /** Anything shows under the heading. */
  hasBody: boolean;
  /** Edit shows on hover. */
  canEdit: boolean;
}

export function richFieldRow({
  text,
  preview,
  expanded,
  editable,
  editing,
  suggestion,
  error,
}: {
  text: string;
  preview: string;
  expanded: boolean;
  editable: boolean;
  editing: boolean;
  suggestion: boolean;
  error: boolean;
}): RichFieldRow {
  const empty = !text.trim();
  const showsText = expanded && !empty;
  return {
    empty,
    heading: !empty ? 'fold' : editable ? 'add' : 'name',
    detail: expanded || editing ? undefined : preview,
    showsText,
    hasBody: error || suggestion || editing || showsText,
    canEdit: !editing && editable && !empty,
  };
}

export type AttachmentRefView =
  /** An image the app shows: its thumbnail inline, or a chip in a sentence. */
  | { kind: 'image'; name: string; src: string; block: boolean }
  /** A video the app plays: its poster inline, or a chip in a sentence. */
  | { kind: 'video'; name: string; poster: string; block: boolean }
  /** Any other file: a chip that opens it in Jira. */
  | { kind: 'file'; name: string }
  /** A name the issue no longer lists. */
  | { kind: 'missing'; name: string };

export interface AttachmentTileView {
  id: string;
  name: string;
  /** "240 KB · 2d". */
  meta: string;
  /** The thumbnail URL, for an image or video the app shows. */
  thumbnail?: string;
  /** A video: drawn with a play badge. */
  video?: boolean;
  /** What a click does: "View", "Play" or "Open in Jira". */
  action: string;
}
