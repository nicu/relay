import {
  basisSummary,
  chatState,
  timingText,
  type AnswerSources,
  type AssistantTurn,
  type ChatState,
  type DraftBasis,
  type RepoResolution,
  type TurnCall,
} from '../../shared/assistant';
import {
  argsLine,
  callInput,
  callLabel,
  callOutput,
  callResult,
  stoppedTurn,
  turnSteps,
  type CallValue,
} from '../../shared/assistant-turns';
import {
  scopeLabel,
  type ConversationMessage,
  type ConversationSummary,
  type MessageDraft,
} from '../../shared/conversations';
import {
  fieldOfTarget,
  type FieldTarget,
} from '../../shared/field-suggestions';
import { agentLabel } from '../../shared/agents';
import { plainMarkdown } from '../../shared/markdown';
import {
  formatAge,
  formatElapsed,
  formatSeconds,
  plural,
} from '../../shared/format';
import { appliedLabel, applyLabel, type Skill } from '../../shared/skills';
import { isIconName, type IconName } from '../primitives/Icon';
import { captureUrl } from '../../shared/captures';

/** A row's last message, cut to one line's worth. */
const LAST_CHARS = 140;
/** A pause this long before a question shows its age over it. */
const PAUSE_MS = 10 * 60_000;

/** A skill's icon as drawn; an unknown name (an old file) is the sparkle. */
export function skillIcon(icon: string | undefined): IconName {
  return icon && isIconName(icon) ? icon : 'sparkle';
}

const RESOLUTION_LABELS: Record<RepoResolution, string> = {
  picked: 'Picked',
  all: 'All repositories',
  only: 'The only one linked',
  key: 'Code that names the issue',
  none: 'None',
};

export interface DraftBasisView {
  /** "6 files · northwind, backend" */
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
    summary: basisSummary(basis),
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
  sources: AnswerSources | null | undefined,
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
      /** The skill it ran ("Test instructions"), else the words asked. */
      skill?: string;
      /** That skill's id, for Run again. */
      skillId?: string;
      text: string;
      age: string;
      /** After a pause: its age, shown over it (`── 18m ──`). */
      pause?: string;
    }
  | {
      kind: 'answer';
      id: string;
      skill?: string;
      /** Markdown: the draft (as edited), else the answer. */
      text: string;
      age: string;
      basis?: DraftBasisView;
      /** The raw basis, for the sources line (`answerSources`). */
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
      skill?: string;
      /** Earlier steps, oldest first; then the one it's on. */
      earlier: string[];
      current: string;
      elapsed: string;
      /** The tools called so far; the last may still run. */
      calls: TurnCallView[];
      /** The answer so far, as it's written. */
      text?: string;
      /** What the agent waits for the user to allow. */
      approval?: ApprovalView;
    }
  | {
      /** The last turn was stopped before it answered (`■ Stopped · Continue`). */
      kind: 'stopped';
      id: string;
      /** The turn's skill, run again by Continue; none: its question is asked again. */
      skillId?: string;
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
      /**
       * Main asks which issue a turn is for (`TargetQuestionContainer`): a
       * system message with a `targetQuestion`.
       */
      kind: 'targetQuestion';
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
  skills: Skill[] | undefined,
  now: number,
): ConversationEntryView[] {
  const skillName = (id: string | undefined) =>
    id ? skills?.find((skill) => skill.id === id)?.name : undefined;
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
      if (message.targetQuestion) {
        return [{ kind: 'targetQuestion', id: message.id }];
      }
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
          skill: skillName(message.skillId),
          ...(message.skillId ? { skillId: message.skillId } : {}),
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
        skill: skillName(message.skillId),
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
/** A running turn's approval, as its card shows it. */
export interface ApprovalView {
  turnId: string;
  id: string;
  /** "Codex asks to run a command". */
  heading: string;
  detail?: string;
  reason?: string;
}

/** What the agent asks, in the chat's words. */
export function approvalView(turn: AssistantTurn): ApprovalView | undefined {
  const asked = turn.approval;
  if (!asked) return undefined;
  const title = asked.title.charAt(0).toLowerCase() + asked.title.slice(1);
  return {
    turnId: turn.id,
    id: asked.id,
    heading: `${asked.asker} asks to ${title}`,
    ...(asked.detail ? { detail: asked.detail } : {}),
    ...(asked.reason ? { reason: asked.reason } : {}),
  };
}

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
  result?: CallPartView[];
  /** The tool and its input, as code (Raw). */
  input: string;
  /** What it returned, as code (its first lines; Raw); absent while it runs. */
  output?: string;
  /** The captures it kept: the answer shows them even folded. */
  captures: CaptureTileView[];
  /**
   * When it ran along the answer's whole time (0–1): a finished answer's
   * waterfall; none for calls stored before timings or still running.
   */
  span?: { from: number; to: number; tone: 'bad' | 'sel'; label: string };
}

/** What a capture does: open it, and its menu (copy, show the file). */
export interface CaptureActions {
  onOpenCapture: (capture: CaptureTileView) => void;
  onCaptureMenu: (
    capture: CaptureTileView,
    at?: { x: number; y: number },
  ) => void;
}

/** A capture as its tile: a screenshot, or a recording and its line. */
export interface CaptureTileView {
  id: string;
  recording?: string;
  video?: string;
  /** `Screenshot`, `Network log`, `Video`. */
  name: string;
  /** Its line: the recording's or video's, else `On this computer`. */
  meta: string;
  /** A screenshot's picture. */
  src?: string;
  /** What a click does: `Open the screenshot`. */
  title: string;
}

