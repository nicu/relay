import { describe, expect, it, vi } from 'vitest';
import type { MessageDraft } from '../../../shared/conversations';
import { MockDetail, MockMessage, MockTurn } from '../../../test/conversations';
import {
  conversationEntries,
  type ConversationEntryView,
} from '../assistantShape';
import {
  answerMenu,
  conversationStarted,
  messageShape,
  type ConversationActions,
  type MessageContext,
  type MessageShape,
} from '../conversationShape';

const actions = (): ConversationActions => ({
  apply: vi.fn(),
  regenerate: vi.fn(),
  discard: vi.fn(),
  restore: vi.fn(),
  startEdit: vi.fn(),
  postAsComment: vi.fn(),
  editQuestion: vi.fn(),
  showField: vi.fn(),
  copy: vi.fn(),
  runRecipe: vi.fn(),
  continueStopped: vi.fn(),
  stop: vi.fn(),
  openSettings: vi.fn(),
});

const context: MessageContext = {
  busy: false,
  issueKey: 'PAY-12',
  hasRepos: false,
};

type Answer = Extract<ConversationEntryView, { kind: 'answer' }>;

const answer = (over = {}) =>
  conversationEntries([MockMessage(over)], undefined, 0)[0] as Answer;

const shaped = (
  over = {},
  on = actions(),
  where: MessageContext = context,
): MessageShape => messageShape(answer(over), on, where);

const asAnswer = (shape: MessageShape) => {
  if (shape.kind !== 'answer') throw new Error(`not an answer: ${shape.kind}`);
  return shape;
};

const draft = (over: Partial<MessageDraft>): MessageDraft => ({
  target: { kind: 'comment' },
  text: 'Draft',
  state: 'draft',
  ...over,
});
const fieldDraft = (over: Partial<MessageDraft>) =>
  draft({ target: { kind: 'description' }, ...over });

describe('conversationStarted', () => {
  it('is false until something is asked or on its way', () => {
    expect(conversationStarted({}, { detail: MockDetail() })).toBe(false);
  });

  it('is true with a message, or a turn with none yet', () => {
    const detail = MockDetail([MockMessage()]);
    expect(conversationStarted({}, { detail })).toBe(true);
    expect(
      conversationStarted(
        { t1: MockTurn() },
        { detail: MockDetail([], { id: 'c1' }) },
      ),
    ).toBe(true);
  });
});

describe('a question', () => {
  const entry = (over = {}): ConversationEntryView => ({
    kind: 'user',
    id: 'q1',
    text: 'Why?',
    age: '2m',
    ...over,
  });

  it('offers Edit and Copy on the words asked', () => {
    const on = actions();
    const shape = messageShape(entry(), on, context);
    if (shape.kind !== 'question') throw new Error(shape.kind);
    expect(shape.label).toBe('You asked, 2m');
    expect(shape.actions.map((a) => a.label)).toEqual(['Edit', 'Copy']);
    shape.actions[0].onClick();
    expect(on.editQuestion).toHaveBeenCalledWith('q1');
  });

  it('offers Run again on a recipe run, unless a turn is running', () => {
    const run = entry({ recipe: 'Summary', recipeId: 'summary' });
    const on = actions();
    const shape = messageShape(run, on, context);
    if (shape.kind !== 'question') throw new Error(shape.kind);
    expect(shape.label).toBe('You ran Summary, 2m');
    shape.actions[0].onClick();
    expect(on.runRecipe).toHaveBeenCalledWith('summary');
    expect(messageShape(run, on, { ...context, busy: true })).toMatchObject({
      actions: [],
    });
  });
});

describe('a turn', () => {
  it('says it will answer next while queued, and writes when running', () => {
    const turn = (state: 'queued' | 'running'): ConversationEntryView => ({
      kind: 'turn',
      id: 'turn:t1',
      state,
      earlier: [],
      current: 'Starting…',
      elapsed: '3s',
      calls: [],
    });
    expect(messageShape(turn('queued'), actions(), context)).toMatchObject({
      status: 'will answer next',
    });
    expect(messageShape(turn('running'), actions(), context)).toMatchObject({
      kind: 'writing',
      status: 'writing…',
      label: 'Assistant is writing',
    });
  });

  it('continues a stopped turn with its recipe', () => {
    const on = actions();
    const shape = messageShape(
      { kind: 'stopped', id: 's', recipeId: 'r' },
      on,
      context,
    );
    if (shape.kind !== 'stopped') throw new Error(shape.kind);
    shape.action.onClick();
    expect(on.continueStopped).toHaveBeenCalledWith('r');
  });
});

