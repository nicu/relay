// What a turn sends the worker: the model, the instructions, the history,
// the tools and the code to read; or why the turn can't start.

import {
  assistantSetUp,
  endpointUrl,
  fixedEndpoint,
  providerBaseUrl,
  type AssistantProvider,
  type AssistantSettings,
  type AssistantTurn,
  type DraftBasis,
  type RepoChoice,
  type TurnOrigin,
} from '../../shared/assistant';
import { isoDate } from '../../shared/calendar';
import {
  builtinModel,
  builtinPrefetch,
  builtinTurnTools,
} from '../../shared/builtin-models';
import {
  skillReadsCode,
  stepLimit,
  withoutCode,
} from '../../shared/assistant-turns';
import type {
  ContextPart,
  Conversation,
  ConversationMessage,
} from '../../shared/conversations';
import { isDraftIssueKey } from '../../shared/new-issue';
import {
  startingToolsets,
  toolsetOf,
  toolsetsWith,
  TOOLSETS,
  type Toolset,
} from '../../shared/toolsets';
import type { DraftTarget, Skill } from '../../shared/skills';
import type { Preferences } from '../../shared/settings';
import { issueTypeKind } from '../../shared/workflow';
import type { Queries } from '../data/queries';
import type { ConversationsRepository } from '../db/conversations';
import type { McpToolDef, McpToolset } from '../mcp/types';
import { CHANGE_SET_SCHEMA } from '../../shared/change-sets/skill';
import { changeSetTurnRequest, isChangeSetSkill } from './change-set-turns';
import { projectOf, scopeProject } from './chat-project';
import { gatherRuleContext, gatherTags } from './context';
import {
  dataTools,
  draftHomeText,
  toolSpec,
  withDraftHome,
  type DraftHome,
} from './data-tools';
import {
  builtinInstructions,
  builtinRequest,
  chatInstructions,
  fieldRequest,
  skillRequest,
  type OfferedTools,
} from './prompts';
import type { ModelEndpoint, StartTurn } from './protocol';
import { repoCandidates } from './repo-candidates';
import { turnHistory } from './turn-history';
import type { TurnStore } from './turn-store';

/** The queries a turn reads, from the app's or any stand-in. */
export type TurnQueries = Pick<
  Queries,
  | 'skills'
  | 'issueDetails'
  | 'issueRichFields'
  | 'rules'
  | 'ruleRuns'
  // A change-set skill's issues (change-set-turns.ts).
  | 'issueFields'
  | 'searchIssues'
>;

/** A queued turn: the request it answers, and how. */
export interface Job {
  turnId: string;
  conversationId: string;
  /** The user message it answers. */
  requestId: string;
  skill: Skill | null;
  /**
   * The issue it is for (the chat's target when queued): the skill's, the
   * draft's and the code search's. None: a plain question about several
   * tags (or none), or a turn that must ask (`TargetMissing`).
   */
  issueKey?: string;
  /**
   * Without a skill, where the answer goes as a draft (✦ Generate for a
   * field no skill writes); none: a plain answer.
   */
  target?: DraftTarget;
  /** Answering an earlier request again: history stops before it. */
  regenerate: boolean;
}

/** What of Jira the turn was given, for the answer's basis. */
export type TurnReads = Pick<DraftBasis, 'comments' | 'reads'>;

export interface PreparedTurn {
  message: StartTurn;
  tools: McpToolDef[];
  /** How long the turn may run before it's stopped (`TURN_MS` if none). */
  limitMs?: number;
  read: TurnReads;
}

/** A turn that can't start, with why in words for the user (and what fixes it). */
export class TurnError extends Error {
  constructor(
    message: string,
    readonly reason?: AssistantTurn['reason'],
  ) {
    super(message);
  }
}

/** A turn that needs code and no repository is linked: ask for one. */
export class RepoMissing extends Error {
  constructor(readonly projectKey: string) {
    super('No repository is linked.');
  }
}

/**
 * A turn that needs one issue (an issue skill, a field's draft) in a chat
 * that tags several, or none: ask which.
 */
export class TargetMissing extends Error {
  constructor() {
    super('Which issue is this for?');
  }
}

/** Whether a turn needs one issue: an issue's skill, or a draft for a field. */
export const needsTarget = (job: Pick<Job, 'skill' | 'target'>) =>
  job.skill ? job.skill.scope === 'issue' : !!job.target;

