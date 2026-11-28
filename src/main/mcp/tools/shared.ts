// What every tool module shares: the deps, the tool builder (zod-checked
// arguments, errors as sentences), reads that refresh their topic like
// `data:read`, and writes that go through approval when it's on.

import { z, type ZodRawShape } from 'zod';
import type { Mutations } from '../../data/mutations';
import { runQuery, type Queries, type QueryAnswer } from '../../data/queries';
import { askInReview, performMcpCall } from '../../data/mcp-mutations';
import type { McpRequestRepository, McpWriteCall } from '../../db/mcp-requests';
import type { CommandBus } from '../../core/commands';
import type { StoreHub } from '../../core/stores';
import type { SyncEngine } from '../../sync/engine';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
} from '../../../shared/data/queries';
import type { Rule } from '../../../shared/rules/model';
import { allows, type Effect } from '../../../shared/access';
import { callEffect, isJiraMutation } from '../../../shared/reach';
import type {
  McpCaller,
  McpToolCall,
  McpToolDef,
  McpToolResult,
} from '../types';
import { shouldAsk, type RunMade } from '../../../shared/asking';
import { errorMessage } from '../../../shared/errors';
import type { ErrorRecorder } from '../../errors/log';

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
  sync: Pick<
    SyncEngine,
    'read' | 'refresh' | 'refreshAll' | 'status' | 'changed'
  > &
    Partial<Pick<SyncEngine, 'pausedUntil'>>;
  /** MCP approval requests. */
  requests: McpRequestRepository;
  /**
   * Whether Jira is reachable (`net.isOnline()` in main). Default: no topic
   * is in the `offline` sync state.
   */
  online?: () => boolean;
  now?: () => number;
  newId?: () => string;
  /**
   * Where a call that fails is recorded, once, for MCP clients and the
   * Assistant alike (by `caller.local`).
   */
  errors?: Pick<ErrorRecorder, 'record'>;
  /** What each caller made itself (`shouldAsk`'s `ownedByRun`). */
  made?: RunMade;
}

export const ok = (data: unknown): McpToolResult => ({ ok: true, data });
export const fail = (error: string): McpToolResult => ({ ok: false, error });

/**
 * Parameters' old names, read as their new one when a tool takes the new
 * one and not the old (docs/mcp-server.md › Tool names): `key` is an issue
 * everywhere, `keys` several.
 */
const PARAM_ALIASES: Readonly<Record<string, string>> = {
  issueKey: 'key',
  epicKey: 'key',
  issueKeys: 'keys',
};

/** Arguments with old parameter names moved to the new ones. */
export function renamedArgs(
  args: unknown,
  shape: ZodRawShape,
  aliases: Readonly<Record<string, string>> = {},
): unknown {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return args;
  const out: Record<string, unknown> = { ...args };
  for (const [old, now] of Object.entries({ ...PARAM_ALIASES, ...aliases })) {
    if (old in shape || !(now in shape) || !(old in out)) continue;
    if (out[now] === undefined) out[now] = out[old];
    delete out[old];
  }
  return out;
}

/**
 * Why arguments don't fit a tool, as one sentence: the same for an MCP
 * client and the Assistant, since only `tool()` checks them.
 */
