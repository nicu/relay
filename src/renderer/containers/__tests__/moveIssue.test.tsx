import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../../../test/render';
import { MoveIssueContainer } from '../MoveIssueContainer';

// The move dialog showing what `issue.move` returned: here a move to QA
// whose commits changed no test (docs/plans/product-knowledge.md › 10).

const QA = { id: 's9', name: 'QA', category: 'indeterminate' as const };
const NO_TESTS = {
  commits: 4,
  patterns: ['*.test.*', 'e2e/'],
  evidence: {
    text: 'Its 4 commits changed no test files (*.test.*, e2e/).',
    keys: ['NW-238'],
  },
};

const moves = () =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === 'issue.move',
  );

beforeEach(() => {
  globalThis.fakeBridge.answer('issueDetails', null);
});

describe('moving to testing with no test changes', () => {
  it('says so, and Move anyway makes the move', async () => {
    const closed = vi.fn();
    renderApp(
      <MoveIssueContainer
        request={{
          key: 'NW-238',
          statusId: 's9',
          prepared: {
            to: QA,
            asks: { fields: [], worklog: null, noTests: NO_TESTS },
          },
        }}
        onClose={closed}
      />,
    );
    expect(await screen.findByTestId('move-issue-no-tests')).toHaveTextContent(
      NO_TESTS.evidence.text,
    );
    const submit = screen.getByTestId('move-issue-submit');
    expect(submit).toHaveTextContent('Move anyway');
    fireEvent.click(submit);
    await waitFor(() => expect(moves()).toHaveLength(1));
    expect(moves()[0].params).toEqual({
      key: 'NW-238',
      statusId: 's9',
      fields: [],
      checked: true,
      approves: undefined,
      withoutTests: true,
    });
    expect(closed).toHaveBeenCalled();
  });
});
