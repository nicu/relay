import { ChatPanelKey } from '../../hooks/useChatPanelKey';
import { act, screen, waitFor } from '@testing-library/react';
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
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import {
  CHAT_START,
  type AssistantChatState,
} from '../../../shared/assistant-chat';
import { pageView } from '../../../shared/pages';
import { updateAssistantChat } from '../../hooks/useAssistantChat';
import { runCommand } from '../../hooks/useCommands';
import { selectConversation } from '../../hooks/useConversationCursor';
import { usePaletteContext } from '../../hooks/usePaletteContext';
import { useWindowChatControl } from '../../hooks/useWindowChatControl';
import { AssistantPageContainer } from '../AssistantPageContainer';
import { AssistantPanelContainer } from '../AssistantPanelContainer';
import { AssistantFloatContainer } from '../AssistantFloatContainer';
import { StatusBarContainer } from '../StatusBarContainer';

const assistant: Preferences['assistant'] = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic',
  model: 'claude-test',
};

function answerChats(
  chats: ReturnType<typeof MockChatSummary>[],
  detail: ReturnType<typeof MockDetail> | null = null,
) {
  const bridge = globalThis.fakeBridge;
  bridge.answer('conversations', chats);
  bridge.answer('conversation', detail as never);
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
  selectConversation(null);
  updateAssistantChat(CHAT_START);
});

describe('the Assistant page', () => {
  it('lists chats, grouped, and opens the newest', async () => {
    const chat = MockChatSummary({
      conversation: { id: 'c1', title: 'First chat' },
    });
    answerChats([chat], MockDetail([MockMessage()]));
    renderApp(<AssistantPageContainer />);
    expect(await screen.findByTestId('chat-row-title')).toHaveTextContent(
      'First chat',
    );
    const [title] = await screen.findAllByTestId('chat-header-title');
    expect(title).toHaveTextContent('First chat');
  });

  it('says so when there are no chats yet, and starts a new one', async () => {
    answerChats([]);
    renderApp(<AssistantPageContainer />);
    expect(await screen.findByText('No chats yet')).toBeInTheDocument();
    const [title] = await screen.findAllByTestId('chat-header-title');
    expect(title).toHaveTextContent('New chat');
    expect(screen.getByTestId('chat-start')).toBeInTheDocument();
  });

  it('hides the list on assistant.toggleHistory', async () => {
    answerChats([]);
    renderApp(<AssistantPageContainer />);
    expect(await screen.findByTestId('assistant-header')).toBeInTheDocument();
    await act(async () => {
      await runCommand('assistant.toggleHistory', undefined);
    });
    expect(screen.queryByTestId('assistant-header')).toBeNull();
    await act(async () => {
      await runCommand('assistant.toggleHistory', undefined);
    });
  });

  it('deletes the open chat and moves on to the next', async () => {
    const chats = [
      MockChatSummary({ conversation: { id: 'c1', title: 'One' } }),
      MockChatSummary({ conversation: { id: 'c2', title: 'Two' } }),
    ];
    answerChats(chats, MockDetail());
    const { bridge } = renderApp(<AssistantPageContainer />);
    await screen.findAllByTestId('chat-row-title');
    await waitFor(() =>
      expect(
        document.querySelector('[aria-selected="true"]'),
      ).toBeInTheDocument(),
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

describe('the context column', () => {
  it('shows a new chat’s scope and recent issues', () => {
    answerChats([]);
    renderApp(<AssistantPanelContainer />);
    expect(screen.getByTestId('assistant-context-scope')).toHaveTextContent(
      'My work',
    );
  });

  it('shows the fields of the one issue a chat is for', async () => {
    const detail = MockDetail([], { id: 'c1', tags: ['A-1'] });
    answerChats([], detail);
    selectConversation('c1');
    renderApp(<AssistantPanelContainer />);
    expect(await screen.findByText('Fields')).toBeInTheDocument();
    expect(screen.getByTestId('assistant-context-scope')).toHaveTextContent(
      'A-1',
    );
  });

  it('lists what a chat tags, then what its answers mention', async () => {
    const answer = MockMessage({ text: 'See PAY-1 and PAY-2' });
    answerChats(
      [],
      MockDetail([answer], { id: 'c1', tags: ['PAY-3', 'PAY-4'] }),
    );
    globalThis.fakeBridge.answer('issueDetails', (({ key }: { key: string }) =>
      key === 'PAY-1'
        ? { issue: MockIssue({ key: 'PAY-1', summary: 'Held' }) }
        : null) as never);
    selectConversation('c1');
    renderApp(<AssistantPanelContainer />);
    expect(await screen.findByText('Tagged')).toBeInTheDocument();
    expect(await screen.findByText('Mentioned')).toBeInTheDocument();
    expect(await screen.findByText('Held')).toBeInTheDocument();
  });

  it('says when a rule’s chat outlived its rule', async () => {
    const scope = { kind: 'rule', id: 'gone' } as const;
    answerChats([], MockDetail([], { id: 'c1', scope }));
    selectConversation('c1');
    renderApp(<AssistantPanelContainer />);
    expect(
      await screen.findByText('This rule was deleted.'),
    ).toBeInTheDocument();
  });
});

describe('the window’s chat', () => {
  // The window's floating chat and status bar, with their commands, on a
  // page showing `pageKey`.
  function Window({ pageKey = 'A-1' }: { pageKey?: string | null }) {
    const shown = useWindowChatControl({
      page: pageView('my-work', () => undefined),
      inboxItem: undefined,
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
