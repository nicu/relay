// Issues: changing one. The field menus a window opens (their pick goes to
// Jira), moves and what they ask, links, files, new issues and drafts, and
// the batches a selection's menu runs. Jira writes go through the outbox.

import { z } from 'zod';
import type { FollowUp } from '../../commands';
import type { Person } from '../../data/models';
import { checkedBy, command, noInput, oneOf, typed } from '../../operations';
import type {
  DraftPublishOutcome,
  IssueStatus,
  MoveAsks,
} from '../../data/models';
import type { BatchMoveOutcome, BatchOutcome } from '../../batch';
import { CALENDAR_LAYOUT_SHOWN } from '../../issue-calendar';
import { isRichFieldId } from '../../rich-fields';
import type { StatusRoute } from '../../status-routes';
import {
  isFieldEdit,
  LINK_SIDES,
  MOVE_FIELD_KINDS,
  status,
} from './operations';

const key = z.string();
const keys = z.array(key);

/**
 * A field menu's target: one issue, or (`keys`, several) the selection it
 * belongs to, whose menu then changes all of them (`PaletteSpec.many`).
 */
const selectionField = z.object({ key, keys: keys.optional() });

/** A day as `YYYY-MM-DD`, or null: none. */
const day = z.string().nullable().optional();

const richFieldId = checkedBy(isRichFieldId, 'a rich-text field');

/** What a move's screen asks for (`MoveAsks`), as `issues.moveAsks` read it. */
const moveAsks = z.object({
  fields: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: oneOf(MOVE_FIELD_KINDS),
      options: z
        .array(z.object({ id: z.string(), name: z.string() }))
        .optional(),
    }),
  ),
  worklog: z.enum(['required', 'optional']).nullable(),
});