/** Every user-facing failure keeps its words; anything else is generic. */
/**
 * The toolsets a turn starts with (`start`) and those it may load: each
 * with at least one tool the turn allows.
 */
export function turnToolsets(
  allowed: readonly string[],
  start: readonly string[],
  /** Every toolset: the app's and those the tools bring (a plugin's). */
  all: readonly Toolset[] = TOOLSETS,
): { loaded: Toolset[]; more: Toolset[] } {
  const has = (set: Toolset) =>
    [...set.tools, ...(set.assistantTools ?? [])].some((name) =>
      allowed.includes(name),
    );
  const sets = all.filter(has);
  return {
    loaded: sets.filter((set) => start.includes(set.id)),
    more: sets.filter((set) => !start.includes(set.id)),
  };
}

export function failure(error: unknown) {
  if (error instanceof TurnError) {
    return { error: error.message, reason: error.reason };
  }
  console.error(error);
  return { error: 'The Assistant couldn’t start.' };
}

export const findSkill = (
  queries: Pick<Queries, 'skills'>,
  id: string | undefined,
) =>
  id
    ? (queries.skills({}).data.find((skill) => skill.id === id) ?? null)
    : null;

/** The endpoint settings point at, or what to fix first. */
export function modelEndpoint(
  settings: AssistantSettings,
  apiKeyOf: (provider: AssistantProvider) => string | undefined,
  /** A Built-in model's checked file, once it's downloaded. */
  builtinFile: (id: string) => string | undefined = () => undefined,
): ModelEndpoint {
  if (!assistantSetUp(settings)) {
    throw new TurnError('Choose a model in Settings › Model.', 'no-model');
  }
  if (settings.provider === 'builtin') {
    const model = builtinModel(settings.model);
    if (!model)
      throw new TurnError('Choose a model in Settings › Model.', 'no-model');
    const file = builtinFile(model.id);
    if (!file)
      throw new TurnError(
        `Download ${model.label} in Settings › Model first.`,
        'no-model',
      );
    return {
      api: 'builtin',
      baseUrl: '',
      model: model.id,
      builtin: {
        file,
        label: model.label,
        contextSize: model.contextSize,
        tools: model.tools,
      },
    };
  }
  const apiKey = apiKeyOf(settings.provider);
  if (fixedEndpoint(settings.provider) && !apiKey) {
    throw new TurnError(
      `Add your ${settings.provider === 'anthropic' ? 'Claude' : 'OpenAI'} API key in Settings › Model.`,
      'no-model',
    );
  }
  const baseUrl = providerBaseUrl(settings).trim();
  const endpoint = endpointUrl(baseUrl, '', apiKey !== undefined);
  if ('error' in endpoint) throw new TurnError(endpoint.error);
  return {
    api: settings.provider === 'anthropic' ? 'anthropic' : 'openai-compatible',
    baseUrl,
    model: settings.model.trim(),
    apiKey,
  };
}

/** The chips, narrowed to what the skill reads (the epic is a chip only). */
const turnParts = (conversation: Conversation, skill: Skill | null) =>
  skill
    ? conversation.context.filter(
        (part) =>
          part === 'epic' || (skill.reads as ContextPart[]).includes(part),
      )
    : conversation.context;

/** How long a turn may run: 10 minutes; one acting on a browser page, 30. */
export const TURN_MS = 10 * 60_000;
export const BROWSER_TURN_MS = 30 * 60_000;

