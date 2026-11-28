import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../../test/render';
import { runCommand } from '../../hooks/useCommands';
import type { IssuePanel } from '../../hooks/useIssuePanel';
import { IssueTitleContainer } from '../IssueTitleContainer';

const summary = 'Checkout fails on retry';

function title() {
  const panel = {
    data: { pendingFields: { fields: {} } },
    issue: { summary },
  } as unknown as Pick<IssuePanel, 'data' | 'issue'>;
  return renderApp(<IssueTitleContainer issueKey="PAY-1" panel={panel} page />);
}

function expectCaretAtEnd() {
  const input = screen.getByTestId<HTMLTextAreaElement>('issue-title-input');
  expect(document.activeElement).toBe(input);
  expect(input.selectionStart).toBe(summary.length);
  expect(input.selectionEnd).toBe(summary.length);
}

describe('editing an issue’s title', () => {
  it('starts with the caret after the text, when clicked', async () => {
    const { user } = title();
    await user.click(screen.getByTestId('issue-title'));
    expectCaretAtEnd();
  });

  it('starts with the caret after the text, from issues.rename', async () => {
    title();
    await act(() => runCommand('issues.rename', { key: 'PAY-1' }));
    expectCaretAtEnd();
  });
});
