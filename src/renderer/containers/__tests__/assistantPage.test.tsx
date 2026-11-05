import { ChatPanelKey } from '../../hooks/useChatPanelKey';
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import {
  MockChatSummary,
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
import { useWindowChatPlace } from '../../hooks/useWindowChatPlace';
import { AssistantPageContainer } from '../AssistantPageContainer';
import { AssistantPanelContainer } from '../AssistantPanelContainer';
import { AssistantDockContainer } from '../AssistantDockContainer';
import { SidePanelSwitchContainer } from '../SidePanelSwitchContainer';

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
  bridge.answer('recipes', []);
  bridge.answer('rules', { rules: [] } as never);
  bridge.answer('ruleRuns', []);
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
    expect(
      await screen.findByTestId('conversation-row-title'),
    ).toHaveTextContent('First chat');
    const [title] = await screen.findAllByTestId('conversation-header-title');
    expect(title).toHaveTextContent('First chat');
  });

  it('says so when there are no chats yet, and starts a new one', async () => {
    answerChats([]);
    renderApp(<AssistantPageContainer />);
    expect(await screen.findByText('No chats yet')).toBeInTheDocument();
    const [title] = await screen.findAllByTestId('conversation-header-title');
    expect(title).toHaveTextContent('New chat');
    expect(screen.getByTestId('conversation-start')).toBeInTheDocument();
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
    await screen.findAllByTestId('conversation-row-title');
    await waitFor(() =>
      expect(
        document.querySelector('[aria-selected="true"]'),
      ).toBeInTheDocument(),
    );
    await act(async () => {
      await runCommand('assistant.deleteConversation', undefined);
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
  // The window's chat where the window draws it, with its commands.
  function Window() {
    const shown = useWindowChatPlace({
      page: pageView('my-work', () => undefined),
      inboxItem: undefined,
      assistantOn: true,
      inspectorOpen: true,
      showInspector: () => undefined,
    });
    return shown === 'dock' ? (
      <ChatPanelKey.Provider value="A-1">
        <AssistantDockContainer place="dock" />
      </ChatPanelKey.Provider>
    ) : null;
  }
  const open = (state: Partial<AssistantChatState> = {}) =>
    act(() => updateAssistantChat({ ...CHAT_START, open: true, ...state }));
  const title = () => screen.getByTestId('assistant-chat-title');
  const tags = () =>
    screen.queryAllByTestId('issue-tag').map((tag) => tag.textContent);
  const chatAbout = (key: string | null) =>
    act(async () => {
      await runCommand('assistant.chatAbout', { key });
    });

  it('starts as a new chat, its head saying so', () => {
    answerChats([]);
    open();
    renderApp(<Window />);
    expect(title()).toHaveTextContent('New chat');
    expect(screen.queryByTestId('assistant-chat-tab')).toBeNull();
    expect(screen.getByTestId('conversation-start-title')).toHaveTextContent(
      'What would you like to know?',
    );
    expect(tags()).toEqual([]);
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
  });

  it('tags what ✦ is about in a new chat’s box, replacing its last tag', async () => {
    answerChats([]);
    renderApp(<Window />);
    await chatAbout('A-1');
    await waitFor(() => expect(tags()).toEqual(['#A-1']));
    const box = screen.getByTestId('editor-ask-the-assistant');
    expect(box).toHaveFocus();
    await chatAbout('A-2');
    await waitFor(() => expect(tags()).toEqual(['#A-2']));
    expect(title()).toHaveTextContent('New chat');
  });

  it('starts a new chat for ✦ once something was asked', async () => {
    const detail = MockDetail([MockMessage()], { id: 'c1', title: 'Asked' });
    answerChats([], detail);
    open({ conversationId: 'c1' });
    renderApp(<Window />);
    await waitFor(() => expect(title()).toHaveTextContent('Asked'));
    await chatAbout('A-1');
    await waitFor(() => expect(title()).toHaveTextContent('New chat'));
    // The new chat's box keeps what was written in it before.
    await waitFor(() => expect(tags()).toContain('#A-1'));
  });

  it('asks a rule’s questions as its starters', async () => {
    answerChats([]);
    renderApp(<Window />);
    await chatAbout('rule:r');
    const starters = await screen.findAllByTestId('conversation-starter');
    expect(starters.length).toBeGreaterThan(0);
    expect(screen.getByTestId('conversation-start-detail')).toHaveTextContent(
      'nothing is saved',
    );
    expect(tags()).toEqual([]);
  });
});

describe('the chat as the side panel’s tab', () => {
  function Panel() {
    useWindowChatPlace({
      page: pageView('my-work', () => undefined),
      inboxItem: undefined,
      assistantOn: true,
      inspectorOpen: true,
      showInspector: () => undefined,
    });
    return (
      <ChatPanelKey.Provider value="A-1">
        <SidePanelSwitchContainer
          details={(sideSwitch) => (
            <>
              {sideSwitch}
              <p>Details pane</p>
            </>
          )}
        />
      </ChatPanelKey.Provider>
    );
  }
  const panes = () =>
    screen.queryAllByRole('radio').map((pane) => pane.textContent);

  it('goes behind Details with its tab kept; × takes the tab away', async () => {
    answerChats([]);
    act(() => updateAssistantChat({ ...CHAT_START, open: true, place: 'tab' }));
    const { user } = renderApp(<Panel />);
    expect(screen.getByTestId('assistant-chat')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Details' }));
    expect(screen.queryByTestId('assistant-chat')).toBeNull();
    expect(panes()).toEqual(['Details', 'Assistant']);

    await user.click(screen.getByRole('radio', { name: 'Assistant' }));
    await user.click(screen.getByTestId('assistant-chat-close'));
    expect(screen.queryByTestId('assistant-chat')).toBeNull();
    expect(screen.getByText('Details pane')).toBeInTheDocument();
    // The switch stays, `Details` alone: the pane doesn't move up.
    expect(panes()).toEqual(['Details']);
  });
});
