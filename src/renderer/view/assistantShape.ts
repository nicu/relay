import {
  chatState,
  type AssistantTurn,
  type ChatState,
  type DraftBasis,
  type RepoResolution,
  type Repository,
} from '../../shared/assistant';
import type {
  ContextPart,
  ConversationMessage,
  ConversationScope,
  ConversationSummary,
  MessageDraft,
} from '../../shared/conversations';
import {
  fieldOfTarget,
  type FieldTarget,
} from '../../shared/field-suggestions';
import { formatAge, formatElapsed, plural } from '../../shared/format';
import type { Recipe, RecipeTarget } from '../../shared/recipes';
import { isIconName, type IconName } from '../primitives/Icon';

/** Steps a running answer lists: the newest few, the last one live. */
const STEPS_SHOWN = 4;
/** A row's last message, cut to one line's worth. */
const LAST_CHARS = 140;
/** A pause this long before a question shows its age over it. */
const PAUSE_MS = 10 * 60_000;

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
  if (scope && 'since' in scope && scope.since === 'week') {
    return `${scopeLabel({ ...scope, since: undefined })} · This week`;
  }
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
      // Never "0 files" (reference/assistant › Small fixes).
      basis.files.length > 0 ? plural(basis.files.length, 'file') : '',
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
      ...(basis.commits?.length
        ? [{ label: 'Commits', value: basis.commits.join(' '), mono: true }]
        : []),
      ...(basis.comments
        ? [{ label: 'Comments', value: String(basis.comments) }]
        : []),
      { label: 'Model', value: basis.model, mono: true },
      { label: 'Took', value: formatElapsed(basis.ms) },
    ],
    files: basis.files,
  };
}

/** Each part of Jira an answer read, as its sources line names it. */
const READ_NAMES = {
  issue: 'the issue',
  comments: 'comments',
  fields: 'fields',
  epic: 'the epic',
} as const;

