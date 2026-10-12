// What every tool module shares: the deps, the tool builder (zod-checked
// arguments, errors as sentences), reads that refresh their topic like
// `data:read`, and writes that go through approval when it's on.

import { randomUUID } from 'node:crypto';
import { z, type ZodRawShape } from 'zod';
import type { Mutations } from '../../data/mutations';
import { runQuery, type Queries } from '../../data/queries';
import { performMcpCall } from '../../data/mcp-mutations';
import type { McpRequestRepository, McpWriteCall } from '../../db/mcp-requests';
import type { CommandBus } from '../../core/commands';
import type { StoreHub } from '../../core/stores';
import type { SyncEngine } from '../../sync/engine';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../../shared/data/queries';
import { topics } from '../../../shared/data/topics';
import type { Rule } from '../../../shared/rules/model';
import type { McpCaller, McpToolDef, McpToolResult } from '../types';

export interface McpToolDeps {
  /** The query registry's implementations (run with `runQuery`). */
  queries: Queries;
  /** The composed mutations (run with `runMutation`, never recorded). */
  mutations: Mutations;
  /** Main-host commands (`issues.jqlSearch`, `rules.run`, ...). */
  commands: Pick<CommandBus, 'run'>;
  /** `app.preferences` (mode, ask before write). */
  stores: Pick<StoreHub, 'get'>;
  /** Refreshes read topics, reports sync status, announces changes. */
  sync: Pick<SyncEngine, 'read' | 'refresh' | 'status' | 'changed'>;
  /** MCP approval requests. */
  requests: McpRequestRepository;
  /**
   * Whether Jira is reachable (`net.isOnline()` in main). Default: no topic
   * is in the `offline` sync state.
   */
  online?: () => boolean;
  now?: () => number;
  newId?: () => string;
}

export const ok = (data: unknown): McpToolResult => ({ ok: true, data });
export const fail = (error: string): McpToolResult => ({ ok: false, error });

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A tool whose `run` gets checked, typed arguments; anything thrown becomes an error sentence. */
export function tool<S extends ZodRawShape>(def: {
  name: string;
  description: string;
  mode: 'read' | 'write';
  input: S;
  run(
    args: z.infer<z.ZodObject<S>>,
    caller: McpCaller,
  ): Promise<McpToolResult> | McpToolResult;
}): McpToolDef {
  const schema = z.object(def.input);
  return {
    name: def.name,
    description: def.description,
    mode: def.mode,
    input: def.input,
    async run(args, caller) {
      const parsed = schema.safeParse(args ?? {});
      if (!parsed.success) {
        const problems = parsed.error.issues
          .map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`)
          .join('; ');
        return fail(`The arguments don't fit ${def.name}: ${problems}.`);
      }
      try {
        return await def.run(parsed.data, caller);
      } catch (error) {
        return fail(messageOf(error));
      }
    },
  };
}

/** Reads from SQLite now; a stale topic refreshes in the background, like `data:read`. */
export function read<Q extends QueryName>(
  deps: McpToolDeps,
  query: Q,
  params: QueryParams<Q>,
): { data: QueryResult<Q>; syncedAt: number | null } {
  void deps.sync.read(QUERY_TOPICS[query](params)).catch(() => undefined);
  return runQuery(deps.queries, query, params);
}

/** Every rule, in list order. */
export const allRules = (deps: McpToolDeps): Rule[] =>
  runQuery(deps.queries, 'rules', {}).data.rules.map((entry) => entry.rule);

/** `rule “Blocked”` for one, `3 rules` for several. */
export function rulesPhrase(rules: Rule[], ids: string[]) {
  if (ids.length !== 1) return `${ids.length} rules`;
  const rule = rules.find((r) => r.id === ids[0]);
  return rule ? `rule “${rule.name}”` : '1 rule';
}

/** Throws a sentence naming ids that aren't rules. */
export function requireRules(rules: Rule[], ids: string[]) {
  const unknown = ids.filter((id) => !rules.some((r) => r.id === id));
  if (unknown.length) {
    throw new Error(
      `No rule with id ${unknown.join(', ')}. Use rules_list to see the rules and their ids.`,
    );
  }
}

/** Whether writes are allowed at all (read-write mode). */
export function requireWriteMode(deps: McpToolDeps) {
  if (deps.stores.get('app.preferences').mcpMode !== 'read-write') {
    throw new Error(
      'The JiraAssistant MCP server is read-only. The user can allow writes in Settings › MCP & integrations (Read & write).',
    );
  }
}

/**
 * A write in the approval set: with "Ask before write tools" on, it is stored
 * as a request (an "Asks first" item in Needs me) and the tool returns at
 * once; otherwise it runs now. Either way, the same call.
 */
export async function writeOrAsk(
  deps: McpToolDeps,
  caller: McpCaller,
  input: { tool: string; args: unknown; call: McpWriteCall; summary: string },
): Promise<McpToolResult> {
  requireWriteMode(deps);
  if (!deps.stores.get('app.preferences').mcpAskBeforeWrite) {
    return ok(await performMcpCall(callDeps(deps), input.call, input.summary));
  }
  const request = deps.requests.create({
    id: (deps.newId ?? randomUUID)(),
    clientId: caller.client.id,
    clientLabel: caller.client.label,
    tool: input.tool,
    args: input.args,
    call: input.call,
    summary: input.summary,
    at: (deps.now ?? Date.now)(),
  });
  deps.sync.changed([topics.inbox()]);
  return ok({
    status: 'pending',
    requestId: request.id,
    message: `Nothing changed yet: ${input.summary} waits for the user's approval in Needs me. Check it with get_request { "id": "${request.id}" }; it expires after 24 hours if nobody decides.`,
  });
}

/** A write that runs directly (triage). */
export function runNow(deps: McpToolDeps, call: McpWriteCall, summary: string) {
  requireWriteMode(deps);
  return performMcpCall(callDeps(deps), call, summary);
}

const callDeps = (deps: McpToolDeps) => ({
  mutations: () => deps.mutations,
  commands: deps.commands,
  changed: (changed: Parameters<McpToolDeps['sync']['changed']>[0]) =>
    deps.sync.changed(changed),
});
