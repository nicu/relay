import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Rule } from '../../../shared/rules/model';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import {
  MockProjectStatuses,
  MockRuleEntry,
  MockRulesData,
} from '../../../test/mocks/rules.mock';
import { MockSkill } from '../../../test/mocks/src/shared/skills.mock';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import { renderApp } from '../../../test/render';
import { SkillsPageContainer } from '../SkillsPageContainer';
import { RuleFormContainer } from '../RuleFormContainer';
import { RulesPageContainer } from '../RulesPageContainer';

const rule = (overrides: Partial<Rule> = {}) =>
  MockRule({
    id: 'rule-1',
    name: 'Mute QA',
    enabled: true,
    when: { kind: 'change' },
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: ['status'] }],
    },
    if: {
      match: 'all',
      conditions: [{ field: 'statusTo', op: 'is', value: [] }],
    },
    then: [{ do: 'hide' }],
    options: { stopOnMatch: false },
    ...overrides,
  });

/** The form over a draft, as the right panel holds one. */
function Form({ onChange }: { onChange: (rule: Rule) => void }) {
  const [draft, setDraft] = useState(rule());
  return (
    <RuleFormContainer
      rule={draft}
      all={[MockRuleEntry({ rule: draft })]}
      onChange={(next) => {
        setDraft(next);
        onChange(next);
      }}
    />
  );
}

beforeEach(() => {
  const status = MockIssueStatus({ id: '1', name: 'QA', category: 'new' });
  globalThis.fakeBridge.answer('projectStatuses', [
    MockProjectStatuses({ statuses: [status] }),
  ]);
  globalThis.fakeBridge.answer('skills', []);
  // jsdom has no top layer.
  HTMLElement.prototype.showPopover = vi.fn();
  HTMLElement.prototype.hidePopover = vi.fn();
});

it('picks a status in a condition’s popover', async () => {
  const onChange = vi.fn();
  const { user } = renderApp(<Form onChange={onChange} />);
  const [, statusRow] = await screen.findAllByTestId('rule-condition-row');
  await user.click(within(statusRow).getByTestId('rule-condition-row-value'));
  await user.click(await screen.findByText('QA'));
  await waitFor(() =>
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        if: expect.objectContaining({
          conditions: [
            expect.objectContaining({ value: [{ id: '1', name: 'QA' }] }),
          ],
        }),
      }),
    ),
  );
});

it('adds a condition, and drops an action', async () => {
  const onChange = vi.fn();
  const { user } = renderApp(<Form onChange={onChange} />);
  const sections = await screen.findAllByTestId('rule-editor-section');
  const onIssues = sections.find(
    (s) => s.getAttribute('data-title') === 'On issues where',
  );
  await user.click(within(onIssues!).getByTestId('rule-editor-section-add'));
  expect(onChange.mock.lastCall?.[0].if.conditions).toHaveLength(2);
  await user.click(screen.getByTestId('rule-action-row-remove'));
  expect(onChange.mock.lastCall?.[0].then).toEqual([]);
});

it('opens a Hide action’s settings', async () => {
  const { user } = renderApp(<Form onChange={vi.fn()} />);
  await user.click(await screen.findByTestId('rule-action-row-summary'));
  expect(
    await screen.findByTestId('rule-action-settings-note'),
  ).toHaveTextContent('Kept in the issue’s activity');
});

it('lists rules, and turns one off from its switch', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.answer(
    'rules',
    MockRulesData({ rules: [MockRuleEntry({ rule: rule() })], runs: [] }),
  );
  const { user } = renderApp(<RulesPageContainer />);
  await waitFor(() =>
    expect(screen.getByTestId('list-page-header-count')).toHaveTextContent('1'),
  );
  await user.click(await screen.findByTestId('rule-row-enabled'));
  await waitFor(() =>
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({ name: 'ruleToggle' }),
    ),
  );
});

it('lists skills by what they’re asked, a tag only where the answer goes somewhere', async () => {
  globalThis.fakeBridge.answer('skills', [
    MockSkill({
      name: 'Notes',
      target: { kind: 'note' },
      prompt: '**Summarise** the issue',
    }),
    MockSkill({ name: 'Reply', target: { kind: 'comment' }, prompt: '' }),
  ]);
  renderApp(<SkillsPageContainer />);
  const details = await screen.findAllByTestId('skill-row-detail');
  expect(details.map((d) => d.textContent)).toEqual([
    'Summarise the issue',
    'No instructions yet',
  ]);
  expect(screen.getAllByTestId('skill-row-target')).toHaveLength(1);
  expect(screen.getByTestId('skill-row-target').textContent).toMatch(/^→ /);
});
