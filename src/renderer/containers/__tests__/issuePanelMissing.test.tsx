import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../../test/render';
import { IssueInspectorContainer } from '../IssueInspectorContainer';
import { PeekCrumbPresenter } from '../../presenters/PeekCrumbPresenter';

function panel(lookup: () => unknown) {
  const bridge = globalThis.fakeBridge;
  bridge.answer('issueDetails', null as never);
  bridge.onCommand('issues.refresh', lookup);
  // A peek over a release's rail: its way back heads the panel.
  return renderApp(
    <IssueInspectorContainer
      issueKey="PAY-404"
      crumb={
        <PeekCrumbPresenter
          page="Release 4.2"
          issueLabel="PAY-404"
          onBack={() => undefined}
        />
      }
    />,
  );
}

describe('an issue panel whose issue isn’t stored', () => {
  it('looks it up in Jira and says why it isn’t there, under its header', async () => {
    const { bridge } = panel(() => false);
    expect(
      await screen.findByText(
        'Jira didn’t return it: it may have moved, or you can’t see it.',
      ),
    ).toBeTruthy();
    expect(
      bridge.calls.some(
        (call) => call.kind === 'command' && call.name === 'issues.refresh',
      ),
    ).toBe(true);
    // The peek's way back stays, as the issue page's breadcrumb does.
    expect(screen.getByTestId('peek-crumb')).toBeTruthy();
  });

  it('gives a failed read’s reason', async () => {
    panel(() => Promise.reject(new Error('You’re offline.')));
    expect(await screen.findByText('You’re offline.')).toBeTruthy();
    expect(screen.getByText('Couldn’t load PAY-404')).toBeTruthy();
  });
});
