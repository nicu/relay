// What waits for review (docs/plans/change-sets.md): change sets proposed by
// the Assistant, a skill or an MCP client, and MCP clients' writes asking for
// approval, decided in one dialog (the title bar's `N to review`; never
// Inbox). A change set's ops are taken as given and normalised by the
// handler (`normalizeOps`), so the door lets through whatever that reads.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, oneOf, query, typed } from '../../operations';
import { topics, type Topic } from '../../data/topics';
import type {
  ChangeSet,
  ChangeSetOutcome,
  ChangeSetSource,
  ProposeResult,
} from '../../change-sets/model';
import type { ChangeSetCall } from '../../data/mutations';
import type { PendingMcpRequest } from '../../mcp';

const SOURCE_KINDS: Record<ChangeSetSource['kind'], true> = {
  mcp: true,
  skill: true,
  assistant: true,
};

/** Who proposed a change set (`ChangeSetSource`). */
const source = z.object({
  /** `mcp`: an MCP client; `skill`: a skill run; `assistant`: a chat. */
  kind: oneOf(SOURCE_KINDS),
  /** Shown in its review: "Claude Code", "Extract tickets". */
  label: z.string(),
  /** The issue it was run on, when it was. */
  issueKey: z.string().optional(),
  skillId: z.string().optional(),
  conversationId: z.string().optional(),
});

export const REVIEW_COMMANDS = {
  // Change sets (docs/plans/change-sets.md): proposed, reviewed, applied.
  /**
   * Proposes operations for review: normalized, checked against what the
   * source may touch (`scope`: `source`, the issue it ran on and those its
   * text names; `known`, any stored issue), kept as a change set waiting
   * for review (its dialog, the title bar's `N to review`; never Inbox).
   * Writes nothing else. Returns its id (none when no
   * operation survived) and what was turned down, with why.
   */
  'changes.propose': command({
    host: 'main',
    title: 'Propose changes',
    input: z.object({
      source,
      // Read by the handler (`normalizeOps`), which turns down what isn't one.
      ops: z.unknown(),
      sourceText: z.string().optional(),
      // Anything but `known` is `source`, as before.
      scope: z.enum(['source', 'known']).optional().catch(undefined),
    }),
    output: typed<ProposeResult>(),
  }),
  /**
   * Applies a change set's operations (`opIds`, default all), each edited
   * as `edits` says (by op id: the text the review shows), each as the
   * user's own write (outbox, drafts): from a window, one undo step that
   * also puts the set back waiting, its review open again. Returns how
   * each went.
   */
  'changes.apply': command({
    host: 'main',
    title: 'Apply changes',
    input: z.object({
      id: z.string(),
      opIds: z.array(z.string()).optional(),
      edits: z.record(z.string(), z.string()).optional(),
    }),
    output: typed<ChangeSetOutcome>(),
  }),
  /** Dismisses a change set: nothing of it is written (undoable from a window). */
  'changes.dismiss': command({
    host: 'main',
    title: 'Dismiss changes',
    input: z.object({ id: z.string() }),
  }),
  /**
   * Opens the review dialog on what waits for review: a change set, an
   * MCP client's or plugin's write asking for approval, or a rule's Jira
   * action that asks first, by `id` (it closes once decided), else on the
   * oldest of all, stepping to the next after each decision. Deciding is
   * `changes.apply` / `changes.dismiss` for a set, `mcpRequestApprove` /
   * `mcpRequestDeny` for a request, `rules.approveAsk` / `rules.dismissAsk`
   * for a rule's.
   */
  'changes.review': command({
    // Proposed changes waiting for review (the title bar's `N to review`).
    keys: 'Mod+Alt+A',
    host: 'window',
    title: 'Review proposed changes',
    palette: {
      section: 'app',
      keywords:
        'change set changes proposal apply dismiss to review mcp request approve deny approval',
    },
    input: z.object({ id: z.string().optional() }).optional(),
  }),
};

export const REVIEW_MUTATIONS = {
  // And the stored call's own topics, which main reads from the request
  // (data/mcp-mutations.ts, `MutationImpl.topics`).
  /** Runs an MCP client's waiting write as the user's action. */
  mcpRequestApprove: mutation({
    access: windowOnly('jira', 'review'),
    input: z.object({ id: z.string() }),
    touches: [topics.requests()],
  }),
  /** Discards an MCP client's waiting write. */
  mcpRequestDeny: mutation({
    access: windowOnly('local', 'review'),
    input: z.object({ id: z.string() }),
    touches: [topics.requests()],
  }),
  /**
   * Dismisses a change set waiting for review: nothing of it is written.
   * Local only, undoable (docs/plans/change-sets.md).
   */
  changeSetDismiss: mutation({
    access: windowOnly('local', 'review'),
    input: z.object({ id: z.string() }),
    touches: [topics.changes()],
  }),
};

/**
 * Applies a change set: each of `calls` (an operation resolved to a
 * write, `changes.apply` does it) as its own mutation, the set marked
 * applied with how each went. Recorded, one undo step that also puts the
 * set back waiting for review; drafts it made are discarded by the undo.
 *
 * It touches what each call's own mutation touches, which only the write
 * registry knows (`mutationTopics`): the registry makes it with that, as
 * this file can't load the registry.
 */
export const changeSetApplyMutation = (
  callTopics: (call: ChangeSetCall) => Topic[],
) =>
  mutation({
    access: windowOnly('jira', 'review'),
    input: z.object({
      id: z.string(),
      // Each made by `changes.apply`, its mutation run by name with its own
      // params, one that throws refused, as before.
      calls: z.array(typed<ChangeSetCall>()),
      /** Operations already refused while resolving, with why. */
      refused: z.array(z.object({ opId: z.string(), error: z.string() })),
    }),
    touches: ({ calls }) => [topics.changes(), ...calls.flatMap(callTopics)],
  });

export const REVIEW_QUERIES = {
  /**
   * Change sets waiting for review, oldest first (docs/plans/change-sets.md):
   * the review dialog's and the title bar's `N to review`.
   */
  changeSets: query({
    worker: true,
    access: 'review',
    input: z.object({}),
    output: typed<ChangeSet[]>(),
    reads: ['change_sets'],
    topic: () => topics.changes(),
  }),
  /**
   * MCP clients' writes waiting for approval, oldest first
   * (docs/mcp-server.md › Modes and approval): reviewed with the change sets,
   * in the same dialog and the title bar's `N to review`; never Inbox.
   */
  mcpRequests: query({
    worker: true,
    access: 'review',
    input: z.object({}),
    output: typed<PendingMcpRequest[]>(),
    reads: ['mcp_requests', 'rules'],
    topic: () => topics.requests(),
  }),
};
