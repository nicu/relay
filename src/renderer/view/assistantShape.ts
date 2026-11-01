import {
  chatState,
  type AssistantTurn,
  type ChatState,
  type DraftBasis,
  type RepoResolution,
  type TurnCall,
} from '../../shared/assistant';
import type {
  ConversationMessage,
  ConversationScope,
  ConversationSummary,
  MessageDraft,
} from '../../shared/conversations';
import {
  fieldOfTarget,
  type FieldTarget,
} from '../../shared/field-suggestions';
import { agentLabel } from '../../shared/agents';
import { formatAge, formatElapsed, plural } from '../../shared/format';
import type { Recipe, RecipeTarget } from '../../shared/recipes';
import { isIconName, type IconName } from '../primitives/Icon';

/** Steps a running answer lists: the newest few, the last one live. */
const STEPS_SHOWN = 4;
/** A tool call's output shows this many lines, then how many more. */
const OUTPUT_LINES = 40;
/** A row's last message, cut to one line's worth. */
const LAST_CHARS = 140;
/** A pause this long before a question shows its age over it. */
const PAUSE_MS = 10 * 60_000;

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
    case 'rule':
      return 'Rule';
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
  all: 'All repositories',
  only: 'The only one linked',
  key: 'Code that names the issue',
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

/** What became of a draft; none while it waits. */
function draftOutcome(
  draft: MessageDraft,
  field: DraftView['field'],
): string | undefined {
  if (draft.state === 'discarded') return 'Discarded';
  if (draft.state === 'draft') return undefined;
  return field ? `Accepted into ${field.name}` : appliedLabel(draft.target);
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
    outcome: draftOutcome(draft, field),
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
      /** The tools it called, in order. */
      calls: TurnCallView[];
      /** How long it took: "12s · first words after 3s · 4 model calls". */
      timing?: string;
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
      /** The tools called so far; the last may still run. */
      calls: TurnCallView[];
      /** The answer so far, as it's written. */
      text?: string;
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
    }
  | {
      /** The chat went to an outside app (`ConversationHandoffContainer`). */
      kind: 'handoff';
      id: string;
      age: string;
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
  // The tool calls since the last question, for the answer they led to,
  // with when each ran (for its bar along the answer's time).
  let calls: { view: TurnCallView; at?: number; ms?: number }[] = [];
  return messages.flatMap((message): ConversationEntryView[] => {
    const age = formatAge(message.createdAt, now);
    if (message.role === 'tool') {
      if (message.tool) {
        calls.push({
          view: storedCallView(message, calls.length),
          at: message.tool.at,
          ms: message.tool.ms,
        });
      }
      return [];
    }
    if (message.role === 'system') {
      if (message.handoff) return [{ kind: 'handoff', id: message.id, age }];
      if (!message.repoQuestion) return [];
      return [{ kind: 'repoQuestion', id: message.id }];
    }
    if (message.role === 'user') {
      calls = [];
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
    // Each call's bar: when it ran, along the whole answer's time.
    const total = message.basis?.ms;
    const answerCalls = calls.map(({ view, at, ms }) =>
      total && at !== undefined && ms !== undefined
        ? {
            ...view,
            span: {
              from: at / total,
              to: Math.min(1, (at + ms) / total),
              tone: view.failed ? ('bad' as const) : ('sel' as const),
              label: `${view.label}: ${view.detail}`,
            },
          }
        : view,
    );
    calls = [];
    const timing = message.basis && timingText(message.basis);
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
        calls: answerCalls,
        ...(timing ? { timing } : {}),
      },
    ];
  });
}

/** A tool call as the chat lists it: what it did, how long, what went in and out. */
export interface TurnCallView {
  id: string;
  /** In words: "Searching issues for blocked". */
  label: string;
  /** "0.3s", "running…", "failed · 0.3s". */
  detail: string;
  running: boolean;
  failed: boolean;
  /** Its input, readable: `from 2026-10-23 · to 2026-10-24`. */
  args: string;
  /** What it returned, readable: values, rows, or text; absent while it runs. */
  result?: CallValueView[];
  /** The tool and its input, as code (Raw). */
  input: string;
  /** What it returned, as code (its first lines; Raw); absent while it runs. */
  output?: string;
  /**
   * When it ran along the answer's whole time (0–1): a finished answer's
   * waterfall; none for calls stored before timings or still running.
   */
  span?: { from: number; to: number; tone: 'bad' | 'sel'; label: string };
}

/** A piece of a tool's result, drawn readable (`TurnCallsPresenter`). */
export type CallValueView =
  /** Plain values: `total 3`, `from 2026-10-23`. */
  | { kind: 'fields'; fields: { name: string; value: string }[] }
  /** A list of things (issues, drafts, worklogs), a row each. */
  | {
      kind: 'rows';
      title: string;
      rows: { lead?: string; text: string; meta?: string }[];
      /** How many more than shown. */
      more: number;
    }
  /** An empty list: "No drafts". */
  | { kind: 'empty'; text: string }
  /** Text that isn't JSON (a file, a diff, an error): as code. */
  | { kind: 'text'; text: string };

