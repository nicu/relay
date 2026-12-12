import { useMemo } from 'react';
import type { SaveImpact } from '../../shared/rules/check';
import { groupKey } from '../../shared/tree';
import { useIssuesDetails } from '../data/useAssistantContext';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import { CheckboxBox } from '../primitives';
import type { RelatedView } from '../view-models/issueRail';
import { relatedView } from '../view-models/issueRow';
import { RailListContainer } from './RailListContainer';

type ImpactRow =
  | { kind: 'group'; title: string; count: number; keys: string[] }
  | { kind: 'issue'; group: string; view: RelatedView };

/** Rows shown before the list scrolls: a dialog has room for more than a rail. */
const DIALOG_ROWS = 12;

/**
 * The issues a rules change moves in or out of Inbox (Re-check Inbox), as
 * rails draw issues: under Come in and Leave, each its status, type and
 * key, and title, ticked to move. A click (or ↵) on one ticks it or not;
 * on a group's name, all of it or none (its box shows some as a dash).
 * `skip`: those left as they are. Its menu is the issue's own (Open).
 */
export function SaveImpactListContainer({
  impact,
  skip,
  onSkip,
}: {
  impact: SaveImpact;
  skip: readonly string[];
  onSkip: (skip: string[]) => void;
}) {
  const keys = useMemo(
    () => [...impact.comesInKeys, ...impact.leavesKeys],
    [impact],
  );
  const details = useIssuesDetails(keys);
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  // One the app doesn't hold is its key alone.
  const view = (key: string): RelatedView => {
    const issue = details.get(key)?.issue;
    return issue ? relatedView(issue) : { key, summary: '' };
  };
  const group = (title: string, of: string[]): ImpactRow[] =>
    of.length === 0
      ? []
      : [
          { kind: 'group', title, count: of.length, keys: of },
          ...of.map((key) => ({
            kind: 'issue' as const,
            group: title,
            view: view(key),
          })),
        ];
  const rows = [
    ...group('Come in', impact.comesInKeys),
    ...group('Leave', impact.leavesKeys),
  ];

  return (
    <RailListContainer<ImpactRow>
      items={rows}
      getKey={(row) =>
        row.kind === 'group'
          ? groupKey(row.title)
          : `${row.group}:${row.view.key}`
      }
      getLabel={(row) => (row.kind === 'group' ? row.title : row.view.key)}
      label="Issues it moves"
      maxRows={DIALOG_ROWS}
      renderItem={(row, state) => {
        if (row.kind === 'issue')
          return (
            <RelatedRowPresenter
              item={row.view}
              focused={state.focused}
              ticked={!skip.includes(row.view.key)}
            />
          );
        const left = row.keys.filter((key) => skip.includes(key)).length;
        return (
          <GroupHeaderPresenter
            variant="rail"
            testId={{ id: 'save-impact-group', 'data-group': row.title }}
            lead={
              <CheckboxBox
                checked={left === 0}
                mixed={left > 0 && left < row.keys.length}
              />
            }
            title={row.title}
            count={row.count}
          />
        );
      }}
      onOpen={(row) => {
        if (row.kind === 'issue') {
          const key = row.view.key;
          onSkip(
            skip.includes(key)
              ? skip.filter((one) => one !== key)
              : [...skip, key],
          );
          return;
        }
        // A group: all of it ticked, unless it all is already.
        const allIn = row.keys.every((key) => !skip.includes(key));
        onSkip(
          allIn
            ? [...new Set([...skip, ...row.keys])]
            : skip.filter((key) => !row.keys.includes(key)),
        );
      }}
      onMenu={(row, at) => {
        if (row.kind !== 'issue') return;
        const { key } = row.view;
        void openMenu(
          issueMenu(key, entriesFor(key, { localKeys: false }), {
            fields: fieldEntries(key),
          }),
          at,
        );
      }}
    />
  );
}
