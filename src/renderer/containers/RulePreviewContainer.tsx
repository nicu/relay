import { useEffect, useState } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { RecentMatch } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { formatAge } from '../../shared/format';
import { useRulePreview } from '../data/useRulePreview';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { RelatedRowPresenter } from '../presenters/IssueRailPresenter';
import { RulePreviewPresenter } from '../presenters/RulePreviewPresenter';
import { verdictView } from '../view/ruleOutcomes';
import { RailListContainer } from './RailListContainer';
import { RuleTestContainer } from './RuleTestContainer';

/** How a match of the last 30 days compares with Inbox today. */
const CHANGE_MARK: Record<RecentMatch['change'], string | undefined> = {
  comes_in: 'would come in',
  leaves: 'leaves',
  same: undefined,
};

// The previews mounted in this window, newest last: `rules.test` opens the
// newest one's dialog (Rule from an event's over the Rules page's editor).
const mounted: symbol[] = [];

/**
 * The editor's Preview (docs/rules.md › Preview), for `draft` in its place
 * in the list: a saved rule's edits in its own, a new rule at the top. It
 * handles `rules.test`, the Test a change… dialog with this draft.
 */
export function RulePreviewContainer({
  draft,
  all,
}: {
  draft: Rule;
  all: RuleEntry[];
}) {
  const replaces = all.some((entry) => entry.rule.id === draft.id)
    ? draft.id
    : undefined;
  const preview = useRulePreview(draft, replaces);
  const phase = useLoaderVisible(preview.status === 'loading');
  const now = useNow();
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const [testing, setTesting] = useState(false);
  const [self] = useState(() => Symbol('rule preview'));
  useEffect(() => {
    mounted.push(self);
    return () => {
      mounted.splice(mounted.indexOf(self), 1);
    };
  }, [self]);
  useCommandHandler('rules.test', () => {
    if (mounted.at(-1) === self) setTesting(true);
  });

  const data = preview.data;
  const examples = (data?.examples ?? []).map((example, index) => ({
    verdict: verdictView(example, `${example.kind}:${index}`),
    keyLink:
      example.issueKey && !example.madeUp
        ? linkFor(example.issueKey)
        : undefined,
  }));
  const recent = data?.recent.rows ?? [];

  return (
    <>
      <RulePreviewPresenter
        loading={phase === 'loader'}
        error={preview.error}
        examples={examples}
        recentCount={data?.recent.total}
        recent={
          <RailListContainer<RecentMatch>
            items={recent}
            getKey={(match) => `${match.issueKey}:${match.eventId ?? match.at}`}
            getLabel={(match) => `${match.issueKey} ${match.text}`}
            label="Last 30 days"
            renderItem={(match, state) => (
              <RelatedRowPresenter
                item={{
                  key: match.issueKey,
                  summary: match.text,
                  relation:
                    CHANGE_MARK[match.change] ?? formatAge(match.at, now),
                }}
                focused={state.focused}
              />
            )}
            onOpen={(match) =>
              void runCommand('issue.open', { key: match.issueKey })
            }
            onMenu={(match, at) =>
              void openMenu(
                issueMenu(
                  match.issueKey,
                  entriesFor(match.issueKey, { localKeys: false }),
                  { fields: fieldEntries(match.issueKey) },
                ),
                at,
              )
            }
          />
        }
        onTest={() => void runCommand('rules.test', undefined)}
      />
      {testing && (
        <RuleTestContainer
          draft={draft}
          replaces={replaces}
          all={all}
          examples={data?.examples ?? []}
          onClose={() => setTesting(false)}
        />
      )}
    </>
  );
}