/** "a, b and c". */
export function listed(items: string[]) {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The folder all of `files` share ("frontend/checkout"); none: null. */
export function commonFolder(files: readonly string[]): string | null {
  const folders = files.map((file) => file.split('/').slice(0, -1));
  if (folders.length === 0) return null;
  const first = folders[0];
  let depth = 0;
  while (
    depth < first.length &&
    folders.every((parts) => parts[depth] === first[depth])
  ) {
    depth++;
  }
  return depth > 0 ? first.slice(0, depth).join('/') : null;
}

/**
 * What an answer rests on, in the line under it. With a repository linked
 * (`codeShown`): the branch, the commits and
 * the changed files; otherwise a sentence (`Based on 2 commits and 3 comments`, `Based on the issue, the
 * epic and comments`). Code is never named while `codeShown` is off and
 * nothing came from it; nothing read: null (never "Based on 0 files").
 */
export interface SourcesView {
  /** The sentence; the fallback when code shows but none was found. */
  sentence: string | null;
  /** Code controls on, and code was found. */
  code?: {
    branch?: string;
    commits: string[];
    /** "6 files in frontend/checkout". */
    files?: string;
    /** How many commits and files it read (`commits` shows the first few). */
    commitCount: number;
    fileCount: number;
    /** How many comments it read. */
    commentCount: number;
  };
}

export function sourcesView(
  basis: DraftBasis | undefined,
  codeShown: boolean,
): SourcesView | null {
  if (!basis) return null;
  const commits = basis.commits ?? [];
  const changed = basis.changed ?? [];
  const files = changed.length > 0 ? changed : basis.files;
  const branch =
    basis.branch ?? basis.repos?.find((repo) => repo.branch)?.branch;
  const usedCode = !!branch || commits.length > 0 || files.length > 0;
  if (codeShown && usedCode) {
    const folder = commonFolder(files);
    return {
      sentence: null,
      code: {
        branch,
        commits: commits.slice(0, 3),
        files:
          files.length > 0
            ? `${plural(files.length, 'file')}${folder ? ` in ${folder}` : ''}`
            : undefined,
        commitCount: commits.length,
        fileCount: files.length,
        commentCount: basis.comments ?? 0,
      },
    };
  }
  const counts = [
    ...(commits.length > 0 ? [plural(commits.length, 'commit')] : []),
    ...(basis.comments ? [plural(basis.comments, 'comment')] : []),
  ];
  if (counts.length > 0) return { sentence: `Based on ${listed(counts)}` };
  const parts: string[] = (basis.reads ?? []).map((read) => READ_NAMES[read]);
  if (usedCode) parts.push('code');
  return parts.length > 0 ? { sentence: `Based on ${listed(parts)}` } : null;
}

/**
 * The Assistant page's one sources line: `2 commits · 6 files`, else the
 * branch; the sentence when no code shows.
 */
export function compactSources(sources: SourcesView): string | null {
  const code = sources.code;
  if (!code) return sources.sentence;
  const counts = [
    ...(code.commitCount > 0 ? [plural(code.commitCount, 'commit')] : []),
    ...(code.fileCount > 0 ? [plural(code.fileCount, 'file')] : []),
  ];
  return counts.length > 0 ? counts.join(' · ') : (code.branch ?? null);
}

/** One part of an answer card's sources row (`SourceRow`). */
export interface SourceItemView {
  icon: IconName;
  text: string;
}

/**
 * An answer card's one sources row: the branch, then how many commits,
 * files and comments it read (`feature/PAY-12 · 2 commits · 6 files · 3`);
 * the sentence (`plain`) when no code shows. Null: nothing to say.
 */
export function sourceRow(
  sources: SourcesView | null | undefined,
): { items: SourceItemView[]; plain: boolean } | null {
  if (!sources) return null;
  const code = sources.code;
  if (!code) {
    return sources.sentence
      ? { items: [{ icon: 'commit', text: sources.sentence }], plain: true }
      : null;
  }
  const items: SourceItemView[] = [
    ...(code.branch ? [{ icon: 'branch' as const, text: code.branch }] : []),
    ...(code.commitCount > 0
      ? [{ icon: 'commit' as const, text: plural(code.commitCount, 'commit') }]
      : []),
    ...(code.fileCount > 0
      ? [{ icon: 'file' as const, text: plural(code.fileCount, 'file') }]
      : []),
    ...(code.commentCount > 0
      ? [{ icon: 'comment' as const, text: String(code.commentCount) }]
      : []),
  ];
  return items.length > 0 ? { items, plain: false } : null;
}

/**
 * What a field suggestion rests on, for its block's header (`based on 2
 * commits`); null when there's nothing to say.
 */
export function basisSentence(basis: DraftBasis | undefined): string | null {
  const sentence = sourcesView(basis, false)?.sentence;
  return sentence ? sentence.replace(/^Based/, 'based') : null;
}

export interface DraftView {
  state: MessageDraft['state'];
  /** The apply button ("Post as comment", "Save to Testing instructions"). */
  apply: string;
  /** Once applied or discarded: what became of it. */
  outcome?: string;
  /**
   * It writes the description or a field: the suggestion waits in that
   * field (Accept, Edit first, Discard there), and the chat shows one line
   * for it (`Suggested in Description · Show`), not the text.
   */
  field?: { target: FieldTarget; name: string };
}

function draftView(draft: MessageDraft): DraftView {
  const target = fieldOfTarget(draft.target);
  const field = target
    ? {
        target,
        name:
          draft.target.kind === 'field'
            ? draft.target.fieldName
            : 'Description',
      }
    : undefined;
  return {
    state: draft.state,
    ...(field ? { field } : {}),
    apply: applyLabel(draft.target),
    outcome:
      draft.state === 'discarded'
        ? 'Discarded'
        : draft.state === 'draft'
          ? undefined
          : field
            ? `Accepted into ${field.name}`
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
      /** That recipe's id, for Run again. */
      recipeId?: string;
      text: string;
      age: string;
      /** After a pause: its age, shown over it (`── 18m ──`). */
      pause?: string;
    }
  | {
      kind: 'answer';
      id: string;
      recipe?: string;
      /** Markdown: the draft (as edited), else the answer. */
      text: string;
      age: string;
      basis?: DraftBasisView;
      /** The raw basis, for the sources line (`sourcesView`). */
      sources?: DraftBasis;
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
    }
  | {
      /** The last turn was stopped before it answered (`■ Stopped · Continue`). */
      kind: 'stopped';
      id: string;
      /** The turn's recipe, run again by Continue; none: its question is asked again. */
      recipeId?: string;
    }
  | {
      /**
       * Main asks which repository to read (`RepoQuestionContainer`): a
       * system message of kind `repoQuestion`.
       */
      kind: 'repoQuestion';
      id: string;
    };

/** A conversation's messages as rows: tool messages left out, oldest first. */
export function conversationEntries(
  messages: ConversationMessage[],
  recipes: Recipe[] | undefined,
  now: number,
): ConversationEntryView[] {
  const recipeName = (id: string | undefined) =>
    id ? recipes?.find((recipe) => recipe.id === id)?.name : undefined;
  let previous: number | null = null;
  return messages.flatMap((message): ConversationEntryView[] => {
    const age = formatAge(message.createdAt, now);
    if (message.role === 'system') {
      if (!message.repoQuestion) return [];
      return [{ kind: 'repoQuestion', id: message.id }];
    }
    if (message.role === 'user') {
      const paused =
        previous !== null && message.createdAt - previous >= PAUSE_MS;
      previous = message.createdAt;
      return [
        {
          kind: 'user',
          id: message.id,
          recipe: recipeName(message.recipeId),
          ...(message.recipeId ? { recipeId: message.recipeId } : {}),
          text: message.text,
          age,
          ...(paused ? { pause: age } : {}),
        },
      ];
    }
    if (message.role === 'assistant') previous = message.createdAt;
    if (message.role !== 'assistant') return [];
    return [
      {
        kind: 'answer',
        id: message.id,
        recipe: recipeName(message.recipeId),
        text: message.draft?.text ?? message.text,
        age,
        basis: message.basis && basisView(message.basis),
        sources: message.basis,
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

/**
 * The conversation's last turn when it was stopped before answering (no
 * message after it), as a `Stopped · Continue` row; else null.
 */
export function stoppedEntry(
  turns: Record<string, AssistantTurn> | undefined,
  conversationId: string | undefined,
  messages: ConversationMessage[],
): ConversationEntryView | null {
  if (!conversationId) return null;
  const last = Object.values(turns ?? {})
    .filter((turn) => turn.conversationId === conversationId)
    .sort((a, b) => a.queuedAt - b.queuedAt)
    .at(-1);
  if (!last || last.state !== 'cancelled') return null;
  const lastAt = messages.at(-1)?.createdAt ?? 0;
  if ((last.endedAt ?? last.queuedAt) < lastAt) return null;
  return {
    kind: 'stopped',
    id: `stopped:${last.id}`,
    ...(last.recipeId ? { recipeId: last.recipeId } : {}),
  };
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
  /** Answering, or needing you (a question, a draft to review). */
  state: ChatState | null;
  /** Started by a rule or a schedule. */
  scheduled: boolean;
}

/** A conversation as the Assistant page lists it. */
export function conversationRow(
  summary: ConversationSummary,
  now: number,
  turns?: Record<string, AssistantTurn>,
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
    state: chatState(turns, conversation.id, summary.hasDraft),
    scheduled: conversation.origin.kind !== 'app',
  };
}

/** The newest answer whose draft still waits (Post, Save to field). */
export function waitingDraft(
  messages: ConversationMessage[] | undefined,
): ConversationMessage | null {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const message = messages![i];
    // A field's suggestion is accepted in the field, not from the chat.
    if (
      message.draft?.state === 'draft' &&
      !fieldOfTarget(message.draft.target)
    )
      return message;
  }
  return null;
}

/** A draft's Markdown as one plain run of text, for a card's preview. */
export function plainPreview(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, (marker) =>
      /\d/.test(marker) ? marker.trim() + ' ' : '',
    )
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** How a linked repository was matched (Settings › Assistant › Code). */
export function repoMatchNote(repo: Repository): string {
  return repo.projects.length > 0
    ? `matched for ${repo.projects.join(', ')} · auto`
    : 'not matched yet';
}
