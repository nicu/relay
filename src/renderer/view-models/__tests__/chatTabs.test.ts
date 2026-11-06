import { describe, expect, it } from 'vitest';
import { MockChatSummary, MockTurn } from '../../../test/conversations';
import { answeringIds, chatTabsView, nextAnswered } from '../chatTabs';

const chat = (id: string, title: string) =>
  MockChatSummary({
    conversation: { ...MockChatSummary().conversation, id, title },
  });

describe('the status bar’s chat tabs', () => {
  it('are the chats in their order, each with its mark', () => {
    const tabs = chatTabsView({
      tabs: ['c1', 'c2', 'c3'],
      chats: [chat('c1', 'One'), chat('c2', 'Two'), chat('c3', 'Three')],
      turns: { t1: MockTurn({ conversationId: 'c1', state: 'running' }) },
      answered: new Set(['c3']),
    });
    expect(tabs.map((tab) => [tab.title, tab.mark])).toEqual([
      ['One', 'answering'],
      ['Two', null],
      ['Three', 'answered'],
    ]);
  });

  it('waits on you before an answer seen or not', () => {
    const [tab] = chatTabsView({
      tabs: ['c1'],
      chats: [chat('c1', 'One')],
      turns: { t1: MockTurn({ conversationId: 'c1', state: 'waiting' }) },
      answered: new Set(['c1']),
    });
    expect(tab.mark).toBe('needsYou');
  });

  it('drops a deleted chat once the chats load, not before', () => {
    const view = (chats?: ReturnType<typeof chat>[]) =>
      chatTabsView({ tabs: ['gone'], chats, turns: {}, answered: new Set() });
    expect(view(undefined)).toHaveLength(1);
    expect(view([])).toEqual([]);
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
});