/** A duration as the chat says it: "0.3s", "12s", "1m 05s". */
export function seconds(ms: number) {
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : formatElapsed(ms);
}

/** The tool and its input, as the call's first code block. */
function callInput(name: string, input: unknown) {
  const args = input === undefined ? '' : JSON.stringify(input, null, 2);
  return args && args !== '{}' ? `${name} ${args}` : name;
}

/** Output pretty when it's JSON, cut to its first lines. */
function callOutput(output: string) {
  let text = output;
  try {
    text = JSON.stringify(JSON.parse(output), null, 2);
  } catch {
    // Text (a file, a diff, an error): as it came.
  }
  const lines = text.split('\n');
  return lines.length > OUTPUT_LINES
    ? `${lines.slice(0, OUTPUT_LINES).join('\n')}\n… ${plural(lines.length - OUTPUT_LINES, 'more line')}`
    : text;
}

/** Rows a list shows, then `+N more`. */
const ROWS_SHOWN = 12;
/** A value cut to this in a field or a row. */
const VALUE_CHARS = 120;

/** A scalar as words: dates and times stay, booleans read yes/no. */
function scalar(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    const text = value.replace(/\s+/g, ' ').trim();
    return text.length > VALUE_CHARS ? `${text.slice(0, VALUE_CHARS)}…` : text;
  }
  // A small object with a name (a status, a person): its name.
  if (typeof value === 'object' && !Array.isArray(value)) {
    const named = value as Record<string, unknown>;
    for (const key of ['name', 'label', 'title', 'key']) {
      if (typeof named[key] === 'string') return scalar(named[key]);
    }
  }
  return null;
}

/** `startedAt` → `started at`, `totalSeconds` → `total seconds`. */
const words = (name: string) =>
  name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();

/** The input as one line: `from 2026-10-23 · to 2026-10-24`. */
function argsLine(input: unknown) {
  if (!input || typeof input !== 'object') return scalar(input) ?? '';
  return Object.entries(input as Record<string, unknown>)
    .flatMap(([name, value]) => {
      const text = Array.isArray(value)
        ? plural(value.length, 'item')
        : scalar(value);
      return text ? [`${words(name)} ${text}`] : [];
    })
    .join(' · ');
}

/** Fields whose value leads a row, then its text. */
const LEAD_FIELDS = ['key', 'issueKey', 'id', 'sha'];
const TEXT_FIELDS = [
  'summary',
  'title',
  'name',
  'subject',
  'label',
  'path',
  'message',
  'text',
  'body',
];

/** One thing in a list as a row: its key, its summary, a few other values. */
function rowOf(item: unknown) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { text: scalar(item) ?? JSON.stringify(item) };
  }
  const record = item as Record<string, unknown>;
  const lead = LEAD_FIELDS.find((name) => typeof record[name] === 'string');
  const textName = TEXT_FIELDS.find((name) => scalar(record[name]));
  const meta = Object.entries(record)
    .filter(([name]) => name !== lead && name !== textName)
    .flatMap(([name, value]) => {
      const text = scalar(value);
      return text && text.length <= 40 ? [`${words(name)} ${text}`] : [];
    })
    .slice(0, 3)
    .join(' · ');
  return {
    ...(lead ? { lead: String(record[lead]) } : {}),
    text: textName ? (scalar(record[textName]) ?? '') : '',
    ...(meta ? { meta } : {}),
  };
}

/** A list as rows (or "No …"), titled by what it holds. */
function listOf(title: string, items: unknown[]): CallValueView {
  if (items.length === 0) return { kind: 'empty', text: `No ${words(title)}` };
  return {
    kind: 'rows',
    title: words(title),
    rows: items.slice(0, ROWS_SHOWN).map(rowOf),
    more: Math.max(0, items.length - ROWS_SHOWN),
  };
}

/** What a tool returned, readable: its values, its lists, or its text. */
export function resultView(output: string): CallValueView[] {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    return [{ kind: 'text', text: callOutput(output) }];
  }
  if (Array.isArray(value)) return [listOf('results', value)];
  if (!value || typeof value !== 'object') {
    return [{ kind: 'text', text: String(value) }];
  }
  const fields: { name: string; value: string }[] = [];
  const lists: CallValueView[] = [];
  for (const [name, item] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(item)) lists.push(listOf(name, item));
    else {
      const text = scalar(item);
      if (text) fields.push({ name: words(name), value: text });
    }
  }
  return [
    ...(fields.length ? [{ kind: 'fields' as const, fields }] : []),
    ...lists,
  ];
}

