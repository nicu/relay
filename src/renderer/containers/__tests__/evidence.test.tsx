import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RelatedIssue } from '../../../shared/data/models';
import type { IssueEvidence } from '../../../shared/knowledge/evidence';
import { renderApp } from '../../../test/render';
import { runCommand, useCommandHandler } from '../../hooks/useCommands';
import { IssueEvidenceContainer } from '../IssueEvidenceContainer';
import { MenuHostContainer } from '../MenuHostContainer';

// Evidence on an issue's code (docs/plans/product-knowledge.md › 10) in the
// rail: a possible regression, the closed work it may affect, and the
// commands that act on them, on the issue shown.

beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const ref = (key: string, summary: string) => ({
  key,
  summary,
  type: 'Story',
  status: 'Done',
  category: 'done' as const,
});

const EVIDENCE: IssueEvidence = {
  key: 'NW-238',
  regressions: [
    {
      cause: ref('NW-212', 'Tidy refund ledger rounding'),
      components: ['Ledger'],
      files: ['refunds/round.ts'],
      shipped: { at: 1, release: '2.4.0' },
      days: 1,
      evidence: {
        text: 'Same component (Ledger) and files: NW-212 changed refunds/round.ts. Shipped in 2.4.0 on 2026-11-09; NW-238 was created 1 day later.',
        keys: ['NW-212', 'NW-238'],
      },
    },
  ],
  closedWork: {
    commits: ['4c9a1e0'],
    issues: [
      {
        issue: ref('NW-212', 'Tidy refund ledger rounding'),
        files: ['refunds/round.ts'],
        at: Date.now() - 3 * 86_400_000,
        evidence: { text: '…' },
      },
      {
        issue: ref('NW-188', 'Partial refunds time out'),
        files: ['refunds/ledger.ts'],
        at: Date.now() - 12 * 86_400_000,
        evidence: { text: '…' },
      },
    ],
  },
  tests: { commits: 1, files: 2, testFiles: [] },
};

const commented = vi.fn();
const opened = vi.fn();

function Window({ related = [] }: { related?: RelatedIssue[] }) {
  useCommandHandler('issue.comment', (params) => commented(params));
  useCommandHandler('issue.open', ({ key }) => opened(key));
  return (
    <>
      <IssueEvidenceContainer issueKey="NW-238" related={related} />
      <MenuHostContainer />
    </>
  );
}

const ran = (name: string) =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === name,
  );

beforeEach(() => {
  commented.mockReset();
  opened.mockReset();
  const bridge = globalThis.fakeBridge;
  bridge.answer('knowledgeIssueEvidence', EVIDENCE);
  bridge.answer('issueFields', { linkTypes: [] } as never);
  bridge.onCommand('evidence.copyRetestList', () => ({ count: 2 }));
});

describe('a possible regression', () => {
  it('shows the closed issue and why; Link and Not related name it', async () => {
    renderApp(<Window />);
    const section = await screen.findByTestId('issue-regression');
    expect(within(section).getByTestId('related-row')).toHaveAttribute(
      'data-issue-key',
      'NW-212',
    );
    expect(
      within(section).getByTestId('issue-regression-evidence-text'),
    ).toHaveTextContent('Same component (Ledger) and files');
    const link = within(section).getByTestId('issue-regression-link');
    expect(link).toHaveTextContent('Link: relates to');

    fireEvent.click(link);
    fireEvent.click(within(section).getByTestId('issue-regression-dismiss'));
    await waitFor(() =>
      expect(ran('evidence.dismissRegression')).toHaveLength(1),
    );
    expect(ran('evidence.linkRegression')[0].params).toEqual({
      key: 'NW-238',
      cause: 'NW-212',
    });
    expect(ran('evidence.dismissRegression')[0].params).toEqual({
      key: 'NW-238',
      cause: 'NW-212',
    });
  });

  it('isn’t suggested once linked', async () => {
    renderApp(
      <Window
        related={[
          {
            key: 'NW-212',
            summary: 'Tidy refund ledger rounding',
            status: { id: '3', name: 'Done', category: 'done' },
            relation: 'Relates to',
          },
        ]}
      />,
    );
    await screen.findByTestId('issue-closed-work');
    expect(screen.queryByTestId('issue-regression')).toBeNull();
  });

  it('⌘K and its shortcut act on the issue shown', async () => {
    renderApp(<Window />);
    await screen.findByTestId('issue-regression');
    await act(() => runCommand('issue.linkRegression', undefined));
    await act(() => runCommand('issue.dismissRegression', { key: 'NW-238' }));
    // Another issue's: not this one's to run.
    await act(() => runCommand('issue.dismissRegression', { key: 'NW-1' }));
    expect(ran('evidence.linkRegression')).toHaveLength(1);
    expect(ran('evidence.dismissRegression')).toHaveLength(1);
  });
});

describe('closed work it may affect', () => {
  it('lists the closed issues newest first; copies them and drafts a comment for QA', async () => {
    renderApp(<Window />);
    const section = await screen.findByTestId('issue-closed-work');
    expect(
      within(section)
        .getAllByTestId('related-row')
        .map((row) => row.dataset.issueKey),
    ).toEqual(['NW-212', 'NW-188']);
    expect(
      within(section).getByTestId('issue-closed-work-hint'),
    ).toHaveTextContent('same files as its commit 4c9a1e0, newest first');

    fireEvent.click(within(section).getByTestId('issue-closed-work-copy'));
    await waitFor(() => expect(ran('app.toast')).toHaveLength(1));
    expect(ran('evidence.copyRetestList')[0].params).toEqual({
      key: 'NW-238',
    });
    expect(ran('app.toast')[0].params).toEqual({
      message: 'Copied 2 issues to retest',
    });

    fireEvent.click(within(section).getByTestId('issue-closed-work-comment'));
    expect(commented).toHaveBeenCalledWith({
      key: 'NW-238',
      text: expect.stringContaining(
        '- NW-188 Partial refunds time out (refunds/ledger.ts)',
      ),
    });
  });

  it('shows nothing without evidence', async () => {
    globalThis.fakeBridge.answer('knowledgeIssueEvidence', {
      ...EVIDENCE,
      regressions: [],
      closedWork: { commits: ['4c9a1e0'], issues: [] },
    });
    const { container } = renderApp(<Window />);
    await act(async () => undefined);
    expect(container.querySelector('[data-testid^="issue-"]')).toBeNull();
  });
});
