import { ChatPanelKey } from '../../hooks/useChatPanelKey';
import {
  act,
  fireEvent,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import {
  MockChatSummary,
  MockTurn,
  MockDetail,
  MockMessage,
} from '../../../test/conversations';
import { NEW_CHAT_AFTER_MS } from '../../../shared/conversations';
import { renderApp } from '../../../test/render';
import {
  CHAT_START,
  type AssistantChatState,
} from '../../../shared/assistant-chat';
import type { QueryParams } from '../../../shared/data/queries';
import { pageView } from '../../../shared/pages';
import { updateAssistantChat } from '../../hooks/useAssistantChat';
import { runCommand } from '../../hooks/useCommands';
import { useConversationCursor } from '../../hooks/useConversationCursor';
import { usePaletteContext } from '../../hooks/usePaletteContext';
import { useWindowChatControl } from '../../hooks/useWindowChatControl';
import { AssistantPageContainer } from '../AssistantPageContainer';
import { AssistantFloatContainer } from '../AssistantFloatContainer';
import { MenuHostContainer } from '../MenuHostContainer';
import { StatusBarContainer } from '../StatusBarContainer';

// The menus' popover, which jsdom doesn't have.
HTMLElement.prototype.showPopover ??= () => undefined;
HTMLElement.prototype.hidePopover ??= () => undefined;

const assistant: Preferences['assistant'] = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic',
  model: 'claude-test',
};

/** A chat left just now: the page opens on it (`opensOnNewChat`). */
const recentChat = (id: string, title: string) =>
  MockChatSummary({ conversation: { id, title, updatedAt: Date.now() } });

function answerChats(
  chats: ReturnType<typeof MockChatSummary>[],
  detail: ReturnType<typeof MockDetail> | null = null,
) {
  const bridge = globalThis.fakeBridge;
  // As main reads them: the filter's chats, the newest `limit` and whether
  // more follow.
  bridge.answer('conversations', (({
    filter,
    limit,
  }: QueryParams<'conversations'>) => {
    const listed = chats.filter(({ conversation, hasDraft }) => {
      const { id, title, tags } = conversation;
      if (filter?.ids && !filter.ids.includes(id)) return false;
      if (filter?.runs && !filter.runs.includes(id) && !hasDraft) return false;
      if (filter?.mentions && !tags.includes(filter.mentions)) return false;
      const text = filter?.text?.toLowerCase();
      return !text || title.toLowerCase().includes(text);
    });
    return {
      items: limit ? listed.slice(0, limit) : listed,
      more: !!limit && listed.length > limit,
    };
  }) as never);
  // The chat asked for, by its id, with the detail's thread.
  bridge.answer('conversation', (({ id }: QueryParams<'conversation'>) => {
    const asked = chats.find((chat) => chat.conversation.id === id);
    return detail && asked
      ? { ...detail, conversation: asked.conversation }
      : detail;
  }) as never);
  bridge.answer('skills', []);
  bridge.answer('rules', { rules: [] } as never);
  bridge.answer('ruleRuns', { items: [], more: false });
  bridge.answer('issueDetails', null as never);
  bridge.answer('issueRichFields', []);
  bridge.answer('issueFieldAssistant', { suggestions: [] } as never);
  bridge.answer('epicPage', null as never);
}

beforeEach(() => {
  globalThis.fakeBridge.setPreferences({ assistant });
  globalThis.fakeBridge.setStore('assistant.turns', {});
  globalThis.fakeBridge.setStore('assistant.closedRuns', []);
  // No chat open and none being started (a new chat outlives its test).
  const { result, unmount } = renderHook(() => useConversationCursor());
  act(() => result.current[1]({ current: null, composing: false }));
  unmount();
  updateAssistantChat(CHAT_START);
});

