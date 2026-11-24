import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../../test/render';
import { IssueInspectorContainer } from '../IssueInspectorContainer';
import { SidePanelSwitchContainer } from '../SidePanelSwitchContainer';

function panel(lookup: () => unknown) {
  const bridge = globalThis.fakeBridge;
  bridge.answer('issueDetails', null as never);
  bridge.onCommand('issues.refresh', lookup);
  return renderApp(
    <SidePanelSwitchContainer
      firstLabel="Issue"
      details={(sideSwitch) => (
        <IssueInspectorContainer issueKey="PAY-404" sideSwitch={sideSwitch} />
      )}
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
    // The switch's header stays, as the issue page's breadcrumb does.
    expect(screen.getByTestId('side-panel-switch')).toBeTruthy();
  });

  it('gives a failed read’s reason', async () => {
    panel(() => Promise.reject(new Error('You’re offline.')));
    expect(await screen.findByText('You’re offline.')).toBeTruthy();
    expect(screen.getByText('Couldn’t load PAY-404')).toBeTruthy();
  });
});
