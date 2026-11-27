// Change sets (docs/plans/change-sets.md): typed proposed operations, each
// with the span of source text that justifies it. Nothing writes until the
// user reviews and applies them. Shared by main (storage, checking,
// applying), MCP, the Assistant and the review sheet.

/** What one operation does. */
export type ChangeOpKind =
  | 'createIssue'
  | 'comment'
  | 'setField'
  | 'link'
  | 'addDecision'
  | 'attachCapture';

export const CHANGE_OP_KINDS: readonly ChangeOpKind[] = [
  'createIssue',
  'comment',
  'setField',
  'link',
  'addDecision',
  'attachCapture',
];

/**
 * The fields a change set may set: the issue's own fields the app edits,
 * and its status (a move by name).
 */
export type ChangeField =
  | 'status'
  | 'fixVersions'
  | 'duedate'
  | 'startDate'
  | 'labels'
  | 'priority'
  | 'points'
  | 'epic'
  | 'summary';

export const CHANGE_FIELDS: readonly ChangeField[] = [
  'status',
  'fixVersions',
  'duedate',
  'startDate',
  'labels',
  'priority',
  'points',
  'epic',
  'summary',
];

/** A field's value as proposed: words, a list, a number; null clears it. */
export type ChangeValue = string | string[] | number | null;

/** What justifies an operation: a quote of the source text. */
export interface Evidence {
  /** The words quoted, as the proposer gave them. */
  quote: string;
  /** Where the quote is in the source text; absent when it isn't there. */
  start?: number;
  end?: number;
}

interface OpBase {
  /** Unique in its set: `op-1`, `op-2`… */
  id: string;
  evidence?: Evidence;
  /** Why, in a sentence (the proposer's). */
  why?: string;
}

export type ChangeOp = OpBase &
  (
    | {
        kind: 'createIssue';
        /** The project's key: a draft (`D-…`) is made there. */
        projectKey: string;
        /** The issue type's name: Task, Bug, Story… */
        type: string;
        summary: string;
        /** Markdown. */
        description?: string;
        epicKey?: string;
        /** A stored issue that looks like the same thing (set by `markDuplicates`). */
        duplicateOf?: { key: string; summary: string };
      }
    | { kind: 'comment'; issueKey: string; /** Markdown. */ body: string }
    | {
        kind: 'setField';
        issueKey: string;
        field: ChangeField;
        value: ChangeValue;
      }
    | {
        kind: 'link';
        issueKey: string;
        otherKey: string;
        /** The link type's name, read from `issueKey`'s side: Blocks, Relates… */
        type: string;
      }
    | {
        /**
         * A decision kept in an epic's decision record, in Relay only
         * (docs/plans/decision-record.md).
         */
        kind: 'addDecision';
        /** The issue it was decided on: its source, and where its epic comes from. */
        issueKey?: string;
        /** The epic it's recorded on: `issueKey`'s epic (or itself), filled when proposed. */
        epicKey?: string;
        /** The comment it was decided in, when the proposer knows it. */
        commentId?: string;
        /** What was decided, in a sentence. */
        text: string;
      }
    | {
        /**
         * A capture's files (a screenshot, a recording's HAR and console, a
         * video) attached to the issue, from Relay's captures folder.
         */
        kind: 'attachCapture';
        issueKey: string;
        captureId: string;
        /** What it shows, for the review: "Video of the failing checkout". */
        label?: string;
      }
  );

export type ChangeOpOf<K extends ChangeOpKind> = Extract<ChangeOp, { kind: K }>;

/** An operation the checker turned down, and why in a sentence. */
export interface RejectedOp {
  /** The operation as it came (normalized when it could be). */
  op: unknown;
  reason: string;
}

/** Who proposed a change set. */
export interface ChangeSetSource {
  /** `mcp`: an MCP client; `skill`: a skill run; `assistant`: a chat. */
  kind: 'mcp' | 'skill' | 'assistant';
  /** Shown in its review: "Claude Code", "Extract tickets". */
  label: string;
  /** The issue it was run on, when it was. */
  issueKey?: string;
  skillId?: string;
  conversationId?: string;
}

export type ChangeSetStatus = 'pending' | 'applied' | 'dismissed';

/** How an apply went, per operation. */
export interface ChangeSetOutcome {
  /** Ops written (or on their way to Jira through the outbox). */
  applied: string[];
  /** Ops that changed nothing (the issue already had it). */
  unchanged: string[];
  /** Ops the app couldn't make, with why. */
  refused: { opId: string; error: string }[];
  /** Drafts made, by op: `{ "op-1": "D-4" }`. */
  created: Record<string, string>;
}

export interface ChangeSet {
  id: string;
  source: ChangeSetSource;
  /** The text the ops were drawn from; their evidence points into it. */
  sourceText?: string;
  ops: ChangeOp[];
  /** What the checker turned down when it was proposed, shown greyed. */
  rejected: RejectedOp[];
  status: ChangeSetStatus;
  createdAt: number;
  decidedAt: number | null;
  outcome?: ChangeSetOutcome;
}

/** What proposing returns: the set's id (none when nothing survived) and what was turned down. */
export interface ProposeResult {
  id: string | null;
  count: number;
  /** The operations kept, as stored (their ids are what `changes.apply` takes). */
  ops: ChangeOp[];
  rejected: RejectedOp[];
}

export const newChangeSetId = () => `changes-${crypto.randomUUID()}`;
