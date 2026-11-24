// MCP approval requests (docs/mcp-server.md › Modes and approval). A write tool
// in the approval set doesn't run: it stores the call it resolved to, and the
// request waits in Relay's review (query `mcpRequests`: the review dialog and
// the title bar's `N to review`, never Inbox). Approve runs that call as the
// user's action (undoable when the underlying mutation is); Deny discards it.
// The same `performMcpCall` runs a tool's write directly when approval is off,
// so both paths share one implementation.

import type { CommandBus } from '../core/commands';
import { MCP_REQUEST_TTL, type PendingMcpRequest } from '../../shared/mcp';
import type { Rule } from '../../shared/rules/model';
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
import type { Queries } from './queries';
import type { UndoPlan } from './undo';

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

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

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

export type McpMutations = {
  mcpRequestApprove: MutationImpl<MutationParams<'mcpRequestApprove'>>;
  mcpRequestDeny: MutationImpl<MutationParams<'mcpRequestDeny'>>;
};

export function createMcpMutations(
  deps: McpCallDeps & {
    requests: McpRequestRepository;
    now?: () => number;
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
      } catch (error) {
        requests.decide(id, 'approved', now(), { error: messageOf(error) });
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
      (error: unknown) => landed(id, { error: messageOf(error) }),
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

/**
 * The existing rules an import or save would replace, by name (built-ins
 * flagged), read from the stored call's rules.
 */
function replacing(
  request: StoredMcpRequest,
  rules: Rule[],
): { replaces?: string[] } {
  const { call } = request;
  if (!('mutation' in call) || call.mutation !== 'rulesImport') return {};
  const incoming = (call.params as { rules?: { id?: unknown }[] }).rules ?? [];
  const ids = new Set(incoming.map((rule) => rule.id));
  const replaces = rules
    .filter((rule) => ids.has(rule.id))
    .map((rule) => (rule.builtIn ? `${rule.name} (built-in)` : rule.name));
  return replaces.length ? { replaces } : {};
}

/**
 * The requests waiting for review, oldest first: query `mcpRequests`, read
 * with the change sets by the review dialog and the title bar's `N to
 * review`. Never Inbox, which holds Jira issues.
 */
export function createMcpRequestQueries({
  requests,
  rules,
}: {
  requests: Pick<McpRequestRepository, 'pending'>;
  rules: () => Rule[];
}): Pick<Queries, 'mcpRequests'> {
  return {
    mcpRequests: () => {
      const all = rules();
      const data: PendingMcpRequest[] = requests.pending().map((request) => ({
        id: request.id,
        clientLabel: request.clientLabel,
        tool: request.tool,
        summary: request.summary,
        createdAt: request.createdAt,
        args: request.args,
        ...replacing(request, all),
      }));
      return { data, syncedAt: null };
    },
  };
}