describe('the Assistant page', () => {
  it('opens the newest chat, its title dropping every chat', async () => {
    const chats = [
      recentChat('c1', 'First chat'),
      recentChat('c2', 'Older chat'),
    ];
    answerChats(chats, MockDetail([MockMessage()]));
    // The page, and the window's menus (Chats opens there).
    renderApp(
      <>
        <AssistantPageContainer />
        <MenuHostContainer />
      </>,
    );
    const title = await screen.findByTestId('chat-header-chats');
    await waitFor(() => expect(title).toHaveTextContent('First chat'));
    // Chats: every chat under its date, the open one ticked; a pick
    // opens it here.
    fireEvent.click(title);
    fireEvent.click(await screen.findByTestId('menu-item-older-chat'));
    await waitFor(() =>
      expect(screen.getByTestId('chat-header-chats')).toHaveTextContent(
        'Older chat',
      ),
    );
  });

  it('opens on a new chat when the newest was left over an hour ago', async () => {
    answerChats(
      [
        MockChatSummary({
          conversation: {
            id: 'c1',
            title: 'Yesterday’s chat',
            updatedAt: Date.now() - NEW_CHAT_AFTER_MS - 60_000,
          },
        }),
      ],
      MockDetail([MockMessage()]),
    );
    renderApp(<AssistantPageContainer />);
    const title = await screen.findByTestId('chat-header-chats');
    await waitFor(() => expect(title).toHaveTextContent('New chat'));
  });

  it('searches every chat, not only those read so far', async () => {
    const chats = Array.from({ length: 120 }, (_, n) =>
      recentChat(`c${n}`, `Chat ${n}`),
    );
    answerChats(chats, MockDetail());
    // The page, and the window's menus (Chats opens there).
    renderApp(
      <>
        <AssistantPageContainer />
        <MenuHostContainer />
      </>,
    );
    const title = await screen.findByTestId('chat-header-chats');
    await waitFor(() => expect(title).toHaveTextContent('Chat 0'));
    fireEvent.click(title);
    await screen.findByTestId('menu-item-new-chat');
    // The last chat is past the first page; typing finds it.
    expect(screen.queryByTestId('menu-item-chat-119')).toBeNull();
    fireEvent.change(await screen.findByPlaceholderText('Search chats…'), {
      target: { value: 'Chat 119' },
    });
    expect(await screen.findByTestId('menu-item-chat-119')).toBeInTheDocument();
  });

  it('starts a new chat when there are none yet', async () => {
    answerChats([]);
    renderApp(<AssistantPageContainer />);
    const title = await screen.findByTestId('chat-header-chats');
    expect(title).toHaveTextContent('New chat');
    expect(screen.getByTestId('chat-start')).toBeInTheDocument();
  });

  it('deletes the open chat and moves on to the next', async () => {
    const chats = [recentChat('c1', 'One'), recentChat('c2', 'Two')];
    answerChats(chats, MockDetail());
    const { bridge } = renderApp(<AssistantPageContainer />);
    await waitFor(() =>
      expect(screen.getByTestId('chat-header-chats')).toHaveTextContent('One'),
    );
    await act(async () => {
      await runCommand('assistant.deleteChat', undefined);
    });
    expect(bridge.calls).toContainEqual({
      kind: 'mutation',
      name: 'conversationDelete',
      params: { ids: ['c1'], reopen: 'c1' },
    });
  });
});