/** A part of what a call returned, as its row draws it: a capture as its tile. */
export type CallPartView =
  | Exclude<CallValue, { kind: 'capture' }>
  | { kind: 'capture'; tile: CaptureTileView };

/** A capture Relay kept, as the attachments' tile draws it. */
export function captureTileView(
  part: Extract<CallValue, { kind: 'capture' }>,
): CaptureTileView {
  const kind = part.video ? 'video' : part.recording ? 'recording' : 'shot';
  return {
    id: part.id,
    ...(part.recording ? { recording: part.recording } : {}),
    ...(part.video ? { video: part.video } : {}),
    name: { video: 'Video', recording: 'Network log', shot: 'Screenshot' }[
      kind
    ],
    meta: part.video ?? part.recording ?? 'On this computer',
    ...(kind === 'shot' ? { src: captureUrl(part.id) } : {}),
    title: {
      video: 'Open the video',
      recording: 'Open the HAR',
      shot: 'Open the screenshot',
    }[kind],
  };
}

/** What a call returned, shaped: its captures as tiles. */
const partsOf = (result: CallValue[] | undefined): CallPartView[] | undefined =>
  result?.map((part) =>
    part.kind === 'capture'
      ? { kind: 'capture', tile: captureTileView(part) }
      : part,
  );

/** The captures in a call's readable result. */
const capturesOf = (result: CallPartView[] | undefined): CaptureTileView[] =>
  (result ?? []).flatMap((part) =>
    part.kind === 'capture' ? [part.tile] : [],
  );

/** A call of the running turn. */
export function callView(call: TurnCall): TurnCallView {
  const running = call.output === undefined;
  const ms = call.ms === undefined ? '' : formatSeconds(call.ms);
  const result = partsOf(
    running
      ? undefined
      : call.failed
        ? [{ kind: 'text' as const, text: call.output ?? '' }]
        : callResult(call.output ?? ''),
  );
  return {
    id: call.id,
    label: call.label,
    detail: running ? 'running…' : call.failed ? `failed · ${ms}` : ms,
    running,
    failed: !!call.failed,
    args: argsLine(call.input),
    input: callInput(call.name, call.input),
    captures: capturesOf(result),
    ...(result ? { result, output: callOutput(call.output ?? '') } : {}),
  };
}

/** A call kept with an answer (a `tool` message). */
function storedCallView(
  message: ConversationMessage,
  index: number,
): TurnCallView {
  const tool = message.tool!;
  const result = partsOf(callResult(message.text));
  return {
    id: `${message.id}:${index}`,
    label: callLabel(tool.name, tool.input),
    detail: tool.ms === undefined ? '' : formatSeconds(tool.ms),
    running: false,
    failed: message.text.startsWith('Error:'),
    args: argsLine(tool.input),
    result,
    input: callInput(tool.name, tool.input),
    output: callOutput(message.text),
    captures: capturesOf(result),
  };
}

/** The conversation's last turn when it was stopped, as a `Stopped · Continue` row. */
export function stoppedEntry(
  turns: Record<string, AssistantTurn> | undefined,
  conversationId: string | undefined,
  messages: ConversationMessage[],
): ConversationEntryView | null {
  const last = stoppedTurn(turns, conversationId, messages);
  if (!last) return null;
  return {
    kind: 'stopped',
    id: `stopped:${last.id}`,
    ...(last.skillId ? { skillId: last.skillId } : {}),
  };
}

/** The turn in progress, as the conversation's last row. */
export function turnEntry(
  turn: AssistantTurn,
  now: number,
): ConversationEntryView {
  const { running, earlier, current } = turnSteps(turn);
  return {
    kind: 'turn',
    id: `turn:${turn.id}`,
    state: running ? 'running' : 'queued',
    skill: turn.skillName,
    earlier,
    current,
    elapsed: formatElapsed(now - (turn.startedAt ?? turn.queuedAt)),
    calls: (turn.calls ?? []).map(callView),
    ...(turn.text ? { text: turn.text } : {}),
    ...(turn.approval ? { approval: approvalView(turn) } : {}),
  };
}

/** How many of a chat's tags its row names before `+N`. */
const ROW_TAGS = 2;

export interface ConversationRowView {
  id: string;
  /** The issues it tags, the first few (`moreTags`: how many besides). */
  tags: string[];
  moreTags: number;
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
function rowDetail({ conversation, last, handoff }: ConversationSummary) {
  if (handoff?.ask) return handoff.ask;
  if (last) {
    // Plain text, as a row reads: no Markdown marks (`**Yesterday**`).
    const text = plainMarkdown(last.text);
    return text.length > LAST_CHARS ? `${text.slice(0, LAST_CHARS)}…` : text;
  }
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
    tags: conversation.tags.slice(0, ROW_TAGS),
    moreTags: Math.max(0, conversation.tags.length - ROW_TAGS),
    title: conversation.title || scopeLabel(conversation.scope),
    detail: rowDetail(summary),
    actor: rowActor(summary),
    ...(handoff ? { external: true } : {}),
    age: formatAge(handoff?.at ?? last?.at ?? conversation.updatedAt, now),
    state: chatState(turns, conversation.id, summary.hasDraft),
    scheduled: conversation.origin.kind !== 'app',
  };
}
