import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { MockDetail, MockMessage, MockTurn } from '../../../test/conversations';
import { renderApp } from '../../../test/render';
import { runCommand } from '../../hooks/useCommands';
import { ConversationComposerContainer } from '../ConversationComposerContainer';
import { ConversationContainer } from '../ConversationContainer';
import { MenuHostContainer } from '../MenuHostContainer';

const assistant: Preferences['assistant'] = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic',
  model: 'claude-test',
};

// The editor scrolls its selection; jsdom has no layout.
Element.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
HTMLElement.prototype.showPopover ??= () => undefined;
HTMLElement.prototype.hidePopover ??= () => undefined;

const asked = MockMessage({ id: 'q1', role: 'user', text: 'Why?' });

beforeEach(() => {
  const bridge = globalThis.fakeBridge;
  bridge.setPreferences({ assistant });
  bridge.setStore('assistant.turns', {});
  bridge.answer('recipes', []);
  bridge.answer('issueDetails', null as never);
});

/** A chat that tags one issue: the one it is for. */
const issueChat = (...messages: ReturnType<typeof MockMessage>[]) =>
  ({ detail: MockDetail(messages, { tags: ['PAY-12'] }) }) as const;

describe('the start state', () => {
  it('says what a new chat is about, with its starter cards', async () => {
    const { user } = renderApp(
      <ConversationContainer
        detail={null}
        starters={[{ id: 'r', name: 'Summary', detail: 'A line' }]}
        onStarter={() => undefined}
      />,
    );
    expect(screen.getByTestId('conversation-start-title')).toHaveTextContent(
      'Ask about your Jira work',
    );
    await user.click(screen.getByTestId('conversation-starter'));
  });

  it('says a chat reads what it tags', () => {
    renderApp(<ConversationContainer detail={null} />);
    expect(screen.getByTestId('conversation-start-detail')).toHaveTextContent(
      'tag with #',
    );
    expect(screen.getByTestId('conversation-start-detail')).toHaveTextContent(
      'Nothing reaches Jira',
    );
  });
});

describe('a thread', () => {
  it('draws a question and an answer, each with its testid', async () => {
    renderApp(<ConversationContainer {...issueChat(asked, MockMessage())} />);
    expect(await screen.findByTestId('chat-question')).toHaveTextContent(
      'Why?',
    );
    expect(screen.getByTestId('chat-answer')).toHaveTextContent('An answer');
    expect(
      document.querySelectorAll('[data-testid="conversation-message"]'),
    ).toHaveLength(2);
  });

  it('posts a plain answer through the main command', async () => {
    const { user, bridge } = renderApp(
      <ConversationContainer {...issueChat(asked, MockMessage())} />,
    );
    await user.click(await screen.findByTestId('chat-answer-post-as-comment'));
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.postAnswer',
      params: { messageId: 'm1' },
    });
  });

  it('runs ⌘K’s Add as comment on the newest plain answer', async () => {
    const { bridge } = renderApp(
      <ConversationContainer {...issueChat(asked, MockMessage())} />,
    );
    await screen.findByTestId('chat-answer');
    await act(async () => {
      await runCommand('assistant.addAsComment', undefined);
    });
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.postAnswer',
      params: { messageId: 'm1' },
    });
  });

  it('applies a draft from its primary button', async () => {
    const draft = MockMessage({
      draft: {
        issueKey: 'PAY-12',
        target: { kind: 'comment' },
        text: 'Draft',
        state: 'draft',
      },
    });
    const { user, bridge } = renderApp(
      <ConversationContainer {...issueChat(asked, draft)} />,
    );
    await user.click(await screen.findByTestId('chat-answer-primary'));
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.applyDraft',
      params: { messageId: 'm1' },
    });
  });

  it('discards a plain answer as an undoable delete', async () => {
    const { user, bridge } = renderApp(
      <ConversationContainer {...issueChat(asked, MockMessage())} />,
    );
    await user.click(await screen.findByTestId('chat-answer-discard'));
    expect(bridge.calls).toContainEqual({
      kind: 'mutation',
      name: 'messageDelete',
      params: { id: 'm1' },
    });
  });

  it('edits an answer in place and saves it', async () => {
    const { user, bridge } = renderApp(
      <ConversationContainer {...issueChat(asked, MockMessage())} />,
    );
    await user.click(await screen.findByTestId('chat-answer-edit'));
    expect(screen.queryByTestId('chat-answer-edit')).toBeNull();
    await user.click(await screen.findByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(bridge.calls).toContainEqual(
        expect.objectContaining({ name: 'messageDraftEdit' }),
      ),
    );
  });

  it('shows a failure in red with Retry', async () => {
    const failed = MockMessage({ error: 'Timed out' });
    renderApp(<ConversationContainer {...issueChat(asked, failed)} />);
    expect(await screen.findByTestId('conversation-error')).toHaveTextContent(
      'Timed out',
    );
    expect(screen.queryByTestId('chat-answer')).toBeNull();
  });

  it('shows the turn in progress, with Stop', async () => {
    const bridge = globalThis.fakeBridge;
    bridge.setStore('assistant.turns', {
      t1: MockTurn({ steps: ['Reading the issue'] }),
    });
    const { user } = renderApp(<ConversationContainer {...issueChat(asked)} />);
    expect(await screen.findByTestId('chat-answer')).toHaveTextContent(
      'Reading the issue',
    );
    await user.click(screen.getByTestId('chat-answer-stop'));
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.stop',
      params: { conversationId: 'c1' },
    });
  });

  it('offers Continue after a stopped turn', async () => {
    const bridge = globalThis.fakeBridge;
    bridge.setStore('assistant.turns', {
      t1: MockTurn({
        state: 'cancelled',
        endedAt: asked.createdAt + 1,
      }),
    });
    const { user } = renderApp(<ConversationContainer {...issueChat(asked)} />);
    const stopped = await screen.findByTestId('conversation-stopped');
    await user.click(stopped.querySelector('button')!);
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.send',
      params: { conversationId: 'c1', text: 'Why?' },
    });
  });
});

