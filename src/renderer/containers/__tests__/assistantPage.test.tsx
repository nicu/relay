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
import { clearChosenChat } from '../../hooks/useAssistantSide';
import { runCommand } from '../../hooks/useCommands';
import { selectConversation } from '../../hooks/useConversationCursor';
import { AssistantPageContainer } from '../AssistantPageContainer';
import { AssistantPanelContainer } from '../AssistantPanelContainer';
import { AssistantSidebarContainer } from '../AssistantSidebarContainer';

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
  bridge.answer('issueConversation', detail as never);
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
  clearChosenChat('A-1');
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
  it('shows a new chat’s recent issues, nothing picked', () => {
    answerChats([]);
    renderApp(<AssistantPanelContainer />);
    expect(screen.getByTestId('assistant-context-scope')).toHaveTextContent(
      'nothing picked yet',
    );
  });

  it('shows an issue chat’s fields', async () => {
    const detail = MockDetail([], { id: 'c1', issueKey: 'A-1' });
    answerChats([], detail);
    selectConversation('c1');
    renderApp(<AssistantPanelContainer />);
    expect(await screen.findByText('Fields')).toBeInTheDocument();
    expect(screen.getByTestId('assistant-context-scope')).toHaveTextContent(
      'A-1',
    );
  });

  it('lists what a general chat’s answers mention', async () => {
    const answer = MockMessage({ text: 'See PAY-1 and PAY-2' });
    answerChats([], MockDetail([answer], { id: 'c1' }));
    globalThis.fakeBridge.answer('issueDetails', (({ key }: { key: string }) =>
      key === 'PAY-1'
        ? { issue: MockIssue({ key: 'PAY-1', summary: 'Held' }) }
        : null) as never);
    selectConversation('c1');
    renderApp(<AssistantPanelContainer />);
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

describe('the side panel', () => {
  const scope = { kind: 'issue', key: 'A-1' } as const;

  it('starts a new chat on the issue', async () => {
    answerChats([]);
    renderApp(<AssistantSidebarContainer scope={scope} sideSwitch={null} />);
    expect(screen.getByTestId('assistant-toolbar-title')).toHaveTextContent(
      'new chat',
    );
    expect(screen.getByTestId('conversation-start-title')).toHaveTextContent(
      'A-1',
    );
    expect(screen.getByTestId('conversation-composer')).toBeInTheDocument();
    expect(screen.getByTestId('assistant-toolbar-delete')).toBeDisabled();
  });

  it('shows the issue’s newest chat', async () => {
    const detail = MockDetail([MockMessage()], {
      id: 'c1',
      issueKey: 'A-1',
      title: 'Its chat',
    });
    answerChats(
      [MockChatSummary({ conversation: detail.conversation })],
      detail,
    );
    renderApp(<AssistantSidebarContainer scope={scope} sideSwitch={null} />);
    expect(await screen.findByTestId('chat-answer')).toBeInTheDocument();
    expect(
      await screen.findByTestId('assistant-toolbar-title'),
    ).toHaveTextContent('Its chat');
  });

  it('asks a rule’s questions as its starters', async () => {
    answerChats([]);
    renderApp(
      <AssistantSidebarContainer
        scope={{ kind: 'rule', key: 'rule:r', ruleId: 'r' }}
        sideSwitch={null}
      />,
    );
    const starters = await screen.findAllByTestId('conversation-starter');
    expect(starters.length).toBeGreaterThan(0);
    expect(screen.getByTestId('conversation-start-detail')).toHaveTextContent(
      'nothing is saved',
    );
  });
});
