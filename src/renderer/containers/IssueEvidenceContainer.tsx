import { useMemo } from 'react';
import type { RelatedIssue } from '../../shared/data/models';
import { plural } from '../../shared/format';
import { qaComment } from '../../shared/knowledge/evidence';
import { useIssueField } from '../data/useIssueDetails';
import { useKnowledgeIssueEvidence } from '../data/useKnowledge';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import {
  ClosedWorkPresenter,
  PossibleRegressionPresenter,
} from '../presenters/IssueEvidencePresenter';
import { RelatedRowPresenter } from '../presenters/IssueRailPresenter';
import type { MenuPoint } from '../primitives';
import {
  evidenceView,
  isForIssue,
  type ClosedWorkRow,
} from '../view-models/evidence';
import { RailListContainer } from './RailListContainer';

/**
 * Evidence on an issue's code (docs/plans/product-knowledge.md › 10), in
 * its rail, or the issue panel's (`panel`): a possible regression (the
 * strongest not linked yet: Link as "is caused by", else Relates, or Not
 * related), then the closed work its commits may affect (Copy retest list,
 * Comment for QA…, which drafts it in the comment box). Nothing on weak
 * evidence. Each action is a command (⌘K, its shortcut) on the issue shown.
 */
export function IssueEvidenceContainer({
  issueKey,
  related,
  panel,
}: {
  issueKey: string;
  /** Linked work: a regression linked already isn't suggested. */
  related: readonly RelatedIssue[];
  panel?: boolean;
}) {
  const evidence = useKnowledgeIssueEvidence(issueKey);
  const linkTypes = useIssueField(issueKey, (fields) => fields?.linkTypes);
  const now = useNow();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const view = useMemo(
    () =>
      evidenceView(evidence.data, {
        linked: new Set(related.map((one) => one.key)),
        linkTypes: linkTypes.data ?? [],
        now,
      }),
    [evidence.data, related, linkTypes.data, now],
  );
  const { regression, closedWork } = view;
  const work = evidence.data?.closedWork;

  const link = () =>
    regression &&
    void runCommand('evidence.linkRegression', {
      key: issueKey,
      cause: regression.causeKey,
    });
  const dismiss = () =>
    regression &&
    void runCommand('evidence.dismissRegression', {
      key: issueKey,
      cause: regression.causeKey,
    });
  const copy = () =>
    void runCommand('evidence.copyRetestList', { key: issueKey }).then(
      (copied) =>
        copied &&
        void runCommand('app.toast', {
          message: `Copied ${plural(copied.count, 'issue')} to retest`,
        }),
    );
  const comment = () =>
    work &&
    void runCommand('issue.comment', {
      key: issueKey,
      text: qaComment(issueKey, work),
    });

  useCommandHandler(
    'issue.linkRegression',
    (params) => isForIssue(issueKey, params) && link(),
    !!regression,
  );
  useCommandHandler(
    'issue.dismissRegression',
    (params) => isForIssue(issueKey, params) && dismiss(),
    !!regression,
  );
  useCommandHandler(
    'issue.copyRetestList',
    (params) => isForIssue(issueKey, params) && copy(),
    !!closedWork,
  );
  useCommandHandler(
    'issue.commentForQa',
    (params) => isForIssue(issueKey, params) && comment(),
    !!closedWork,
  );

  const menu = (key: string, at: MenuPoint | undefined, actions: MenuEntry[]) =>
    void openMenu(
      issueMenu(key, entriesFor(key, { localKeys: false }), {
        fields: fieldEntries(key),
        actions,
      }),
      at,
    );
  const open = (key: string) => void runCommand('issue.open', { key });

  return (
    <>
      {regression && (
        <PossibleRegressionPresenter
          panel={panel}
          text={regression.text}
          linkLabel={regression.linkLabel}
          onLink={link}
          onDismiss={dismiss}
          row={
            <RailListContainer
              items={[regression]}
              getKey={(one) => one.causeKey}
              getLabel={(one) => one.row.summary}
              label="Possible regression"
              renderItem={(one, state) => (
                <RelatedRowPresenter item={one.row} focused={state.focused} />
              )}
              onOpen={(one) => open(one.causeKey)}
              onMenu={(one, at) =>
                menu(one.causeKey, at, [
                  { label: regression.linkLabel, run: link },
                  { label: 'Not related', run: dismiss },
                ])
              }
            />
          }
        />
      )}
      {closedWork && (
        <ClosedWorkPresenter
          panel={panel}
          count={closedWork.rows.length}
          commits={closedWork.commits}
          onCopy={copy}
          onComment={comment}
          list={
            <RailListContainer<ClosedWorkRow>
              items={closedWork.rows}
              getKey={(row) => row.key}
              getLabel={(row) => row.view.summary}
              label="May affect closed work"
              renderItem={(row, state) => (
                <RelatedRowPresenter item={row.view} focused={state.focused} />
              )}
              onOpen={(row) => open(row.key)}
              onMenu={(row, at) => menu(row.key, at, [])}
            />
          }
        />
      )}
    </>
  );
}
