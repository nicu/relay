// MCP approval requests (docs/mcp-server.md › Modes and approval). A write tool
// in the approval set doesn't run: it stores the call it resolved to, and the
// request waits in Relay's review (query `mcpRequests`: the review dialog and
// the sidebar's `N to review`, never Inbox). Approve runs that call as the
// user's action (undoable when the underlying mutation is); Deny discards it.
// The same `performMcpCall` runs a tool's write directly when approval is off,
// so both paths share one implementation.

import { randomUUID } from 'node:crypto';
import type { CommandBus } from '../core/commands';
import { MCP_REQUEST_TTL } from '../../shared/mcp';
import { paramsOfCommand } from '../../shared/commands';
import {
  mutationTopics,
  paramsOfMutation,
  type MutationParams,
} from '../../shared/data/mutations';
import { topics, type Topic } from '../../shared/data/topics';
import type {
  McpRequestRepository,
  McpWriteCall,
  StoredMcpRequest,
} from '../db/mcp-requests';
import { runMutation, type MutationImpl, type Mutations } from './mutations';
import type { UndoPlan } from './undo';
import { errorMessage } from '../../shared/errors';

export interface McpCallDeps {
  /** The composed mutations (late-bound: they include these). */
  mutations: () => Mutations;
  commands: Pick<CommandBus, 'run'>;
  /** Announces committed changes (sync.changed). */
  changed: (topics: Topic[]) => void;
}

/** What a done write reports to the client. */
export interface McpWriteDone {
  status: 'done';
  message: string;
  /** A command's own result (rules.run's result). */
  result?: unknown;
}

/**
 * Runs a stored call now, outside the undo stack (MCP writes are never
 * recorded), and announces what it touched.
 */
export async function performMcpCall(
  deps: McpCallDeps,
  call: McpWriteCall,
  summary: string,
): Promise<McpWriteDone> {
  if ('mutation' in call) {
    const params = paramsOfMutation(call.mutation, call.params);
    const touched = mutationTopics(call.mutation, params);
    runMutation(deps.mutations(), call.mutation, params, touched);
    deps.changed(touched);
    return { status: 'done', message: `Done: ${summary}.` };
  }
  const result = await deps.commands.run(
    call.command,
    paramsOfCommand(call.command, call.params),
    null,
  );
  return { status: 'done', message: `Done: ${summary}.`, result };
}

/** Who is asking, as the review names them. */
export interface ReviewAsker {
  /** An MCP client's id, `assistant`, or `plugin:<id>`. */
  id: string;
  label: string;
}

/**
 * Stores a write that waits for the user's OK in Relay's review (the
 * sidebar's `N to review`, never Inbox) and announces it; the same request
 * whoever asked (an MCP client, the Assistant, a plugin). Approving it runs
 * the call as `performMcpCall` would have.
 */
export function askInReview(
  deps: {
    requests: Pick<McpRequestRepository, 'create'>;
    changed: (topics: Topic[]) => void;
    now?: () => number;
    newId?: () => string;
  },
  input: {
    asker: ReviewAsker;
    tool: string;
    args: unknown;
    call: McpWriteCall;
    summary: string;
  },
): StoredMcpRequest {
  const request = deps.requests.create({
    id: (deps.newId ?? randomUUID)(),
    clientId: input.asker.id,
    clientLabel: input.asker.label,
    tool: input.tool,
    args: input.args,
    call: input.call,
    summary: input.summary,
    at: (deps.now ?? Date.now)(),
  });
  deps.changed([topics.requests()]);
  return request;
}

export type McpMutations = {
  mcpRequestApprove: MutationImpl<MutationParams<'mcpRequestApprove'>>;
  mcpRequestDeny: MutationImpl<MutationParams<'mcpRequestDeny'>>;
};

