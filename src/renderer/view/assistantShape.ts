import type {
  AssistantTurn,
  DraftBasis,
  RepoChoice,
  RepoResolution,
  Repository,
} from '../../shared/assistant';
import type {
  ContextPart,
  ConversationMessage,
  ConversationScope,
  ConversationSummary,
  MessageDraft,
} from '../../shared/conversations';
import { formatAge, formatElapsed, plural } from '../../shared/format';
import type { Recipe, RecipeTarget } from '../../shared/recipes';
import { isIconName, type IconName } from '../primitives/Icon';

/** Steps a running answer lists: the newest few, the last one live. */
const STEPS_SHOWN = 4;
/** A row's last message, cut to one line's worth. */
const LAST_CHARS = 140;

/** What each context chip says. */
export const CONTEXT_LABELS: Record<ContextPart, string> = {
  issue: 'Issue',
  comments: 'Comments',
  fields: 'Fields',
  epic: 'Epic',
  code: 'Code',
};

/** A recipe's icon as drawn; an unknown name (an old file) is the sparkle. */
export function recipeIcon(icon: string | undefined): IconName {
  return icon && isIconName(icon) ? icon : 'sparkle';
}

/** What a general conversation is about, in a few words. */
export function scopeLabel(scope: ConversationScope | undefined): string {
  switch (scope?.kind) {
    case 'issues':
      return scope.keys.length === 1
        ? scope.keys[0]
        : plural(scope.keys.length, 'issue');
    case 'epic':
      return `Epic ${scope.key}`;
    case 'myWork':
      return 'My work';
    case 'sprint':
      return scope.name ? `Sprint ${scope.name}` : 'Current sprint';
    case 'jql':
      return `JQL: ${scope.jql}`;
    default:
      return 'General';
  }
}

/** The Repositories picker's button: Auto, one name, or how many. */
export function repoChoiceLabel(
  choice: RepoChoice,
  repositories: Repository[],
): string {
  if (choice === 'auto') return 'Auto';
  const names = choice
    .map((id) => repositories.find((repo) => repo.id === id)?.name)
    .filter((name): name is string => !!name);
  if (names.length === 0) return 'Auto';
  return names.length === 1
    ? names[0]
    : plural(names.length, 'repository', 'repositories');
}

/** The picker after ticking or unticking one repository; none ticked is Auto. */
export function toggleRepo(choice: RepoChoice, id: string): RepoChoice {
  const ids = choice === 'auto' ? [] : choice;
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  return next.length === 0 ? 'auto' : next;
}

/** The button that applies a draft: where it goes. */
export function applyLabel(target: RecipeTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Post as comment';
    case 'description':
      return 'Save as description';
    case 'field':
      return `Save to ${target.fieldName}`;
    default:
      return '';
  }
}

/** What became of an applied draft. */
function appliedLabel(target: RecipeTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Posted as a comment';
    case 'description':
      return 'Saved as the description';
    case 'field':
      return `Saved to ${target.fieldName}`;
    default:
      return '';
  }
}

const RESOLUTION_LABELS: Record<RepoResolution, string> = {
  picked: 'Picked',
  key: 'Code that names the issue',
  mapping: 'Component or label mapping',
  project: 'Every repository of the project',
  none: 'None',
};

export interface DraftBasisView {
  /** "6 files · storefront, backend" */
  summary: string;
  rows: { label: string; value: string; mono?: boolean }[];
  files: string[];
}

/** What an answer rests on, folded under it. */
export function basisView(basis: DraftBasis): DraftBasisView {
  const repos = basis.repos ?? [];
  const branches = repos
    .filter((repo) => repo.branch)
    .map((repo) => `${repo.name}: ${repo.branch}`);
  return {
    summary: [
      plural(basis.files.length, 'file'),
      repos.length > 0
        ? repos.map((repo) => repo.name).join(', ')
        : basis.branch,
    ]
      .filter(Boolean)
      .join(' · '),
    rows: [
      ...(repos.length > 0
        ? [
            {
              label: 'Repositories',
              value: repos.map((repo) => repo.name).join(', '),
            },
          ]
        : []),
      ...(basis.resolution
        ? [{ label: 'Chosen by', value: RESOLUTION_LABELS[basis.resolution] }]
        : []),
      ...(branches.length > 0
        ? [{ label: 'Branches', value: branches.join(', '), mono: true }]
        : basis.branch
          ? [{ label: 'Branch', value: basis.branch, mono: true }]
          : []),
      { label: 'Model', value: basis.model, mono: true },
      { label: 'Took', value: formatElapsed(basis.ms) },
    ],
    files: basis.files,
  };
}

export interface DraftView {
  state: MessageDraft['state'];
  /** The apply button ("Post as comment", "Save to Testing instructions"). */
  apply: string;
  /** Once applied or discarded: what became of it. */
  outcome?: string;
}