export const argumentsProblem = (name: string, error: z.ZodError) =>
  `The arguments don't fit ${name}: ${error.issues
    .map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`)
    .join('; ')}.`;

/** Effects from the weakest to the strongest. */
const EFFECT_ORDER: readonly Effect[] = [
  'read',
  'draft',
  'local',
  'setup',
  'jira',
  'browser',
  'external',
];

/** The strongest of several effects (none: a read). */
const strongest = (effects: readonly Effect[]): Effect =>
  effects.reduce<Effect>(
    (top, one) =>
      EFFECT_ORDER.indexOf(one) > EFFECT_ORDER.indexOf(top) ? one : top,
    'read',
  );

/**
 * What each built tool calls, by its name (`tool({ calls })`), for
 * `writeOrAsk`'s check: a tool's name is the same wherever it is built.
 */
const CALLS_OF = new Map<string, readonly McpToolCall[]>();

/**
 * A tool whose `run` gets checked, typed arguments; anything thrown becomes
 * an error sentence. Its effect (docs/mcp-server.md › Tools) is its own
 * `effect`, else the strongest of what it `calls`; one with neither can't
 * be built. A caller whose level doesn't allow it, or a tool switched off,
 * refuses before it runs, even if a client calls it unlisted. Arguments are
 * checked here only, once, for every caller.
 */
export function tool<S extends ZodRawShape>(def: {
  name: string;
  description: string;
  /** False: switched off in Settings; the sentence says how to turn it on. */
  available?: { now: () => boolean; off: string };
  input: S;
  /** Its own old parameter names, old → new, beside `PARAM_ALIASES`. */
  aliases?: Record<string, string>;
  /**
   * What it runs that has an effect (a mutation, a main command): its
   * effect is derived from these, the strongest, so it can't say less than
   * it does; `writeOrAsk` refuses a write its tool doesn't name here.
   */
  calls?: readonly McpToolCall[];
  /**
   * Its effect when it calls nothing with one (it reads, or acts on the
   * browser or a plugin through its own checks), or does less than what it
   * calls (a new draft issue stays in Relay): this wins over `calls`'.
   */
  effect?: Effect;
  /** Why the Assistant doesn't get it, though its level would allow it. */
  assistantLeftOut?: McpToolDef['assistantLeftOut'];
  /** It also needs "Allow Jira searches" (`allowJiraSearch`). */
  jiraSearch?: true;
  /** Its own toolset, when it's in none of the app's (a plugin's command). */
  toolset?: McpToolDef['toolset'];
  run(
    args: z.infer<z.ZodObject<S>>,
    caller: McpCaller,
  ): Promise<McpToolResult> | McpToolResult;
}): McpToolDef {
  const schema = z.object(def.input);
  const calls = def.calls ?? [];
  const mode =
    def.effect ?? (calls.length ? strongest(calls.map(callEffect)) : null);
  if (!mode)
    throw new Error(
      `No access decided for the MCP tool ${def.name}: it names neither its calls nor its effect.`,
    );
  CALLS_OF.set(def.name, calls);
  return {
    name: def.name,
    description: def.description,
    mode,
    available: def.available?.now,
    input: def.input,
    ...(calls.length ? { calls } : {}),
    ...(def.assistantLeftOut ? { assistantLeftOut: def.assistantLeftOut } : {}),
    ...(def.jiraSearch ? { jiraSearch: true as const } : {}),
    ...(def.toolset ? { toolset: def.toolset } : {}),
    async run(args, caller) {
      if (!allows(caller.level, mode)) return fail(READ_ONLY);
      if (def.available && !def.available.now()) return fail(def.available.off);
      const parsed = schema.safeParse(
        renamedArgs(args ?? {}, def.input, def.aliases),
      );
      if (!parsed.success)
        return fail(argumentsProblem(def.name, parsed.error));
      try {
        return await def.run(parsed.data, caller);
      } catch (error) {
        return fail(errorMessage(error));
      }
    },
  };
}

/** Reads from SQLite now; a stale topic refreshes in the background, like `data:read`. */
export function read<Q extends QueryName>(
  deps: McpToolDeps,
  query: Q,
  params: QueryParams<Q>,
): QueryAnswer<Q> {
  void deps.sync.read(QUERY_TOPICS[query](params)).catch(() => undefined);
  return runQuery(deps.queries, query, params);
}

/** The object an operation takes, its optional wrapper (`{ … } | undefined`) aside. */
type InputShape<D> = D extends { input: z.ZodOptional<infer O> | (infer O) }
  ? O extends z.ZodObject<infer S>
    ? S
    : never
  : never;

/**
 * For each field a tool passes on: a description for the model (the
 * operation's own schema, described), or a narrower schema (`url()`, `min(1)`,
 * required where the operation's is optional) whose values the operation's
 * field still takes.
 */
type FieldsFor<S extends ZodRawShape> = {
  [K in keyof S]?: string | z.ZodType<z.input<S[K]>>;
};

type PickedFields<S extends ZodRawShape, F> = {
  [K in keyof F & keyof S]: F[K] extends string ? S[K] : F[K];
};

/**
 * A tool's input made of the operation it runs (`src/shared/features/`):
 * the fields it passes on are the operation's, each described for the model
 * or narrowed, never restated (docs/plans/foundations.md › Phase 2).
 */
export function fieldsOf<
  D extends { input: z.ZodType },
  F extends FieldsFor<InputShape<D>>,
>(definition: D, fields: F): PickedFields<InputShape<D>, F> {
  const input =
    definition.input instanceof z.ZodOptional
      ? definition.input.unwrap()
      : definition.input;
  if (!(input instanceof z.ZodObject))
    throw new Error('fieldsOf: the operation takes no object.');
  const shape = input.shape as ZodRawShape;
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      const own = shape[name] as z.ZodType | undefined;
      if (!own) throw new Error(`fieldsOf: the operation has no ${name}.`);
      return [name, typeof field === 'string' ? own.describe(field) : field];
    }),
  ) as PickedFields<InputShape<D>, F>;
}

export const issueKey = z.string().min(1).describe('Issue key, e.g. ONE-12.');

/** Several issues' keys. */
export const issueKeys = z
  .array(z.string().min(1))
  .min(1)
  .describe('Issue keys, e.g. ["ONE-12", "ONE-14"].');

/** An ISO 8601 date-time, read with `dateTime`. */
export const isoDateTime = z
  .string()
  .min(1)
  .describe('An ISO 8601 date-time, e.g. 2026-10-12T09:00:00+02:00.');

/** Why a tool can't work on an issue the app hasn't stored. */
export const notStored = (key: string) =>
  `${key} isn't stored locally. Find it with search_issues, or, when Jira searches are allowed, fetch it with search_jira (\`key = ${key}\`), then try again.`;

