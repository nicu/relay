import { ListRow, Text } from '../primitives';
import type { KnowledgeTag } from '../view-models/knowledge';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import styles from './GlossaryRowPresenter.module.css';

/**
 * A concept in the Glossary: its state (Proposed, Accepted, Rejected), its
 * name, aliases, parents and the code paths it owns.
 */
export function GlossaryRowPresenter({
  id,
  name,
  state,
  aliases,
  parents,
  paths,
  count,
  selected,
  focused,
}: {
  id: string;
  name: string;
  state: KnowledgeTag;
  /** `3-D Secure, 3DS2`; empty when none. */
  aliases: string;
  /** `under Cards, Checkout`; empty when none. */
  parents: string;
  paths: string;
  count: number;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow
      testId={{ id: 'glossary-row', 'data-concept': id }}
      tone="entry"
      selected={selected}
      focused={focused}
    >
      <div className={styles.row}>
        <div className={styles.line}>
          <KnowledgeTagPresenter testId="glossary-row-state" tag={state} />
          <span className={styles.name}>
            <Text testId="glossary-row-name" variant="rowTitle" truncate>
              {name}
            </Text>
          </span>
          <Text testId="glossary-row-count" variant="count">
            {count}
          </Text>
        </div>
        {(aliases || parents || paths) && (
          <div className={styles.line}>
            {aliases && (
              <Text testId="glossary-row-aliases" variant="detailMuted">
                {`aka ${aliases}`}
              </Text>
            )}
            {parents && (
              <Text testId="glossary-row-parents" variant="detailMuted">
                {`under ${parents}`}
              </Text>
            )}
            {paths && (
              <Text testId="glossary-row-paths" variant="mono">
                {paths}
              </Text>
            )}
          </div>
        )}
      </div>
    </ListRow>
  );
}
