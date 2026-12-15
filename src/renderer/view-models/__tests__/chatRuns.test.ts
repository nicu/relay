import { describe, expect, it } from 'vitest';
import { MockChatSummary, MockTurn } from '../../../test/conversations';
import { chatsStarted } from '../../../shared/assistant';
import { answeringIds, chatRunsView, nextAnswered } from '../chatRuns';

const chat = (id: string, title: string, hasDraft = false) =>
  MockChatSummary({
    conversation: { ...MockChatSummary().conversation, id, title },
    hasDraft,
  });

describe('the status bar’s runs', () => {
  it('are the chats the Assistant is busy with or done for you, in their order', () => {
    const runs = chatRunsView({
      chats: [
        chat('c1', 'One'),
        chat('c2', 'Two'),
        chat('c3', 'Three'),
        chat('c4', 'Four', true),
      ],
      turns: { t1: MockTurn({ conversationId: 'c1', state: 'running' }) },
      answered: new Set(['c3']),
    });
    // A quiet chat isn't a run.
    expect(runs.map((run) => [run.title, run.mark])).toEqual([
      ['One', 'answering'],
      ['Three', 'answered'],
      ['Four', 'needsYou'],
    ]);
  });

  it('waits on you before an answer seen or not', () => {
    const [run] = chatRunsView({
      chats: [chat('c1', 'One')],
      turns: { t1: MockTurn({ conversationId: 'c1', state: 'waiting' }) },
      answered: new Set(['c1']),
    });
    expect(run.mark).toBe('needsYou');
  });

  it('leaves out a chat closed with ×, even with a draft or question waiting', () => {
    const runs = chatRunsView({
      chats: [chat('c1', 'One', true), chat('c2', 'Two')],
      turns: { t1: MockTurn({ conversationId: 'c2', state: 'waiting' }) },
      answered: new Set(),
      closed: ['c1', 'c2'],
    });
    expect(runs).toEqual([]);
  });

  it('has none while the chats load', () => {
    expect(
      chatRunsView({ chats: undefined, turns: {}, answered: new Set() }),
    ).toEqual([]);
  });

  it('marks an answer that finished while its chat wasn’t shown', () => {
    const before = answeringIds({ t1: MockTurn({ conversationId: 'c1' }) });
    expect([...before]).toEqual(['c1']);
    const now = new Set<string>();
    expect([...nextAnswered(new Set(), before, now, null)]).toEqual(['c1']);
    // Shown as it finished, or shown later: seen.
    expect([...nextAnswered(new Set(), before, now, 'c1')]).toEqual([]);
    expect([...nextAnswered(new Set(['c1']), now, now, 'c1')]).toEqual([]);
  });

  it('names the chats a new answer started in, which reopens a closed tab', () => {
    const waiting = {
      t1: MockTurn({ conversationId: 'c1', state: 'waiting' }),
    };
    const both = {
      ...waiting,
      t2: MockTurn({ id: 't2', conversationId: 'c2' }),
    };
    expect([...chatsStarted(waiting, both)]).toEqual(['c2']);
    // Still answering, or done: nothing new started.
    expect([...chatsStarted(both, both)]).toEqual([]);
    expect([...chatsStarted(both, waiting)]).toEqual([]);
  });
});
