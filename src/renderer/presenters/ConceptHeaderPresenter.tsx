import { Button, PropChip, Text } from '../primitives';
import type { KnowledgeTag } from '../view-models/knowledge';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import styles from './ConceptHeaderPresenter.module.css';

/**
 * A concept's head: its name and state, its aliases, its parents (each
 * opens), the code paths it owns, what's known about it in counts, and
 * Conflicts n when its current sources disagree.
 */
export function ConceptHeaderPresenter({
  name,
  state,
  aliases,
  parents,
  paths,
  counts,
  conflicts,
  onParent,
  onConflicts,
}: {
  name: string;
  state?: KnowledgeTag;
  aliases: string;
  parents: { id: string; name: string }[];
  paths: string;
  counts: string;
  conflicts: number;
  onParent: (id: string) => void;
  onConflicts: () => void;
}) {
  return (
    <div data-testid="concept-header" className={styles.header}>
      <div className={styles.title}>
        <Text testId="concept-header-name" variant="viewTitle" as="h2">
          {name}
        </Text>
        {state && (
          <KnowledgeTagPresenter testId="concept-header-state" tag={state} />
        )}
        {conflicts > 0 && (
          <Button
            testId="concept-header-conflicts"
            size="xs"
            variant="default"
            lead="warning"
            onClick={onConflicts}
          >
            {`Conflicts ${conflicts}`}
          </Button>
        )}
      </div>
      {counts && (
        <Text testId="concept-header-counts" variant="detailMuted">
          {counts}
        </Text>
      )}
      {(aliases || parents.length > 0 || paths) && (
        <div className={styles.line}>
          {parents.map((parent) => (
            <PropChip
              key={parent.id}
              testId={{
                id: 'concept-header-parent',
                'data-concept': parent.id,
              }}
              icon="book"
              title={`Open ${parent.name}`}
              onClick={() => onParent(parent.id)}
            >
              {parent.name}
            </PropChip>
          ))}
          {aliases && (
            <Text testId="concept-header-aliases" variant="detailMuted">
              {`also ${aliases}`}
            </Text>
          )}
          {paths && (
            <Text testId="concept-header-paths" variant="mono">
              {paths}
            </Text>
          )}
        </div>
      )}
    </div>
  );
}