function draftView(draft: MessageDraft): DraftView {
  return {
    state: draft.state,
    apply: applyLabel(draft.target),
    outcome:
      draft.state === 'discarded'
        ? 'Discarded'
        : draft.state === 'draft'
          ? undefined
          : appliedLabel(draft.target),
  };
}

/** One row of a conversation, as `ConversationMessagePresenter` draws it. */
export type ConversationEntryView =
  | {
      kind: 'user';
      id: string;
      /** The recipe it ran ("Test instructions"), else the words asked. */
      recipe?: string;
      text: string;
      age: string;
    }
  | {
      kind: 'answer';
      id: string;
      recipe?: string;
      /** Markdown: the draft (as edited), else the answer. */
      text: string;
      age: string;
      basis?: DraftBasisView;
      /** Said with it: "No code mentions PAY-12 yet; …". */
      note?: string;
      draft?: DraftView;
      error?: string;
      /** The fix is in Settings › Model: a model, or a repository. */
      fix?: 'model' | 'repo';
    }
  | {
      kind: 'turn';
      id: string;
      state: 'queued' | 'running';
      recipe?: string;
      /** Earlier steps, oldest first; then the one it's on. */
      earlier: string[];
      current: string;
      elapsed: string;
    };

/** A conversation's messages as rows: tool messages left out, oldest first. */
export function conversationEntries(
  messages: ConversationMessage[],
  recipes: Recipe[] | undefined,
  now: number,
): ConversationEntryView[] {
  const recipeName = (id: string | undefined) =>
    id ? recipes?.find((recipe) => recipe.id === id)?.name : undefined;
  return messages.flatMap((message): ConversationEntryView[] => {
    const age = formatAge(message.createdAt, now);
    if (message.role === 'user') {
      return [
        {
          kind: 'user',
          id: message.id,
          recipe: recipeName(message.recipeId),
          text: message.text,
          age,
        },
      ];
    }
    if (message.role !== 'assistant') return [];
    return [
      {
        kind: 'answer',
        id: message.id,
        recipe: recipeName(message.recipeId),
        text: message.draft?.text ?? message.text,
        age,
        basis: message.basis && basisView(message.basis),
        note: message.basis?.note,
        draft: message.draft && draftView(message.draft),
        error: message.error,
        fix:
          message.reason === 'no-repo'
            ? 'repo'
            : message.reason === 'no-model'
              ? 'model'
              : undefined,
      },
    ];
  });
}

/** The turn in progress, as the conversation's last row. */
export function turnEntry(
  turn: AssistantTurn,
  now: number,
): ConversationEntryView {
  const steps = turn.steps.slice(-STEPS_SHOWN);
  const running = turn.state === 'running';
  return {
    kind: 'turn',
    id: `turn:${turn.id}`,
    state: running ? 'running' : 'queued',
    recipe: turn.recipeName,
    earlier: running ? steps.slice(0, -1) : [],
    current: running
      ? (steps.at(-1) ?? 'Starting…')
      : 'Waiting for the answer before it…',
    elapsed: formatElapsed(now - (turn.startedAt ?? turn.queuedAt)),
  };
}

export interface ConversationRowView {
  id: string;
  /** The issue it's about. */
  issueKey?: string;
  title: string;
  /** The last message, or the scope while there's none. */
  detail: string;
  /** Who said the last thing. */
  actor?: string;
  age: string;
  /** A draft waits for review. */
  waiting: boolean;
  /** Started by a rule or a schedule. */
  scheduled: boolean;
}

/** A conversation as the Assistant page lists it. */
export function conversationRow(
  summary: ConversationSummary,
  now: number,
): ConversationRowView {
  const { conversation, last } = summary;
  const text = last?.text.replace(/\s+/g, ' ').trim() ?? '';
  return {
    id: conversation.id,
    issueKey: conversation.issueKey,
    title:
      conversation.title ||
      summary.issueSummary ||
      scopeLabel(conversation.scope),
    detail: last
      ? text.length > LAST_CHARS
        ? `${text.slice(0, LAST_CHARS)}…`
        : text
      : conversation.issueKey
        ? (summary.issueSummary ?? '')
        : scopeLabel(conversation.scope),
    actor: last ? (last.role === 'user' ? 'You:' : 'Assistant:') : undefined,
    age: formatAge(last?.at ?? conversation.updatedAt, now),
    waiting: summary.hasDraft,
    scheduled: conversation.origin.kind !== 'app',
  };
}

/** The newest answer whose draft still waits (Post, Save to field). */
export function waitingDraft(
  messages: ConversationMessage[] | undefined,
): ConversationMessage | null {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const message = messages![i];
    if (message.draft?.state === 'draft') return message;
  }
  return null;
}