/** A call of the running turn. */
export function callView(call: TurnCall): TurnCallView {
  const running = call.output === undefined;
  const ms = call.ms === undefined ? '' : seconds(call.ms);
  return {
    id: call.id,
    label: call.label,
    detail: running ? 'running…' : call.failed ? `failed · ${ms}` : ms,
    running,
    failed: !!call.failed,
    args: argsLine(call.input),
    input: callInput(call.name, call.input),
    ...(running
      ? {}
      : {
          result: call.failed
            ? [{ kind: 'text' as const, text: call.output ?? '' }]
            : resultView(call.output ?? ''),
          output: callOutput(call.output ?? ''),
        }),
  };
}

/** A call kept with an answer (a `tool` message). */
function storedCallView(
  message: ConversationMessage,
  index: number,
): TurnCallView {
  const tool = message.tool!;
  return {
    id: `${message.id}:${index}`,
    label: callLabel(tool.name, tool.input),
    detail: tool.ms === undefined ? '' : seconds(tool.ms),
    running: false,
    failed: message.text.startsWith('Error:'),
    args: argsLine(tool.input),
    result: resultView(message.text),
    input: callInput(tool.name, tool.input),
    output: callOutput(message.text),
  };
}

/** A stored call in words, from its tool and the input's main value. */
function callLabel(name: string, input: unknown) {
  const args = (input ?? {}) as Record<string, unknown>;
  const main = ['path', 'key', 'text', 'pattern', 'query', 'jql', 'rev'].find(
    (key) => typeof args[key] === 'string' && args[key],
  );
  const words = name.replace(/_/g, ' ');
  return main ? `${words} · ${String(args[main])}` : words;
}

/**
 * How long an answer took, from its basis: "12s · first words after 3.1s
 * · 4 model calls · tools 0.8s"; null for answers from before timings.
 */
export function timingText(basis: DraftBasis): string | null {
  if (basis.modelCalls === undefined) return null;
  return [
    seconds(basis.ms),
    basis.firstMs !== undefined &&
      `first words after ${seconds(basis.firstMs)}`,
    plural(basis.modelCalls, 'model call'),
    basis.toolMs ? `tools ${seconds(basis.toolMs)}` : '',
    basis.model,
  ]
    .filter(Boolean)
    .join(' · ');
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

/** What a turn is on, in the conversation's last row. */
function currentStep(
  running: boolean,
  steps: string[],
  calls: readonly TurnCall[],
) {
  if (!running) return 'Waiting for the answer before it…';
  if (calls.length === 0) return steps.at(-1) ?? 'Starting…';
  // After the first tool call: running tools, or the model reading them.
  return calls.some((call) => call.output === undefined)
    ? 'Running tools…'
    : 'Reading the results…';
}

/** The turn in progress, as the conversation's last row. */
export function turnEntry(
  turn: AssistantTurn,
  now: number,
): ConversationEntryView {
  // Tool calls show as their own rows, not as steps too.
  const calls = turn.calls ?? [];
  const labels = new Set(calls.map((call) => call.label));
  const steps = turn.steps
    .filter((step) => !labels.has(step))
    .slice(-STEPS_SHOWN);
  const running = turn.state === 'running';
  return {
    kind: 'turn',
    id: `turn:${turn.id}`,
    state: running ? 'running' : 'queued',
    recipe: turn.recipeName,
    earlier: running ? steps.slice(0, -1) : [],
    current: currentStep(running, steps, calls),
    elapsed: formatElapsed(now - (turn.startedAt ?? turn.queuedAt)),
    calls: calls.map(callView),
    ...(turn.text ? { text: turn.text } : {}),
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
  /** The last thing went to an outside app. */
  external?: boolean;
  age: string;
  /** Answering, or needing you (a question, a draft to review). */
  state: ChatState | null;
  /** Started by a rule or a schedule. */
  scheduled: boolean;
}

/** A row's second line: the handoff's ask, the last message, else its subject. */
function rowDetail({
  conversation,
  last,
  handoff,
  issueSummary,
}: ConversationSummary) {
  if (handoff?.ask) return handoff.ask;
  if (last) {
    const text = last.text.replace(/\s+/g, ' ').trim();
    return text.length > LAST_CHARS ? `${text.slice(0, LAST_CHARS)}…` : text;
  }
  if (conversation.issueKey) return issueSummary ?? '';
  return scopeLabel(conversation.scope);
}

/** Who said a row's last thing. */
function rowActor({ last, handoff }: ConversationSummary) {
  if (handoff) return `${agentLabel(handoff.target)}:`;
  if (!last) return undefined;
  return last.role === 'user' ? 'You:' : 'Assistant:';
}

/** A conversation as the Assistant page lists it. */
export function conversationRow(
  summary: ConversationSummary,
  now: number,
  turns?: Record<string, AssistantTurn>,
): ConversationRowView {
  const { conversation, last, handoff } = summary;
  return {
    id: conversation.id,
    issueKey: conversation.issueKey,
    title:
      conversation.title ||
      summary.issueSummary ||
      scopeLabel(conversation.scope),
    detail: rowDetail(summary),
    actor: rowActor(summary),
    ...(handoff ? { external: true } : {}),
    age: formatAge(handoff?.at ?? last?.at ?? conversation.updatedAt, now),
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
