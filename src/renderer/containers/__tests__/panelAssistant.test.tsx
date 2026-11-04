import { screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { MockIssueDetails } from '../../../test/mocks/issue-models.mock';
import { MockIssue } from '../../../test/mocks/models.mock';
import { MockRuleEntry } from '../../../test/mocks/rules.mock';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { IssueInspectorContainer } from '../IssueInspectorContainer';
import { RuleEditorPanelContainer } from '../RuleEditorPanelContainer';

const setUp = () =>
  globalThis.fakeBridge.setPreferences({
    assistant: {
      ...DEFAULT_PREFERENCES.assistant,
      provider: 'anthropic',
      model: 'claude-test',
    },
  });

/** The panel, with what `assistant.chatAbout` is asked recorded. */
function WithChat({
  onChatAbout,
  children,
}: {
  onChatAbout: (params: { key: string | null }) => void;
  children: ReactNode;
}) {
  useCommandHandler('assistant.chatAbout', onChatAbout);
  return <>{children}</>;
}

const rule = MockRule({
  id: 'rule-1',
  name: 'Mute QA',
  when: { kind: 'change' },
  event: { match: 'all', conditions: [] },
  if: { match: 'all', conditions: [] },
  then: [{ do: 'hide' }],
});

beforeEach(() => {
  const bridge = globalThis.fakeBridge;
  bridge.answer(
    'issueDetails',
    MockIssueDetails({
      issue: MockIssue({ key: 'PAY-12', summary: 'Checkout' }),
    }) as never,
  );
  bridge.answer('projectStatuses', []);
  bridge.answer('recipes', []);
});

describe('✦ Ask the Assistant in a side panel', () => {
  it('asks about the issue an issue panel shows', async () => {
    setUp();
    const onChatAbout = vi.fn();
    const { user } = renderApp(
      <WithChat onChatAbout={onChatAbout}>
        <IssueInspectorContainer issueKey="PAY-12" />
      </WithChat>,
    );
    await user.click(await screen.findByTestId('panel-assistant'));
    expect(onChatAbout).toHaveBeenCalledWith({ key: 'PAY-12' });
  });

  it('gives a panel without a toolbar one, asking about its rule', async () => {
    setUp();
    const onChatAbout = vi.fn();
    const { user } = renderApp(
      <WithChat onChatAbout={onChatAbout}>
        <RuleEditorPanelContainer
          entry={MockRuleEntry({ rule })}
          all={[MockRuleEntry({ rule })]}
          focusEditor={0}
          sideSwitch={null}
        />
      </WithChat>,
    );
    const toolbar = await screen.findByTestId('panel-toolbar');
    await user.click(screen.getByTestId('panel-assistant'));
    expect(toolbar).toContainElement(screen.getByTestId('panel-assistant'));
    expect(onChatAbout).toHaveBeenCalledWith({ key: 'rule:rule-1' });
  });

  it('is not there until a model is set up', async () => {
    globalThis.fakeBridge.setPreferences({});
    renderApp(<IssueInspectorContainer issueKey="PAY-12" />);
    expect(await screen.findByTestId('inbox-detail-header')).toBeVisible();
    expect(screen.queryByTestId('panel-assistant')).toBeNull();
  });
});
