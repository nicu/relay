import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Decision } from '../../../shared/decisions';
import { MockPerson } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { DecisionDialogContainer } from '../DecisionDialogContainer';
import { EpicDecisionsContainer } from '../EpicDecisionsContainer';
import { MenuHostContainer } from '../MenuHostContainer';

beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const DECIDED = new Date(2026, 10, 3, 14).getTime();
const ana = MockPerson({ id: 'ana', name: 'Ana Pop' });

const DECISIONS: Decision[] = [
  {
    id: 'decision-1',
    epicKey: 'NW-100',
    text: 'Suppliers upload price lists as CSV only.',
    decidedAt: DECIDED,
    decidedBy: ana,
    source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
    createdAt: DECIDED,
  },
];

const commands = (name: string) =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === name,
  );

/** Window commands the rail runs, as the window's handlers would get them. */
const ran = vi.fn();

beforeEach(() => ran.mockReset());

function Window() {
  useCommandHandler('decisions.record', (params) =>
    ran('decisions.record', params),
  );
  useCommandHandler('decisions.openEditor', (params) =>
    ran('decisions.openEditor', params),
  );
  useCommandHandler('issue.open', (params) => ran('issue.open', params));
  return <MenuHostContainer />;
}

function rail(decisions: Decision[]) {
  globalThis.fakeBridge.answer('decisions', decisions);
  renderApp(
    <>
      <EpicDecisionsContainer epicKey="NW-100" />
      <Window />
    </>,
  );
  return screen.findByTestId('issue-decisions');
}

describe('an epic’s Decisions', () => {
  it('with none, says how to record one, and + starts one', async () => {
    const root = await rail([]);
    expect(within(root).getByTestId('issue-decisions-hint')).toHaveTextContent(
      'Record as Decision',
    );
    fireEvent.click(
      within(root).getByTestId('issue-decisions-record-decision'),
    );
    await waitFor(() =>
      expect(ran).toHaveBeenCalledWith('decisions.record', { key: 'NW-100' }),
    );
  });

  it('shows each with who and when; a click opens where it was decided', async () => {
    const root = await rail(DECISIONS);
    const row = await within(root).findByTestId('decision-row');
    expect(row).toHaveTextContent('Suppliers upload price lists as CSV only.');
    expect(row).toHaveTextContent('Ana Pop');
    fireEvent.mouseDown(row);
    await waitFor(() =>
      expect(ran).toHaveBeenCalledWith('issue.open', { key: 'NW-12' }),
    );
  });

  it('edits and removes one from its menu', async () => {
    const root = await rail(DECISIONS);
    const row = await within(root).findByTestId('decision-row');
    fireEvent.contextMenu(row);
    fireEvent.click(
      await screen.findByTestId('menu-item-decisions-open-editor'),
    );
    await waitFor(() =>
      expect(ran).toHaveBeenCalledWith('decisions.openEditor', {
        epicKey: 'NW-100',
        id: 'decision-1',
      }),
    );
    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByTestId('menu-item-decisions-remove'));
    await waitFor(() =>
      expect(commands('decisions.remove')).toEqual([
        expect.objectContaining({ params: { id: 'decision-1' } }),
      ]),
    );
  });
});

describe('the decision dialog', () => {
  it('records the words as edited, with the comment’s who and where', async () => {
    renderApp(
      <DecisionDialogContainer
        request={{
          mode: 'add',
          draft: {
            epicKey: 'NW-100',
            text: 'We agreed: CSV only.',
            decidedAt: DECIDED,
            decidedBy: ana,
            source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
          },
        }}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByTestId('decision-about')).toHaveTextContent(
      'Decided by Ana Pop · Comment on NW-12',
    );
    fireEvent.change(screen.getByTestId('decision-text'), {
      target: { value: 'Suppliers upload CSV only.' },
    });
    fireEvent.click(screen.getByTestId('decision-save'));
    await waitFor(() =>
      expect(commands('decisions.add')).toEqual([
        expect.objectContaining({
          params: {
            epicKey: 'NW-100',
            text: 'Suppliers upload CSV only.',
            decidedAt: DECIDED,
            decidedBy: ana,
            source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
          },
        }),
      ]),
    );
  });
});