describe('the ask box', () => {
  it('warms the model up, with Ask off until something’s written', () => {
    const { bridge } = renderApp(
      <ConversationComposerContainer detail={null} />,
    );
    expect(screen.getByTestId('conversation-composer-ask')).toBeDisabled();
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({ name: 'assistant.warmUp' }),
    );
    expect(screen.queryByTestId('conversation-composer-hint')).toBeNull();
  });

  it('offers recipes, people and issues from its `/`', async () => {
    const { user } = renderApp(
      <>
        <ConversationComposerContainer
          {...issueChat(asked)}
          recipes={[{ label: 'Release notes', run: () => undefined }]}
        />
        <MenuHostContainer />
      </>,
    );
    await user.click(screen.getByTestId('composer-add'));
    for (const name of ['Recipes', 'People', 'Issues'])
      expect(await screen.findByText(name)).toBeInTheDocument();
  });

  it('turns Ask into Stop while its chat’s turn runs', () => {
    globalThis.fakeBridge.setStore('assistant.turns', { t1: MockTurn() });
    renderApp(<ConversationComposerContainer {...issueChat(asked)} />);
    expect(
      screen.getByTestId('conversation-composer-stop'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('conversation-composer-ask')).toBeNull();
  });

  it('names the outside app Ask goes to', () => {
    globalThis.fakeBridge.setPreferences({
      assistant,
      composerSendTo: 'claude-code',
    } as never);
    renderApp(<ConversationComposerContainer {...issueChat(asked)} />);
    expect(screen.getByTestId('conversation-composer-ask')).toHaveTextContent(
      /^Ask .+/,
    );
  });

  it('opens where Ask sends from its ⌄', async () => {
    const { user } = renderApp(
      <>
        <ConversationComposerContainer {...issueChat(asked)} />
        <MenuHostContainer />
      </>,
    );
    await user.click(screen.getByTestId('conversation-composer-send-to'));
    expect(await screen.findByText('Relay Assistant')).toBeInTheDocument();
  });
});

describe('which issue a turn is for', () => {
  const asking = (targetQuestion: object) =>
    MockMessage({
      id: 'q',
      role: 'system',
      text: 'Which issue is this for?',
      targetQuestion: { candidates: ['PAY-12', 'PAY-14'], ...targetQuestion },
    });

  const shown = (targetQuestion: object) => {
    const detail = MockDetail([asked, asking(targetQuestion)], { id: 'c1' });
    globalThis.fakeBridge.answer('conversation', detail);
    return renderApp(<ConversationContainer detail={detail} />);
  };

  it('asks with a button per tag, and answers through main', async () => {
    const { user, bridge } = shown({});
    expect(await screen.findByTestId('target-question')).toHaveTextContent(
      'Which issue is this for?',
    );
    const picks = screen.getAllByTestId('target-question-pick');
    expect(picks.map((pick) => pick.textContent)).toEqual(['PAY-12', 'PAY-14']);
    await user.click(picks[1]);
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.answerTargetQuestion',
      params: { messageId: 'q', key: 'PAY-14' },
    });
  });

  it('says the pick once answered, with Change', async () => {
    const { user, bridge } = shown({ answer: 'PAY-12' });
    expect(
      await screen.findByTestId('target-question-answered'),
    ).toHaveTextContent('For PAY-12');
    await user.click(screen.getByTestId('target-question-answered-action'));
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'assistant.changeTargetAnswer',
      params: { messageId: 'q' },
    });
  });
});
