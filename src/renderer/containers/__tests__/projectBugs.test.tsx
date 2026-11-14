import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bugRange,
  type BounceBacks,
  type BugHotspots,
  type BugRangeKind,
} from '../../../shared/bug-evidence';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { ProjectBugsContainer } from '../ProjectBugsContainer';

const NOW = Date.parse('2026-11-14T10:00:00Z');
const RELEASE = { name: '4.1.0', at: NOW - 40 * 86_400_000 };

const hotspots = ({ range }: { range?: BugRangeKind }): BugHotspots => ({
  range: bugRange(range ?? '90d', NOW, RELEASE),
  lastRelease: '4.1.0',
  files: [
    {
      repo: 'northwind',
      path: 'src/orders/rounding.ts',
      bugs: ['NW-250', 'NW-251', 'NW-252'],
      commits: ['c3', 'c2', 'c1'],
      evidence: { text: '3 bugs, 3 commits', keys: [], files: [] },
    },
  ],
  components:
    range === 'release'
      ? []
      : [
          {
            name: 'Orders',
            created: 3,
            reopened: 1,
            evidence: { text: '3 bugs, 1 reopened', keys: [] },
          },
        ],
});

const bounces = ({ range }: { range?: BugRangeKind }): BounceBacks => ({
  range: bugRange(range ?? '90d', NOW, RELEASE),
  lastRelease: '4.1.0',
  issues: [
    {
      key: 'NW-251',
      summary: 'Rounding on refunds',
      type: 'Bug',
      status: { name: 'In Progress', category: 'indeterminate' },
      reopened: 1,
      pairs: [],
      lastAt: NOW,
      evidence: { text: 'Reopened 1×', keys: ['NW-251'] },
    },
  ],
});

const ran = vi.fn();
beforeEach(() => ran.mockReset());

function Window() {
  useCommandHandler('knowledge.openFile', (params) =>
    ran('knowledge.openFile', params),
  );
  return null;
}

const list = {
  selection: new Set<string>(),
  onSelectionChange: () => undefined,
  collapsed: [],
  onCollapsedChange: () => undefined,
  onActivate: () => undefined,
};

function view() {
  globalThis.fakeBridge.answer('bugHotspots', hotspots as never);
  globalThis.fakeBridge.answer('bounceBacks', bounces as never);
  globalThis.fakeBridge.answer('issueList', []);
  renderApp(
    <>
      <ProjectBugsContainer projectKey="NW" list={list} />
      <Window />
    </>,
  );
  return screen.findByTestId('project-bugs');
}

describe('a project’s Bugs view', () => {
  it('counts where bug fixes land and bugs by component', async () => {
    const root = await view();
    const files = within(root).getByTestId('bug-hotspots');
    await waitFor(() =>
      expect(files).toHaveTextContent('src/orders/rounding.ts3'),
    );
    expect(files).toHaveTextContent('last 90 days');
    expect(within(root).getByTestId('bugs-by-component')).toHaveTextContent(
      'Orders3 · 1 reopened',
    );
  });

  it('opens what changed a file from its bar', async () => {
    const root = await view();
    fireEvent.click(await within(root).findByTestId('bug-bar-open'));
    await waitFor(() =>
      expect(ran).toHaveBeenCalledWith('knowledge.openFile', {
        repo: 'northwind',
        path: 'src/orders/rounding.ts',
      }),
    );
  });

  it('lists bounce-backs as issue rows, with what they did', async () => {
    const root = await view();
    const row = await within(root).findByTestId('issue-row');
    expect(row).toHaveAttribute('data-issue-key', 'NW-251');
    expect(within(row).getByTestId('issue-row-tag')).toHaveTextContent(
      'Reopened 1×',
    );
  });

  it('counts since the last release once picked', async () => {
    const root = await view();
    const range = within(root).getByTestId('bugs-range');
    await waitFor(() => expect(range).toHaveTextContent('Since 4.1.0'));
    fireEvent.click(within(range).getByTestId('bugs-range-release'));
    await waitFor(() =>
      expect(within(root).getByTestId('bug-hotspots')).toHaveTextContent(
        'since 4.1.0',
      ),
    );
    expect(within(root).getByTestId('bugs-by-component')).toHaveTextContent(
      'No bug was created.',
    );
  });
});