/** An ISO 8601 date-time as epoch ms; throws a sentence otherwise. */
export function dateTime(text: string) {
  const at = Date.parse(text);
  if (Number.isNaN(at)) {
    throw new Error(
      `“${text}” isn't a date-time; use ISO 8601, e.g. 2026-10-12T09:00:00+02:00.`,
    );
  }
  return at;
}

/** Whether a stored call changes Jira (its mutation's effect, `MUTATION_ACCESS`). */
export const isJiraWrite = (call: McpWriteCall) =>
  'mutation' in call && isJiraMutation(call.mutation);

/** What a done Jira write adds to its result. */
export const JIRA_SYNC =
  "Changed in the app now; it syncs to Jira in the background, and waits there while Jira can't be reached. get_issue shows it with `pending` until Jira has it, or a `syncError` if Jira refused it.";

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
      `No rule with id ${unknown.join(', ')}. Use list_rules to see the rules and their ids.`,
    );
  }
}

const READ_ONLY =
  'This caller may only read in Relay. The user can allow changes in Settings › Access: this client (or the Assistant) set to Read & write.';

/** Whether this caller may change things (Read & write in Settings › Access). */
export function requireWriteMode(_deps: McpToolDeps, caller: McpCaller) {
  if (caller.level !== 'read-write') throw new Error(READ_ONLY);
}

/**
 * A change that may wait for the user: with "Ask before changes" on and
 * `shouldAsk` saying so (by its effect, its number of targets, and whether
 * it only touches what this caller made that Jira hasn't got), it is stored
 * as a request waiting in Relay's review (the sidebar's `N to review`, with
 * the change sets; never Inbox) and the tool returns at once; otherwise it
 * runs now. Either way, the same call.
 *
 * A `browser` call asks once per site: on a site the user let AI assistants
 * act on (`browserSites`) it runs now; on another, the review asks to let
 * them act on that site (`browser.allowSite`, which then runs the call).
 */
