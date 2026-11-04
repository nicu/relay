import { ListRow, Text } from '../primitives';
import type { CitedView, KnowledgeTag } from '../view-models/knowledge';
import { CitedRowPresenter } from './CitedRowPresenter';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import styles from './ConflictRowPresenter.module.css';

/**
 * Two current statements that disagree, both quoted: why they conflict
 * (`14 days vs 30`), its review state, then side A and side B, the one
 * said to be right marked so in words.
 */
export function ConflictRowPresenter({
  id,
  reason,
  state,
  a,
  b,
  right,
  selected,
  focused,
  onOpen,
  onOpenSource,
}: {
  id: string;
  reason: string;
  state: KnowledgeTag;
  a: CitedView;
  b: CitedView;
  right?: 'a' | 'b';
  selected: boolean;
  focused: boolean;
  onOpen?: (side: 'a' | 'b') => void;
  onOpenSource?: (side: 'a' | 'b') => void;
}) {
  return (
    <ListRow
      testId={{ id: 'conflict-row', 'data-conflict': id }}
      tone="entry"
      selected={selected}
      focused={focused}
    >
      <div className={styles.conflict}>
        <div className={styles.head}>
          <KnowledgeTagPresenter testId="conflict-row-state" tag={state} />
          <Text testId="conflict-row-reason" variant="rowTitle">
            {reason}
          </Text>
        </div>
        <CitedRowPresenter
          testId="conflict-row-a"
          cited={a}
          side={right === 'a' ? 'A · right' : 'A'}
          onOpen={onOpen && (() => onOpen('a'))}
          onOpenSource={onOpenSource && (() => onOpenSource('a'))}
        />
        <CitedRowPresenter
          testId="conflict-row-b"
          cited={b}
          side={right === 'b' ? 'B · right' : 'B'}
          onOpen={onOpen && (() => onOpen('b'))}
          onOpenSource={onOpenSource && (() => onOpenSource('b'))}
        />
      </div>
    </ListRow>
  );
}
