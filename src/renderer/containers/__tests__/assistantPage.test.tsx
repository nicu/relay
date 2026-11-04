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
import { CHAT_START } from '../../../shared/assistant-chat';
import { updateAssistantChat } from '../../hooks/useAssistantChat';
import { runCommand } from '../../hooks/useCommands';
import { selectConversation } from '../../hooks/useConversationCursor';
import { AssistantPageContainer } from '../AssistantPageContainer';
import { AssistantPanelContainer } from '../AssistantPanelContainer';
import { AssistantDockContainer } from '../AssistantDockContainer';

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
  const scope = { kind: 'issue', key: 'A-1' } as const;
  const chat = (selection: typeof scope | null = scope) => (
    <AssistantDockContainer selection={selection} place="dock" />
  );

  const tabs = () => screen.getAllByTestId('assistant-chat-tab');
  const activeTab = () =>
    tabs().find((tab) =>
      tab.querySelector('[role="tab"][aria-selected="true"]'),
    );

  it('starts a new chat on the issue in the selection’s tab', async () => {
    answerChats([]);
    renderApp(chat());
    // What it's about is said once, by its tab.
    expect(screen.getByTestId('conversation-start-title')).toHaveTextContent(
      'What would you like to know?',
    );
    expect(tabs()).toHaveLength(1);
    expect(activeTab()).toHaveTextContent('A-1');
    expect(screen.getByTestId('assistant-chat-tab-pin')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByTestId('composer-context')).toBeInTheDocument();
  });

  it('shows the issue’s newest chat, titled in its tab', async () => {
    const detail = MockDetail([MockMessage()], {
      id: 'c1',
      tags: ['A-1'],
      title: 'Its chat',
    });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    renderApp(chat());
    expect(await screen.findByTestId('chat-answer')).toBeInTheDocument();
    await waitFor(() =>
      expect(activeTab()?.querySelector('[role="tab"]')).toHaveAttribute(
        'title',
        'Its chat',
      ),
    );
  });

  it('keeps a pinned tab shown as the selection moves, its tab beside it', async () => {
    const detail = MockDetail([MockMessage()], {
      id: 'c1',
      tags: ['A-1'],
      title: 'Its chat',
    });
    answerChats([], detail);
    act(() =>
      updateAssistantChat({
        ...CHAT_START,
        tabs: [{ key: 'A-1', conversationId: 'c1' }],
        active: 0,
      }),
    );
    renderApp(chat({ kind: 'issue', key: 'A-2' } as never));
    expect(await screen.findByTestId('chat-answer')).toBeInTheDocument();
    expect(tabs().map((tab) => tab.textContent)).toEqual(['A-1', 'A-2']);
    expect(activeTab()).toHaveTextContent('A-1');
    // Unpinned, its tab goes and the selection's shows.
    const [pin] = screen.getAllByTestId('assistant-chat-tab-pin');
    expect(pin).toHaveAttribute('aria-pressed', 'true');
    act(() => pin.click());
    await waitFor(() => expect(tabs()).toHaveLength(1));
    expect(activeTab()).toHaveTextContent('A-2');
  });

  it('asks a rule’s questions as its starters', async () => {
    answerChats([]);
    renderApp(chat({ kind: 'rule', key: 'rule:r', ruleId: 'r' } as never));
    const starters = await screen.findAllByTestId('conversation-starter');
    expect(starters.length).toBeGreaterThan(0);
    expect(screen.getByTestId('conversation-start-detail')).toHaveTextContent(
      'nothing is saved',
    );
  });
});