describe('a failure', () => {
  it('leads to what fixes it', () => {
    const on = actions();
    const shape = shaped({ error: 'No repository', reason: 'no-repo' }, on);
    if (shape.kind !== 'failed') throw new Error(shape.kind);
    expect(shape.action?.label).toBe('Add a repository…');
    shape.action?.onClick();
    expect(on.openSettings).toHaveBeenCalledWith('repo');
    expect(shaped({ error: 'x', reason: 'no-model' })).toMatchObject({
      action: { label: 'Choose a model…' },
    });
  });

  it('offers Retry, but not during another turn', () => {
    expect(shaped({ error: 'Timed out' })).toMatchObject({
      action: { label: 'Retry' },
    });
    expect(
      shaped({ error: 'Timed out' }, actions(), { ...context, busy: true }),
    ).toMatchObject({ action: undefined });
  });
});

describe('an answer', () => {
  it('posts a plain answer from its tools, on an issue only', () => {
    const on = actions();
    const shape = asAnswer(shaped({}, on));
    expect(shape.primary).toBeUndefined();
    shape.tools.postAsComment?.();
    expect(on.postAsComment).toHaveBeenCalledWith('m1');
    expect(
      asAnswer(shaped({}, on, { ...context, issueKey: undefined })).tools
        .postAsComment,
    ).toBeUndefined();
  });

  it('posts a comment draft from the primary button', () => {
    const on = actions();
    const shape = asAnswer(shaped({ draft: draft({}) }, on));
    expect(shape.primary).toMatchObject({
      label: 'Post as comment',
      icon: 'comment',
    });
    expect(shape.tools.postAsComment).toBeUndefined();
    shape.primary?.onClick();
    expect(on.apply).toHaveBeenCalledWith('m1');
  });

  it('says a field draft waits in its field, with Show', () => {
    const on = actions();
    const shape = asAnswer(shaped({ draft: fieldDraft({}) }, on));
    expect(shape.primary).toBeUndefined();
    expect(shape.event).toMatchObject({
      testId: 'conversation-suggested',
      text: 'Suggested in Description',
    });
    shape.event?.action?.onClick();
    expect(on.showField).toHaveBeenCalledWith('description');
  });

  it('uses a discarded field draft again from the primary button', () => {
    const on = actions();
    const shape = asAnswer(
      shaped({ draft: fieldDraft({ state: 'discarded' }) }, on),
    );
    expect(shape.primary).toMatchObject({
      label: 'Use as Description',
      icon: 'file',
    });
    expect(shape.dim).toBe(true);
    expect(shape.event).toMatchObject({
      testId: 'conversation-discarded',
      text: 'Description draft discarded',
    });
    shape.primary?.onClick();
    expect(on.restore).toHaveBeenCalledWith('m1');
  });

  it('settles a posted draft: its note, and no more edits', () => {
    const shape = asAnswer(shaped({ draft: draft({ state: 'posted' }) }));
    expect(shape.tools.settled).toBe(true);
    expect(shape.event).toMatchObject({
      testId: 'conversation-outcome',
      text: 'Posted as a comment',
    });
  });

  it('disables Regenerate while a turn is running', () => {
    const shape = shaped({}, actions(), { ...context, busy: true });
    expect(asAnswer(shape).tools.regenerate).toBeUndefined();
  });

  it('says what it read, naming code only with a repository', () => {
    const basis = {
      files: [],
      commits: ['abc'],
      model: 'm',
      ms: 1,
    };
    expect(asAnswer(shaped({ basis })).sources?.plain).toBe(true);
    expect(
      asAnswer(shaped({ basis }, actions(), { ...context, hasRepos: true }))
        .sources?.plain,
    ).toBe(false);
  });
});

describe('answerMenu', () => {
  const labels = (over = {}, where = {}) =>
    answerMenu(answer(over), actions(), {
      ...context,
      acceleratorFor: () => 'K',
      ...where,
    }).flatMap((entry) => ('label' in entry ? [entry.label] : []));

  it('lists what a plain answer’s footer does, then Copy text', () => {
    expect(labels()).toEqual([
      'Post as comment',
      'Edit',
      'Regenerate',
      'Discard',
      'Copy text',
    ]);
  });

  it('offers Stop in place of Regenerate during a turn', () => {
    expect(labels({}, { busy: true })).toContain('Stop');
    expect(labels({}, { busy: true })).not.toContain('Regenerate');
  });

  it('sends a field draft to its field', () => {
    expect(labels({ draft: fieldDraft({}) })[0]).toBe('Show in Description');
  });

  it('brings a discarded draft back', () => {
    const all = labels({ draft: draft({ state: 'discarded' }) });
    expect(all).toContain('Restore');
    expect(all).not.toContain('Edit');
  });

  it('shows the draft keys only on the draft they act on', () => {
    const accelerator = (waitingId: string) => {
      const entries = answerMenu(answer({ draft: draft({}) }), actions(), {
        ...context,
        waitingId,
        acceleratorFor: () => 'K',
      });
      const edit = entries.find(
        (entry) => 'label' in entry && entry.label === 'Edit',
      );
      return edit && 'accelerator' in edit ? edit.accelerator : undefined;
    };
    expect(accelerator('m1')).toBe('K');
    expect(accelerator('other')).toBeUndefined();
  });
});
