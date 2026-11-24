import type { ReactNode } from 'react';
import { RailHint, RailSection, Text, type RailAction } from '../primitives';
import styles from './IssueConnectionsPresenter.module.css';

/**
 * Connections: what Relay finds that Jira doesn't hold, as a (virtual) tree:
 * the issues tied to this one by their text or its code and not linked
 * (`RelatedRowPresenter`s, each over where: `MentionRowPresenter`s and
 * `DevRowPresenter`s), then the web links added here
 * (`LinkRowPresenter`s); Open all and + add one. Folded until opened.
 */
export function IssueConnectionsPresenter({
  count,
  links,
  tree,
  adder,
  onOpenAll,
  onAdd,
}: {
  /** Issues and links. */
  count: number;
  /** Of which links, for Open all. */
  links: number;
  tree: ReactNode;
  /** The add-a-link field, while open. */
  adder?: ReactNode;
  onOpenAll: () => void;
  onAdd: () => void;
}) {
  const actions: RailAction[] = [
    ...(links > 0
      ? [
          {
            label: 'Open all',
            title: 'Open all links in your browser',
            onClick: onOpenAll,
          },
        ]
      : []),
    { label: 'Add link', icon: 'plus', onClick: onAdd },
  ];
  return (
    <RailSection
      testId="issue-connections"
      title="Connections"
      count={count}
      actions={actions}
      foldedByDefault
      footer={adder && <div className={styles.adder}>{adder}</div>}
    >
      {tree}
      {count === 0 && !adder && (
        <RailHint testId="issue-connections-hint">
          <Text variant="meta">
            Issues that name this one or share its code, and links for it: the
            docs, designs and threads.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}