export async function writeOrAsk(
  deps: McpToolDeps,
  caller: McpCaller,
  input: {
    tool: string;
    args: unknown;
    call: McpWriteCall;
    summary: string;
    /** How many things it touches at once (bulk triage asks above a few). */
    targets?: number;
    /** It only touches what this caller made and Jira hasn't got yet. */
    ownedByRun?: boolean;
    /**
     * What it does, for a tool that says so itself rather than by its
     * `calls` (a plugin's command, by its manifest's `effect`).
     */
    effect?: Effect;
    /** The site a `browser` call acts on (`siteOf` its page), when known. */
    site?: string | null;
  },
): Promise<McpToolResult> {
  requireWriteMode(deps, caller);
  // Asking follows the change: what this call does, which its tool names.
  const called =
    'mutation' in input.call ? input.call.mutation : input.call.command;
  if (!input.effect && !CALLS_OF.get(input.tool)?.includes(called))
    throw new Error(`${input.tool} doesn’t name ${called} in its calls.`);
  const effect = input.effect ?? callEffect(called);
  const preferences = deps.stores.get('app.preferences');
  const site = effect === 'browser' ? input.site : null;
  const allowedSite = !!site && preferences.browserSites.includes(site);
  const askFirst =
    !allowedSite &&
    shouldAsk(
      { effect, targets: input.targets, ownedByRun: input.ownedByRun },
      preferences.askBeforeChanges,
    );
  if (!askFirst) {
    return ok(await performMcpCall(callDeps(deps), input.call, input.summary));
  }
  const asked =
    site && 'command' in input.call
      ? {
          call: {
            command: 'browser.allowSite' as const,
            params: { host: site, then: input.call },
          },
          summary: `Let ${caller.client.label} act on ${site}: ${input.summary}`,
        }
      : { call: input.call, summary: input.summary };
  const request = askInReview(
    {
      requests: deps.requests,
      changed: (changed) => deps.sync.changed(changed),
      now: deps.now,
      newId: deps.newId,
    },
    {
      asker: { id: caller.client.id, label: caller.client.label },
      tool: input.tool,
      args: input.args,
      call: asked.call,
      summary: asked.summary,
    },
  );
  const once = site
    ? ` Once the user lets you act on ${site}, your next steps there run without asking.`
    : '';
  return ok({
    status: 'pending',
    requestId: request.id,
    message: `Nothing changed yet: ${asked.summary} waits for the user's approval in Relay's review ("N to review" at the foot of its sidebar).${once} Check it with get_request { "id": "${request.id}" }; it expires after 24 hours if nobody decides.`,
  });
}

/**
 * A change that stays in Relay (a draft, a timer, a draft issue's edit):
 * runs at once, never asking; the tool's own effect already decided who
 * may call it.
 */
export function runLocal(
  deps: McpToolDeps,
  call: McpWriteCall,
  summary: string,
) {
  return performMcpCall(callDeps(deps), call, summary);
}

/** A write that runs directly (triage). */
export function runNow(
  deps: McpToolDeps,
  caller: McpCaller,
  call: McpWriteCall,
  summary: string,
) {
  requireWriteMode(deps, caller);
  return performMcpCall(callDeps(deps), call, summary);
}

const callDeps = (deps: McpToolDeps) => ({
  mutations: () => deps.mutations,
  commands: deps.commands,
  changed: (changed: Parameters<McpToolDeps['sync']['changed']>[0]) =>
    deps.sync.changed(changed),
});

/** A result without empty fields or highlight offsets: shorter for a model. */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === 'highlight' || field === null || field === undefined) continue;
    if (Array.isArray(field) && field.length === 0) continue;
    out[key] = compact(field);
  }
  return out;
}

/** The run a caller's changes belong to: an MCP client's, the Assistant's. */
export const runOf = (caller: McpCaller) => caller.client.id;

/** Whether this caller made `thing` (`comment:<id>`) and Jira hasn't got it yet. */
export const madeByRun = (
  deps: McpToolDeps,
  caller: McpCaller,
  thing: string,
  pending: boolean | undefined,
) => !!pending && !!deps.made?.has(runOf(caller), thing);

/** Remembers that this caller made `thing`, for its own later changes. */
export const rememberMade = (
  deps: McpToolDeps,
  caller: McpCaller,
  thing: string | undefined,
) => {
  if (thing) deps.made?.add(runOf(caller), thing);
};
