import { CheckboxBox, RailItem, StatusIcon, SyncMark } from '../primitives';
import type { RelatedView } from '../view-models/issueRail';
import { IssueKeyPresenter } from './IssueKeyPresenter';

/** One related issue: status, type and key, summary, how it relates. */
export function RelatedRowPresenter({
  item,
  focused,
  fold,
  nested,
  ticked,
}: {
  item: RelatedView;
  focused?: boolean;
  /** In a tree: its chevron, or (`nested`) the slot where one goes. */
  fold?: { expanded: boolean; onToggle: () => void };
  nested?: boolean;
  /** A tick in front: included (true) or left out (false); none without. */
  ticked?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'related-row', 'data-issue-key': item.key }}
      mark={ticked !== undefined && <CheckboxBox checked={ticked} />}
      lead={
        item.status && (
          <StatusIcon testId="related-row-status" kind={item.status} />
        )
      }
      prefix={
        <IssueKeyPresenter
          testId="related-row-key"
          issueKey={item.key}
          type={item.type}
        />
      }
      label={item.summary}
      runs={item.runs}
      title={item.why}
      pill={
        item.sync && (
          <SyncMark
            testId="related-row-sync"
            state={item.sync.state}
            title={item.sync.title}
          />
        )
      }
      reasons={item.reasons}
      meta={item.relation || undefined}
      action={item.action}
      fold={fold}
      nested={nested}
      interactive
      focused={focused}
    />
  );
}