export function createMcpMutations(
  deps: McpCallDeps & {
    requests: McpRequestRepository;
    now?: () => number;
    /** A request approved and done: what it made is its caller's (`RunMade.approved`). */
    onApproved?: (id: string) => void;
  },
): McpMutations {
  const now = deps.now ?? Date.now;
  const { requests } = deps;

  /** The request if it still waits; otherwise a sentence the UI can show. */
  const waiting = (id: string): StoredMcpRequest => {
    const request = requests.get(id);
    if (!request) throw new Error('This request no longer exists.');
    if (request.status === 'expired') throw new Error('This request expired.');
    if (request.status !== 'pending') {
      throw new Error(`This request was already ${request.status}.`);
    }
    return request;
  };

  /**
   * What approving touches: the review, and what the stored write does (a
   * command's call announces its own as it runs).
   */
  const approvedTopics = (id: string): Topic[] => {
    const call = requests.get(id)?.call;
    return [
      topics.requests(),
      ...(call && 'mutation' in call
        ? mutationTopics(
            call.mutation,
            paramsOfMutation(call.mutation, call.params),
          )
        : []),
    ];
  };

  /** A command's outcome landed: the review shows it. */
  const landed = (
    id: string,
    outcome: { result?: unknown; error?: string },
  ) => {
    requests.setOutcome(id, outcome);
    deps.changed([topics.requests()]);
  };

  /** Not recorded: approve with no undo (or nothing to undo). */
  const approve = (id: string) => {
    const request = waiting(id);
    const { call } = request;
    if ('mutation' in call) {
      try {
        const impl = deps.mutations()[call.mutation] as MutationImpl<unknown>;
        impl.run(call.params);
        requests.decide(id, 'approved', now(), {
          result: { status: 'done', message: `Done: ${request.summary}.` },
        });
        deps.onApproved?.(id);
      } catch (error) {
        requests.decide(id, 'approved', now(), { error: errorMessage(error) });
      }
      return;
    }
    // Commands are async: decided now, the outcome lands when it finishes.
    requests.decide(id, 'approved', now());
    const params = paramsOfCommand(call.command, call.params);
    deps.commands.run(call.command, params, null).then(
      (result) =>
        landed(id, {
          result: {
            status: 'done',
            message: `Done: ${request.summary}.`,
            result,
          },
        }),
      (error: unknown) => landed(id, { error: errorMessage(error) }),
    );
  };

  /** Recorded: the stored write's own plan, wrapped to decide the request too. */
  const approvePlan = (id: string): UndoPlan | null => {
    const request = waiting(id);
    if (!('mutation' in request.call)) return null;
    const { mutation, params } = request.call;
    const impl = deps.mutations()[mutation] as MutationImpl<unknown>;
    const inner = impl.undoable?.(params);
    if (!inner) return null;
    // A redo past the TTL changes nothing: the request has expired by then.
    let live = true;
    return {
      label: request.summary,
      done: inner.done,
      capture: () => {
        const before = requests.get(id);
        live =
          before?.status === 'pending' &&
          now() - before.createdAt < MCP_REQUEST_TTL;
        if (!live) return () => undefined;
        const revert = inner.capture();
        return () => {
          revert();
          // The request waits again, back in the review with the undo.
          if (before) requests.restore(before);
        };
      },
      apply: () => {
        if (!live) return;
        inner.apply();
        requests.decide(id, 'approved', now(), {
          result: { status: 'done', message: `Done: ${request.summary}.` },
        });
        deps.onApproved?.(id);
      },
      // Waiting again: its review opens on it, as a change set's does.
      afterUndo: { id: 'changes.review', params: { id } },
      release: () => inner.release?.(),
    };
  };

  return {
    mcpRequestApprove: {
      run: ({ id }) => approve(id),
      undoable: ({ id }) => approvePlan(id),
      topics: ({ id }) => approvedTopics(id),
    },
    mcpRequestDeny: {
      run: ({ id }) => {
        waiting(id);
        requests.decide(id, 'denied', now());
      },
    },
  };
}
