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
import {
  recipeReadsCode,
  stepLimit,
  withoutCode,
} from '../../shared/assistant-turns';
import type {
  ContextPart,
  Conversation,
  ConversationMessage,
} from '../../shared/conversations';
import { isDraftIssueKey } from '../../shared/new-issue';
import type { DraftTarget, Recipe } from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import { issueTypeKind } from '../../shared/workflow';
import type { Queries } from '../data/queries';
import type { ConversationsRepository } from '../db/conversations';
import type { McpToolDef, McpToolset } from '../mcp/types';
import { projectOf, scopeProject } from './chat-project';
import { gatherIssueContext, gatherRuleContext } from './context';
import {
  dataTools,
  draftHomeText,
  draftTools,
  toolSpec,
  withDraftHome,
  type DraftHome,
} from './data-tools';
import {
  fieldRequest,
  generalInstructions,
  issueInstructions,
  recipeRequest,
} from './prompts';
import type { ModelEndpoint, StartTurn } from './protocol';
import { repoCandidates, type RepoIssue } from './repo-candidates';
import { turnHistory } from './turn-history';
import type { TurnStore } from './turn-store';

/** The queries a turn reads, from the app's or any stand-in. */
export type TurnQueries = Pick<
  Queries,
  'recipes' | 'issueDetails' | 'issueRichFields' | 'rules' | 'ruleRuns'
>;