describe('the window’s chat', () => {
  // The window's floating chat and status bar, with their commands, on a
  // page showing `pageKey`.
  function Window({ pageKey = 'A-1' }: { pageKey?: string | null }) {
    const shown = useWindowChatControl({
      page: pageView('my-work', () => undefined),
      assistantOn: true,
    });
    return (
      <ChatPanelKey.Provider value={pageKey}>
        {shown && <AssistantFloatContainer />}
        <StatusBarContainer assistantOn chatShown={shown} />
      </ChatPanelKey.Provider>
    );
  }
  const open = (state: Partial<AssistantChatState> = {}) =>
    act(() => updateAssistantChat({ ...CHAT_START, open: true, ...state }));
  const title = () => screen.getByTestId('chat-window-title');
  const context = () => screen.queryByTestId('chat-context');
  const runs = () => screen.queryAllByRole('tab').map((tab) => tab.textContent);
  const chatAbout = (subject: string | null) =>
    act(async () => {
      await runCommand('assistant.open', { subject });
    });

  it('starts as a new chat about what the page shows', async () => {
    answerChats([]);
    open();
    renderApp(<Window />);
    expect(title()).toHaveTextContent('New chat');
    expect(screen.getByTestId('chat-start-title')).toHaveTextContent(
      'What would you like to know?',
    );
    // Its context over the box: the page's issue, not a tag in the box.
    await waitFor(() =>
      expect(context()).toHaveAttribute('data-context', 'A-1'),
    );
    expect(screen.queryAllByTestId('issue-tag')).toEqual([]);
  });

  it('takes its context off with ×', async () => {
    answerChats([]);
    open();
    const { user } = renderApp(<Window />);
    await user.click(await screen.findByTestId('chat-context-remove'));
    expect(context()).toBeNull();
    expect(screen.getByTestId('editor-ask-the-assistant')).toHaveFocus();
  });

  it('has no context on a page that shows nothing', () => {
    answerChats([]);
    open();
    renderApp(<Window pageKey={null} />);
    expect(context()).toBeNull();
  });

  it('asks its first question about its context', async () => {
    answerChats([]);
    open();
    const { user } = renderApp(<Window />);
    // A new chat's box takes focus (no click: jsdom has no layout).
    await waitFor(() =>
      expect(screen.getByTestId('editor-ask-the-assistant')).toHaveFocus(),
    );
    await user.keyboard('why late?{Enter}');
    await waitFor(() =>
      expect(
        globalThis.fakeBridge.calls
          .filter((call) => call.name === 'assistant.startChat')
          .map((call) => call.params),
      ).toEqual([
        expect.objectContaining({ tags: ['A-1'], text: 'why late?' }),
      ]),
    );
  });

  it('shows the conversation it holds, titled in its head', async () => {
    const detail = MockDetail([MockMessage()], {
      id: 'c1',
      tags: ['A-1'],
      title: 'Its chat',
    });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    open({ conversationId: 'c1' });
    renderApp(<Window />);
    expect(await screen.findByTestId('chat-answer')).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveTextContent('Its chat'));
    expect(context()).toBeNull();
    // A quiet chat is no run.
    expect(runs()).toEqual([]);
  });

  it('folds away and back with ✦, and × closes it', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c1', title: 'Its chat' });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    open({ conversationId: 'c1' });
    const { user } = renderApp(<Window />);
    await user.click(screen.getByTestId('chat-window-minimize'));
    expect(screen.queryByTestId('assistant-chat')).toBeNull();
    // ✦ brings it back as it was.
    await user.click(screen.getByTestId('status-bar-assistant'));
    await waitFor(() => expect(title()).toHaveTextContent('Its chat'));
    await user.click(screen.getByTestId('chat-window-close'));
    expect(screen.queryByTestId('assistant-chat')).toBeNull();
    // Closed, the next is a new chat.
    await user.click(screen.getByTestId('status-bar-assistant'));
    await waitFor(() => expect(title()).toHaveTextContent('New chat'));
  });

  it('marks a chat that answers while folded away', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c3', title: 'Folded' });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    globalThis.fakeBridge.setStore('assistant.turns', {
      t3: MockTurn({ id: 't3', conversationId: 'c3', state: 'running' }),
    });
    open({ conversationId: 'c3' });
    const { user } = renderApp(<Window />);
    await user.click(screen.getByTestId('chat-window-minimize'));
    await screen.findByRole('tab', { name: 'Folded' });
    act(() =>
      globalThis.fakeBridge.setStore('assistant.turns', {
        t3: MockTurn({ id: 't3', conversationId: 'c3', state: 'done' }),
      }),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole('tab', { name: 'Folded' })
          .querySelector('[data-testid="chat-state"]'),
      ).toHaveAttribute('data-state', 'answered'),
    );
  });

  it('shows a chat it answers in as a run, which opens it', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c2', title: 'Busy' });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    globalThis.fakeBridge.setStore('assistant.turns', {
      t1: MockTurn({ id: 't1', conversationId: 'c2', state: 'running' }),
    });
    act(() => updateAssistantChat(CHAT_START));
    const { user } = renderApp(<Window />);
    const run = await screen.findByRole('tab', { name: 'Busy' });
    expect(run.querySelector('[data-testid="chat-state"]')).toHaveAttribute(
      'data-state',
      'answering',
    );
    await user.click(run);
    await waitFor(() => expect(title()).toHaveTextContent('Busy'));
  });

  it('opens on several ticked rows: a new chat about them all', async () => {
    answerChats([]);
    function Rows() {
      usePaletteContext({
        kinds: ['issue'],
        count: 2,
        issueKeys: ['A-1', 'A-2'],
      });
      return null;
    }
    renderApp(
      <>
        <Rows />
        <Window />
      </>,
    );
    await act(async () => {
      await runCommand('assistant.open', undefined);
    });
    await waitFor(() =>
      expect(context()).toHaveAttribute('data-context', 'A-1 and A-2'),
    );
  });

  it('× closes a chat waiting on you, its tab too', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c1', title: 'Drafted' });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation, hasDraft: true })],
      detail,
    );
    // Main keeps closed runs (saved, so they stay closed after a restart).
    let closed: string[] = [];
    globalThis.fakeBridge.onCommand(
      'assistant.closeRun',
      ({ conversationId }: { conversationId: string }) => {
        closed = [...closed, conversationId];
        globalThis.fakeBridge.setStore('assistant.closedRuns', closed);
      },
    );
    open({ conversationId: 'c1' });
    renderApp(<Window />);
    await waitFor(() => expect(runs()).toEqual(['Drafted']));
    await act(async () => {
      await runCommand('assistant.close', undefined);
    });
    expect(closed).toEqual(['c1']);
    expect(screen.queryByTestId('assistant-float')).toBeNull();
    await waitFor(() => expect(runs()).toEqual([]));
  });

  it('opens a new chat about a subject, its context pinned', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c1', title: 'Asked' });
    answerChats([], detail);
    open({ conversationId: 'c1' });
    renderApp(<Window />);
    await waitFor(() => expect(title()).toHaveTextContent('Asked'));
    await chatAbout('A-2');
    await waitFor(() => expect(title()).toHaveTextContent('New chat'));
    await waitFor(() =>
      expect(context()).toHaveAttribute('data-context', 'A-2'),
    );
    expect(screen.getByTestId('editor-ask-the-assistant')).toHaveFocus();
  });

  it('asks a rule’s questions as its starters', async () => {
    answerChats([]);
    renderApp(<Window />);
    await chatAbout('rule:r');
    const starters = await screen.findAllByTestId('chat-starter');
    expect(starters.length).toBeGreaterThan(0);
    expect(screen.getByTestId('chat-start-detail')).toHaveTextContent(
      'nothing is saved',
    );
  });
});