export function createTurnPreparer(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  mcpTools: McpToolset;
  /**
   * The Assistant's own rule tool (`propose_rule`), beside the MCP rule
   * tools its data tools take; offered unless the Assistant is off.
   */
  ruleTools: McpToolDef[];
  turns: TurnStore;
  prefs: () => Preferences;
  apiKey: (provider: AssistantProvider) => string | undefined;
  /** A Built-in model's checked file, once it's downloaded. */
  builtinFile?: (id: string) => string | undefined;
  /** Browser tabs on sites the extension is on for (store `browser.status`). */
  browserTabs?: () => number;
}) {
  const { repo, queries } = deps;

  /** The data tools Access allows, then the Assistant's own (not when off). */
  const allowedTools = () => {
    const prefs = deps.prefs();
    const data = dataTools(deps.mcpTools.tools(), prefs);
    if (prefs.assistantAccess === 'off') return data;
    const disabled = new Set(prefs.disabledTools);
    return [...data, ...deps.ruleTools.filter((t) => !disabled.has(t.name))];
  };

  /**
   * Where drafts made here go: the target's project and epic (an epic: the
   * epic itself); a project chat's project; else nowhere in particular.
   */
  const draftHome = (
    conversation: Conversation,
    key: string | null,
  ): DraftHome | null => {
    if (key) {
      const issue = queries.issueDetails({ key }).data?.issue;
      if (!issue) return { project: projectOf(queries, key) };
      return {
        project: issue.projectKey,
        epic: issueTypeKind(issue.type) === 'epic' ? key : issue.epic?.key,
      };
    }
    return conversation.scope?.kind === 'project'
      ? { project: conversation.scope.key }
      : null;
  };

  /**
   * A plain question in any chat, and a skill that reads code in an
   * issue's chat or a general one about issues or an epic, reads the
   * linked repositories (preference `useCode`; any general chat with its
   * Code), unless a repository question was answered without code. Which
   * ones: the chat's pick, else the only one, else those whose code names
   * the issue, else it asks (the worker's `resolveRepos`).
   */
  const turnCode = (
    conversation: Conversation,
    skill: Skill | null,
    parts: ContextPart[],
    key: string | null,
    origin: TurnOrigin,
  ): StartTurn['code'] => {
    const prefs = deps.prefs();
    const linked = new Set(prefs.repositories.map((r) => r.id));
    // Picked repositories no longer linked: Auto again.
    const choice: RepoChoice =
      Array.isArray(conversation.repos) &&
      conversation.repos.length > 0 &&
      !conversation.repos.some((id) => linked.has(id))
        ? 'auto'
        : conversation.repos;
    const project = key
      ? projectOf(queries, key)
      : scopeProject(queries, conversation);
    const aboutIssues = !!key || conversation.tags.length > 0;
    // A draft has no code yet: nothing names its key.
    const wantsCode =
      !(key && isDraftIssueKey(key)) &&
      ((prefs.useCode && (!skill || (aboutIssues && skillReadsCode(skill)))) ||
        (!key && parts.includes('code')));
    if (!wantsCode || withoutCode(choice)) return null;
    if (prefs.repositories.length > 0) {
      return repoCandidates(
        prefs.repositories,
        choice,
        prefs.projectRepos[project],
      );
    }
    // Only a skill that's about code (What's left in code?) can't go on
    // without it; any other reads it when there is some, and skips it here.
    if (skill?.needsCode) {
      // The user is asked; a rule's turn can't be, so it fails.
      if (origin.kind === 'app') throw new RepoMissing(project);
      throw new TurnError(
        'No repository is linked. Add one in Settings › Repositories.',
        'no-repo',
      );
    }
    return null;
  };

  /** The request message as the model reads it: a skill's prompt, or the words. */
  const requestText = (
    message: ConversationMessage,
    issueKey: string | null,
  ) => {
    const skill = findSkill(queries, message.skillId);
    if (skill && isChangeSetSkill(skill)) {
      return changeSetTurnRequest(queries, skill, issueKey, message.text);
    }
    return skill ? skillRequest(skill, issueKey) : message.text;
  };

  /**
   * Everything the worker needs, or why the turn can't start.
   * `queued`: the requests still waiting behind this turn.
   */
  return (
    job: Job,
    conversation: Conversation,
    queued: readonly string[],
  ): PreparedTurn => {
    const origin = deps.turns.get(job.turnId)?.origin ?? { kind: 'app' };
    const endpoint = modelEndpoint(
      deps.prefs().assistant,
      deps.apiKey,
      deps.builtinFile,
    );
    const { skill } = job;
    const parts = turnParts(conversation, skill);
    const key = job.issueKey ?? null;
    const request = repo.message(job.requestId);
    if (!request) throw new TurnError('The question was deleted.');
    if (!key && needsTarget(job)) {
      if (origin.kind === 'app') throw new TargetMissing();
      throw new TurnError(
        'Which issue is this for? Name one with # (#PAY-12) in the rule.',
      );
    }

    const tags = gatherTags(queries, conversation.tags, key, parts);
    // A rule chat: the rule and its runs, read as the turn starts.
    const scope = conversation.scope;
    const rule =
      scope?.kind === 'rule' ? gatherRuleContext(queries, scope.id) : undefined;
    const home = draftHome(conversation, key);
    const allTools = withDraftHome(allowedTools(), home);
    const code = turnCode(conversation, skill, parts, key, origin);
    const target = key
      ? tags.issues.find((issue) => issue.key === key)
      : undefined;
    const reads = parts.filter(
      (part): part is NonNullable<DraftBasis['reads']>[number] =>
        part !== 'code',
    );

    const asked =
      !skill && job.target
        ? fieldRequest(request.text, job.target, key)
        : requestText(request, key);
    // A Built-in model: a short prompt, the issues just before what is
    // asked, and what it needs read first (docs/plans/builtin-model.md).
    const builtin = endpoint.builtin && {
      ...endpoint.builtin,
      tools: builtinTurnTools(endpoint.builtin, { skill: !!skill }),
    };
    // A Built-in model reads and drafts; changing Jira stays with the
    // bigger models (docs/plans/builtin-model.md).
    const tools = builtin
      ? allTools.filter((tool) => tool.mode === 'read' || tool.mode === 'draft')
      : allTools;
    // The turn starts with the toolsets its subject needs; the agent
    // loads the rest by name (`load_toolset`). The prompt names only the
    // tools it starts with, and a Built-in model that can't call tools
    // gets none.
    const allowed = tools.map((tool) => tool.name);
    const sets = toolsetsWith(tools);
    // A skill may start with more (Reproduce: the browser's).
    const start = [
      ...new Set([
        ...startingToolsets({
          issues: tags.issues.length > 0 || key !== null,
          scope,
        }),
        ...(skill?.toolsets ?? []).filter((id) =>
          sets.some((set) => set.id === id),
        ),
      ]),
    ];
    const toolsets = turnToolsets(allowed, start, sets);
    const offered: OfferedTools = new Map(
      builtin && !builtin.tools
        ? []
        : tools
            .filter((tool) => {
              const set = toolsetOf(tool.name, sets);
              return !set || start.includes(set.id);
            })
            .map((tool) => [tool.name, tool.mode]),
    );
    const heldToolsets = offered.size > 0 ? toolsets : undefined;
    // A page is there to act on: a flow's room in steps and time.
    const browserTurn =
      offered.has('browser_tabs') && (deps.browserTabs?.() ?? 0) > 0;
    const message: StartTurn = {
      endpoint: builtin ? { ...endpoint, builtin } : endpoint,
      instructions: builtin
        ? builtinInstructions({
            scope,
            rule,
            tools: offered,
            withCode: builtin.tools && code !== null,
            toolsets: heldToolsets,
          })
        : // Code tools only with repositories to read.
          [
            chatInstructions({
              scope,
              tags,
              withCode: code !== null,
              tools: offered,
              rule,
              toolsets: heldToolsets,
            }),
            ...(offered.has('create_issue_draft') ? [draftHomeText(home)] : []),
          ].join('\n\n'),
      history: turnHistory(
        repo.messages(job.conversationId),
        job,
        queued,
        (m) => requestText(m, key),
      ),
      // The first few not held are read first (prefetch), not named.
      request: builtin
        ? builtinRequest(
            { ...tags, missing: tags.missing.slice(3) },
            asked,
            offered,
          )
        : asked,
      ...(builtin
        ? {
            prefetch: builtinPrefetch({
              missing: tags.missing,
              skill: skill ?? null,
              issue: !!key,
              today: isoDate(new Date()),
            }),
          }
        : {}),
      issueKey: key,
      code,
      // Only the user can be asked, and only about one issue's code: a chat
      // with no target (My work, several tags) reads every linked repository.
      askWhenUnsure: origin.kind === 'app' && code !== null && key !== null,
      // A plain question asks only once the model says it needs code.
      askOnlyIfNeeded: !skill,
      // A skill that reads code never runs on a guess: no change found,
      // the user is asked (`notFound`) or a rule's turn fails.
      // Only a skill about code stops when no change mentions the key; one
      // that just reads code answers from Jira instead.
      requireChange: !!key && !!skill?.needsCode && !!code,
      dataTools: tools.map(toolSpec),
      startToolsets: start,
      maxSteps: stepLimit(!!skill, code !== null, browserTurn),
      // A change set's answer is JSON in this form: the Built-in model's
      // grammar holds it to it.
      ...(isChangeSetSkill(skill) ? { outputSchema: CHANGE_SET_SCHEMA } : {}),
    };
    return {
      message,
      tools,
      // A browser flow may wait on the user (a payment): longer.
      limitMs: browserTurn ? BROWSER_TURN_MS : TURN_MS,
      read: target
        ? {
            ...(target.comments.length
              ? { comments: target.comments.length }
              : {}),
            ...(reads.length ? { reads } : {}),
          }
        : {},
    };
  };
}