/** A queued turn: the request it answers, and how. */
export interface Job {
  turnId: string;
  conversationId: string;
  /** The user message it answers. */
  requestId: string;
  recipe: Recipe | null;
  /**
   * Without a recipe, where the answer goes as a draft (✦ Generate for a
   * field no recipe writes); none: a plain answer.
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

/** Every user-facing failure keeps its words; anything else is generic. */
export function failure(error: unknown) {
  if (error instanceof TurnError) {
    return { error: error.message, reason: error.reason };
  }
  console.error(error);
  return { error: "The Assistant couldn't start." };
}

export const findRecipe = (
  queries: Pick<Queries, 'recipes'>,
  id: string | undefined,
) =>
  id
    ? (queries.recipes({}).data.find((recipe) => recipe.id === id) ?? null)
    : null;

/** The endpoint settings point at, or what to fix first. */
export function modelEndpoint(
  settings: AssistantSettings,
  apiKeyOf: (provider: AssistantProvider) => string | undefined,
): ModelEndpoint {
  if (!assistantSetUp(settings)) {
    throw new TurnError('Choose a model in Settings › Model.', 'no-model');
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

/** The chips, narrowed to what the recipe reads (the epic is a chip only). */
const turnParts = (conversation: Conversation, recipe: Recipe | null) =>
  recipe
    ? conversation.context.filter(
        (part) =>
          part === 'epic' || (recipe.reads as ContextPart[]).includes(part),
      )
    : conversation.context;

/** What differs between an issue's chat and a general one. */
interface TurnSubject {
  instructions: (withCode: boolean) => string;
  tools: McpToolDef[];
  read: TurnReads;
  repoIssue: RepoIssue | null;
}

export function createTurnPreparer(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  mcpTools: McpToolset;
  /** Rules, with or without code. */
  ruleTools: McpToolDef[];
  turns: TurnStore;
  prefs: () => Preferences;
  apiKey: (provider: AssistantProvider) => string | undefined;
}) {
  const { repo, queries } = deps;

  const allowedTools = () => dataTools(deps.mcpTools.tools(), deps.prefs());

  const issueSubject = (key: string, parts: ContextPart[]): TurnSubject => {
    const details = queries.issueDetails({ key }).data;
    if (!details)
      throw new TurnError(`${key} isn't in Relay yet. Open it first.`);
    const issue = gatherIssueContext(queries, key, parts);
    // Drafts made here go with this issue: its project and epic (an
    // epic's chat: the epic itself).
    const home: DraftHome = {
      project: details.issue.projectKey,
      epic:
        issueTypeKind(details.issue.type) === 'epic'
          ? key
          : details.issue.epic?.key,
    };
    const reads = parts.filter(
      (part): part is NonNullable<DraftBasis['reads']>[number] =>
        part !== 'code',
    );
    return {
      instructions: (withCode) =>
        `${issueInstructions(issue, key, withCode)}\n\n${draftHomeText(home)}`,
      // Issue drafts: made from any issue's chat, a draft's own filled.
      tools: withDraftHome(draftTools(allowedTools()), home),
      read: {
        ...(issue?.comments.length ? { comments: issue.comments.length } : {}),
        ...(reads.length ? { reads } : {}),
      },
      repoIssue: { key, projectKey: details.issue.projectKey },
    };
  };

  const generalSubject = (conversation: Conversation): TurnSubject => {
    // A general chat about an epic makes its drafts in it.
    const scope = conversation.scope;
    const home: DraftHome | null =
      scope?.kind === 'epic'
        ? { project: projectOf(queries, scope.key), epic: scope.key }
        : null;
    // A rule chat: the rule and its runs, read as the turn starts.
    const rule =
      scope?.kind === 'rule' ? gatherRuleContext(queries, scope.id) : undefined;
    return {
      instructions: (withCode) =>
        `${generalInstructions(
          conversation.scope,
          withCode,
          deps.prefs().assistantAccess === 'read-write',
          rule,
        )}\n\n${draftHomeText(home)}`,
      tools: withDraftHome(allowedTools(), home),
      read: {},
      repoIssue: null,
    };
  };

  /**
   * A plain question in any chat, and a recipe that reads code in an
   * issue's chat or a general one about issues or an epic, reads the
   * linked repositories (preference `useCode`; any general chat with its
   * Code), unless a repository question was answered without code. Which
   * ones: the chat's pick, else the only one, else those whose code names
   * the issue, else it asks (the worker's `resolveRepos`).
   */
  const turnCode = (
    conversation: Conversation,
    recipe: Recipe | null,
    parts: ContextPart[],
    repoIssue: RepoIssue | null,
    origin: TurnOrigin,
  ): StartTurn['code'] => {
    const prefs = deps.prefs();
    const key = conversation.issueKey ?? null;
    const linked = new Set(prefs.repositories.map((r) => r.id));
    // Picked repositories no longer linked: Auto again.
    const choice: RepoChoice =
      Array.isArray(conversation.repos) &&
      conversation.repos.length > 0 &&
      !conversation.repos.some((id) => linked.has(id))
        ? 'auto'
        : conversation.repos;
    const project =
      repoIssue?.projectKey ?? scopeProject(queries, conversation);
    const aboutIssues =
      !!repoIssue ||
      conversation.scope?.kind === 'issues' ||
      conversation.scope?.kind === 'epic';
    // A draft has no code yet: nothing names its key.
    const wantsCode =
      (!(key && isDraftIssueKey(key)) &&
        prefs.useCode &&
        (!recipe || (aboutIssues && recipeReadsCode(recipe)))) ||
      (!repoIssue && parts.includes('code'));
    if (!wantsCode || withoutCode(choice)) return null;
    if (prefs.repositories.length > 0) {
      return repoCandidates(
        prefs.repositories,
        choice,
        prefs.projectRepos[project],
      );
    }
    if (recipe && recipeReadsCode(recipe)) {
      // The user is asked; a rule's turn can't be, so it fails.
      if (origin.kind === 'app') throw new RepoMissing(project);
      throw new TurnError(
        'No repository is linked. Add one in Settings › Repositories.',
        'no-repo',
      );
    }
    return null;
  };

  /** The request message as the model reads it: a recipe's prompt, or the words. */
  const requestText = (
    message: ConversationMessage,
    issueKey: string | null,
  ) => {
    const recipe = findRecipe(queries, message.recipeId);
    return recipe ? recipeRequest(recipe, issueKey) : message.text;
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
    const endpoint = modelEndpoint(deps.prefs().assistant, deps.apiKey);
    const { recipe } = job;
    const parts = turnParts(conversation, recipe);
    const key = conversation.issueKey ?? null;
    const request = repo.message(job.requestId);
    if (!request) throw new TurnError('The question was deleted.');

    const subject = key
      ? issueSubject(key, parts)
      : generalSubject(conversation);
    const { repoIssue } = subject;
    const tools = [...subject.tools, ...deps.ruleTools];
    const code = turnCode(conversation, recipe, parts, repoIssue, origin);

    const message: StartTurn = {
      type: 'turn',
      endpoint,
      // Code tools only with repositories to read.
      instructions: subject.instructions(code !== null),
      history: turnHistory(
        repo.messages(job.conversationId),
        job,
        queued,
        (m) => requestText(m, key),
      ),
      request:
        !recipe && job.target
          ? fieldRequest(request.text, job.target, key)
          : requestText(request, key),
      issueKey: key,
      code,
      // Only the user can be asked, and only about an issue's code: a
      // general chat (My work, an epic) reads every linked repository.
      askWhenUnsure: origin.kind === 'app' && code !== null && key !== null,
      // A plain question asks only once the model says it needs code.
      askOnlyIfNeeded: !recipe,
      // A recipe that reads code never runs on a guess: no change found,
      // the user is asked (`notFound`) or a rule's turn fails.
      requireChange:
        !!repoIssue && !!recipe && recipeReadsCode(recipe) && !!code,
      dataTools: tools.map(toolSpec),
      maxSteps: stepLimit(!!recipe, code !== null),
    };
    return { message, tools, read: subject.read };
  };
}