export const ISSUE_EDIT_COMMANDS = {
  /**
   * Puts the cursor in the issue's comment box, where the issue is shown;
   * with `text` (Markdown), drafts it there first, to edit and send.
   */
  'issues.comment': command({
    host: 'window',
    title: 'Comment',
    palette: { appliesTo: 'issue', single: true, title: 'Comment on {key}' },
    input: z.object({ key, text: z.string().optional() }),
  }),
  /**
   * Moves the issue to a status through a dialog asking what the move's
   * screen wants (its required fields, a worklog); `logWork` asks for time
   * even when the screen doesn't (Jira turned the move down without it).
   */
  'issues.moveWithFields': command({
    host: 'window',
    title: 'Move…',
    input: z.object({
      key,
      statusId: z.string(),
      logWork: z.boolean().optional(),
      /** Jira's words for turning the move down, shown above the form. */
      refusal: z.string().optional(),
      /** What the move asks for, as just read (`issues.moveAsks`); else read now. */
      prepared: z.object({ to: status, asks: moveAsks }).optional(),
      /** The rule's ask this move approves. */
      approves: z.string().optional(),
      /**
       * Run once the move is made (a plugin's walk going on after a step
       * that asked for time, docs/plans/status-walk-plugin.md).
       */
      then: typed<FollowUp>().optional(),
    }),
  }),
  /** The statuses the issue can move to, as a menu; the pick goes to Jira. */
  'issues.changeStatus': command({
    // A row's (or the shown issue's) fields, by their letter.
    keys: 'S',
    host: 'window',
    title: 'Change status…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change status of {key}…',
      keywords: 'transition move',
    },
    input: selectionField,
  }),
  /**
   * Moves the issue on the board shown into a column (`status:in-review`),
   * or the next or previous one (`step`, ⇧→ ⇧←): to the one status of that
   * column Jira's workflow leads to from where it is, a menu of them when
   * there are several, a toast when none. `at`: where a menu opens (the drop).
   */
  'issues.moveToColumn': command({
    host: 'window',
    title: 'Move to column',
    palette: {
      appliesTo: 'issue',
      single: true,
      keywords: 'board status transition left right',
      // The selection's key goes in each entry's place.
      entries: [
        {
          title: 'Move {key} to the next column',
          params: { key: '', step: 1 },
        },
        {
          title: 'Move {key} to the previous column',
          params: { key: '', step: -1 },
        },
      ],
    },
    input: z.object({
      key,
      /** Several cards dragged together (a selection): all of them move. */
      keys: keys.optional(),
      /** The column by id; else `step`. */
      column: z.string().optional(),
      /** The board's next column (1) or previous (-1) from the card's. */
      step: z.union([z.literal(1), z.literal(-1)]).optional(),
      at: z.object({ x: z.number(), y: z.number() }).optional(),
    }),
  }),
  /** Who the issue can go to, as a menu (Assign to Me, Unassign). */
  'issues.changeAssignee': command({
    keys: 'A',
    host: 'window',
    title: 'Change assignee…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change assignee of {key}…',
    },
    input: selectionField,
  }),
  /** The next draft issue's key (`D-<n>`), its number taken for good. */
  'issues.newDraftKey': command({
    host: 'main',
    title: 'New issue draft key',
    input: noInput,
    output: typed<string>(),
  }),
  /**
   * What the New issue form offers: the projects the app knows (the most
   * used first), and for `projectKey` (default: the first) its issue types
   * and epics. Online, the types come from Jira and are kept for offline.
   */
  'issues.createOptions': command({
    host: 'main',
    title: 'New issue options',
    input: z.object({ projectKey: z.string().optional() }).optional(),
    output: typed<{
      projects: string[];
      projectKey: string | null;
      types: { id: string; name: string }[];
      epics: { key: string; summary: string }[];
      /** Who Jira gives it to when none is named (Automatic), as last read. */
      defaultAssignee: Person | null;
      /** The project's unreleased versions, for Release. */
      versions: { id: string; name: string }[];
    }>(),
  }),
  /**
   * Where an issue can move from its status, for the status menu: Jira's
   * transitions for it, as read (fresh) or read now. `waiting`: a status
   * change of it isn't in Jira yet, so where it leads isn't known; `offline`
   * / `failed`: never read and Jira can't be asked now.
   */
  'issues.transitions': command({
    // A plugin walking statuses reads where the issue can go next.
    effect: 'read',
    host: 'main',
    title: 'Status choices',
    input: z.object({ key }),
    output: typed<{
      state: 'ready' | 'waiting' | 'offline' | 'failed';
      /**
       * The statuses it can move to and the one it's in, in the project's
       * workflow order; empty unless `ready`.
       */
      moves: IssueStatus[];
    }>(),
  }),
  /**
   * What moving the issue to a status asks for, read from Jira just before
   * the move: its screen's required fields the issue has no value for, and
   * its worklog (`asks` null: nothing). `unknown`: Jira can't be asked
   * (offline, not in Jira yet), so the move goes as it is; `gone`: Jira no
   * longer offers that move.
   */
  'issues.moveAsks': command({
    host: 'main',
    title: 'Move requirements',
    input: z.object({ key, statusId: z.string() }),
    output: typed<{
      state: 'ready' | 'unknown' | 'gone';
      /** The status it leads to, when `ready`. */
      to: IssueStatus | null;
      asks: MoveAsks | null;
    }>(),
  }),
  /**
   * The statuses a route reaches from where the issue is (docs/plans/
   * playbooks.md › Status routes), beyond its direct moves: each with the
   * statuses it passes through, the shortest first.
   */
  'issues.routes': command({
    host: 'main',
    title: 'Status routes',
    input: z.object({ key }),
    output: typed<{ routes: StatusRoute[] }>(),
  }),
  /** The site's priorities: kept, else read from Jira now. */
  'issues.priorities': command({
    host: 'main',
    title: 'Priorities',
    input: noInput,
    output: typed<{ id: string; name: string }[]>(),
  }),
  /** Opens the sprint menu of an issue (its sprints, and the backlog). */
  'issues.changeSprint': command({
    host: 'window',
    title: 'Change sprint…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Move {key} to a sprint…',
      keywords: 'sprint backlog iteration',
    },
    input: selectionField,
  }),
  /**
   * The versions an issue's fix versions can be: its project's unreleased
   * versions in Jira's order, from Jira when reachable, else as last looked
   * up, then those its project's stored issues have (`unreleased` false:
   * not known to be).
   */
  'issues.versionChoices': command({
    host: 'main',
    title: 'Fix version choices',
    input: z.object({ key }),
    output: typed<{
      versions: { id: string; name: string; unreleased: boolean }[];
    }>(),
  }),
  /** Opens the fix versions menu of an issue (a checklist). */
  'issues.changeFixVersions': command({
    host: 'window',
    title: 'Change fix version…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change fix version of {key}…',
      keywords: 'release version',
    },
    input: selectionField,
  }),
  /** Opens the people picker for an issue's reporter. */
  'issues.changeReporter': command({
    host: 'window',
    title: 'Change reporter…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change reporter of {key}…',
      keywords: 'person creator',
    },
    input: selectionField,
  }),
  /** Opens an issue's story points menu (the usual sizes, or one typed). */
  'issues.changePoints': command({
    host: 'window',
    title: 'Change points…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change story points of {key}…',
      keywords: 'estimate size story points',
    },
    input: selectionField,
  }),
  /** Opens an issue's labels menu (its labels to take off, one typed to add). */
  'issues.changeLabels': command({
    keys: 'L',
    host: 'window',
    title: 'Change labels…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change labels of {key}…',
      keywords: 'tag label',
    },
    input: selectionField,
  }),
  /**
   * Opens an issue's due date menu (near days, or one typed); with `day`,
   * sets it to that day (null: none) without asking (a calendar's drop).
   */
  'issues.changeDueDate': command({
    host: 'window',
    title: 'Change due date…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change due date of {key}…',
      keywords: 'deadline target day',
    },
    input: selectionField.extend({ day }),
  }),
  /**
   * The issue's due date a day earlier or later (an issue calendar's ⌥←
   * ⌥→), an undo step; back with the new day. Refused without a due date.
   */
  'issues.dueDateEarlier': command({
    // Only while the Calendar layout is offered.
    keys: CALENDAR_LAYOUT_SHOWN ? 'Alt+ArrowLeft' : undefined,
    host: 'main',
    title: 'Due a day earlier',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          appliesTo: 'issue',
          single: true,
          title: 'Move due date of {key} a day earlier',
          keywords: 'deadline calendar back',
        }
      : undefined,
    input: z.object({ key }),
    output: typed<string>(),
  }),
  'issues.dueDateLater': command({
    // Only while the Calendar layout is offered.
    keys: CALENDAR_LAYOUT_SHOWN ? 'Alt+ArrowRight' : undefined,
    host: 'main',
    title: 'Due a day later',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          appliesTo: 'issue',
          single: true,
          title: 'Move due date of {key} a day later',
          keywords: 'deadline calendar postpone',
        }
      : undefined,
    input: z.object({ key }),
    output: typed<string>(),
  }),
  /**
   * Opens an issue's start date menu, where the site has the field; with
   * `day`, sets it to that day (null: none) without asking (a calendar's drop).
   */
  'issues.changeStartDate': command({
    host: 'window',
    title: 'Change start date…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change start date of {key}…',
      keywords: 'begin day',
    },
    input: selectionField.extend({ day }),
  }),
  /**
   * Opens the menu of an issue's fields its labels leave out (reporter,
   * type, sprint, fix versions, points, labels, dates), each with its value.
   */
  'issues.showFields': command({
    host: 'window',
    title: 'More fields…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show all fields of {key}…',
      keywords: 'details reporter type sprint version points labels due start',
    },
    input: z.object({ key }),
  }),
  /**
   * Opens the New issue form; `projectKey` and `epicKey` preset it, `type`
   * its type (`epic`: the project's epic type, New epic).
   */
  'issues.create': command({
    // ⌘N: the page's New (an issue, a rule on Rules, a skill on Skills, a
    // conversation on the Assistant page).
    keys: 'Mod+N',
    host: 'window',
    title: 'New issue…',
    palette: { section: 'app', keywords: 'create add ticket task story bug' },
    input: z
      .object({
        projectKey: z.string().optional(),
        epicKey: z.string().optional(),
        // Any other the form read as no type: so it still does.
        type: z.literal('epic').optional().catch(undefined),
      })
      .optional(),
  }),
  /** Puts the cursor in the issue's title, where the issue is shown. */
  'issues.rename': command({
    host: 'window',
    title: 'Rename…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Rename {key}…',
      keywords: 'title summary',
    },
    input: z.object({ key }),
  }),
  /** Opens the issue's description for editing, where the issue is shown. */
  'issues.editDescription': command({
    host: 'window',
    title: 'Edit description',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Edit description of {key}',
    },
    input: z.object({ key }),
  }),
  /** Opens one of the issue's rich-text fields for editing in place, where the issue is shown. */
  'issues.editField': command({
    host: 'window',
    title: 'Edit field',
    input: z.object({ key, field: richFieldId }),
  }),
  /** The site's priorities, as a menu; the pick goes to Jira. */
  'issues.changePriority': command({
    keys: 'P',
    host: 'window',
    title: 'Change priority…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change priority of {key}…',
    },
    input: selectionField,
  }),
  /** The project's known epics (and No epic), as a menu; the pick goes to Jira. */
  'issues.changeEpic': command({
    keys: 'Alt+E',
    host: 'window',
    title: 'Change epic…',
    palette: {
      appliesTo: 'issue',
      many: true,
      title: 'Change epic of {key}…',
      keywords: 'parent move',
    },
    input: selectionField,
  }),
  /**
   * Links an issue to another: a menu of relations (Blocked by, Blocks,
   * Relates to…), each opening the issues to pick; the link goes to Jira.
   */
  'issues.addRelation': command({
    // Link the issue shown to another, from anywhere.
    keys: 'Mod+L',
    host: 'window',
    title: 'Link to issue…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Link {key} to an issue…',
      keywords: 'relates blocks related dependency duplicate',
    },
    input: z.object({ key }),
  }),
  /** The issues to pick one this issue is blocked by (a Blocks link). */
  'issues.addBlocker': command({
    keys: 'Alt+B',
    host: 'window',
    title: 'Blocked by…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Mark {key} as blocked by…',
      keywords: 'blocker blocks dependency depends link',
    },
    input: z.object({ key }),
  }),
  /**
   * Attaches files to an issue, picked from disk (drafts' wait for Publish).
   * Without a key: the issue the window shows.
   */
  'issues.attachFile': command({
    keys: 'Mod+Shift+U',
    host: 'window',
    title: 'Attach file…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Attach a file to {key}…',
      keywords: 'upload attachment image screenshot document',
    },
    input: z.object({ key }).optional(),
  }),
  /** Removes a file from an issue, in Jira too; undoable while Jira has it. */
  'issues.deleteAttachment': command({
    host: 'main',
    title: 'Remove file',
    input: z.object({ key, id: z.string() }),
    output: typed<BatchOutcome>(),
  }),
  /** Removes an issue link (`id` as Related lists it), in Jira too; undoable. */
  'issues.removeRelation': command({
    host: 'main',
    title: 'Remove link',
    input: z.object({ key, otherKey: key, id: z.string() }),
    output: typed<BatchOutcome>(),
  }),
  // Backlinks (docs/plans/notion-obsidian.md § 1): an issue whose text
  // names `key` and has no link to it (its rail's Connections).
  /**
   * Links `otherKey`, an issue that mentions `key`, to it: `type` and the
   * side `key` is on as `issueRelationAdd` takes them, else Relates to
   * (`defaultMentionLink`). Through the outbox; undoable from a window.
   */
  'issues.linkMention': command({
    host: 'main',
    title: 'Link mentioning issue',
    input: z.object({
      key,
      otherKey: key,
      type: z.string().optional(),
      // Anything but `inward` `issueRelationAdd` read as outward: so it still does.
      side: oneOf(LINK_SIDES).optional().catch('outward'),
    }),
    output: typed<BatchOutcome>(),
  }),
  /** The issues that mention `key` with no link to it, as a menu: a pick links it (Relates to). */
  'issues.linkMentions': command({
    host: 'window',
    title: 'Link an issue that mentions it…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Link an issue that mentions {key}…',
      keywords: 'backlinks mentioned unlinked mentions relates',
    },
    input: z.object({ key }),
  }),
  /** Starts adding a web link to the issue, where it's shown (its page's Links). */
  'issues.addWebLink': command({
    host: 'window',
    title: 'Add web link…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add web link to {key}…',
    },
    input: z.object({ key }),
  }),
  /** Removes a web link added here (`id`), in Jira too; undoable from a window. */
  'issues.removeWebLink': command({
    host: 'main',
    title: 'Remove web link',
    input: z.object({ key, id: z.string() }),
    output: typed<BatchOutcome>(),
  }),
  'issues.assignToMe': command({
    // Picking work up (a project's Unclaimed): the row, or the selection.
    keys: 'I',
    host: 'main',
    title: 'Assign to me',
    palette: { appliesTo: 'issue', title: 'Assign {key} to me' },
    input: z.object({ key }),
    output: typed<BatchOutcome>(),
  }),
  'issues.unassign': command({
    host: 'main',
    title: 'Unassign',
    palette: { appliesTo: 'issue', title: 'Unassign {key}' },
    input: z.object({ key }),
    output: typed<BatchOutcome>(),
  }),
  /**
   * A draft goes to Jira as a new issue, with its fields (`issueDraftPublish`),
   * and waits for Jira's answer: what it came to (its key in Jira, its `NEW-`
   * key while it waits, or Jira's reason, still a draft).
   */
  'issues.publishDraft': command({
    host: 'main',
    title: 'Publish issue draft',
    input: z.object({ key }),
    output: typed<DraftPublishOutcome>(),
  }),
  /** Publishes a draft and opens what it came to (the window's). */
  'issues.publishDraftAndOpen': command({
    host: 'window',
    title: 'Publish issue draft',
    palette: {
      appliesTo: 'issue',
      keywords: 'draft send create jira submit',
    },
    input: z.object({ key }),
  }),
  /** Drops a draft and everything under it; undoable (`issueDraftDiscard`). */
  'issues.discardDraft': command({
    host: 'main',
    title: 'Discard issue draft',
    palette: { appliesTo: 'issue', keywords: 'draft delete remove' },
    input: z.object({ key }),
    output: typed<BatchOutcome>(),
  }),
  /**
   * Publishes several drafts at once (a selection's menu): each waits for
   * Jira as one does, and comes back with its own outcome.
   */
  'issues.publishDrafts': command({
    host: 'main',
    title: 'Publish issue drafts',
    input: z.object({ keys }),
    output: typed<DraftPublishOutcome[]>(),
  }),
  /** Drops several drafts, as one undo step. Keys that aren't drafts are left. */
  'issues.discardDrafts': command({
    host: 'main',
    title: 'Discard issue drafts',
    input: z.object({ keys }),
  }),
  /**
   * Changes the same field of several issues at once (a selection's menu,
   * ⌘K, MCP): each issue's own write, all of them one undo step. Comes back
   * once Jira answers or they're on their way, with the issues refused (by
   * the app or by Jira) and why.
   */
  'issues.assignMany': command({
    host: 'main',
    title: 'Assign issues',
    input: z.object({
      keys,
      accountId: z.string().nullable(),
      person: z
        .object({ name: z.string(), avatarUrl: z.string().optional() })
        .optional(),
    }),
    output: typed<BatchOutcome>(),
  }),
  /** A field set to one value on every issue (priority, epic, sprint, …). */
  'issues.setFieldMany': command({
    host: 'main',
    title: 'Change issues’ field',
    input: z.intersection(
      z.object({ keys }),
      checkedBy(isFieldEdit, 'a field the app edits, or a rich-text one'),
    ),
    output: typed<BatchOutcome>(),
  }),
  /**
   * Labels or fix versions added to and taken off every issue, the others
   * each has kept. Fix versions by name: each issue takes its own project's.
   */
  'issues.editListMany': command({
    host: 'main',
    title: 'Edit issues’ labels or fix versions',
    input: z.object({
      keys,
      field: z.enum(['labels', 'fixVersions']),
      add: z.array(z.string()).optional(),
      remove: z.array(z.string()).optional(),
    }),
    output: typed<BatchOutcome>(),
  }),
  /**
   * Moves several issues to a status, each by its own workflow
   * (`planBatchMove`): the moves that need nothing more are made, one undo
   * step; one no move takes there walks its route (docs/plans/playbooks.md
   * › Status routes), queued as one change; those whose screen wants more
   * come back in `asks`, unmade.
   */
  'issues.moveMany': command({
    host: 'main',
    title: 'Move issues',
    input: z.object({
      keys,
      to: z.object({ id: z.string().optional(), name: z.string() }),
    }),
    output: typed<BatchMoveOutcome>(),
  }),
};
