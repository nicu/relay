import { StatePill, type TestId } from '../primitives';
import type { KnowledgeTag } from '../view-models/knowledge';

/**
 * A status, result or state of product knowledge as a pill: its icon and
 * its word, never its colour alone (`✓ Shipped`, `⚠ Conflicting`).
 */
export function KnowledgeTagPresenter({
  testId = 'knowledge-tag',
  tag,
}: {
  testId?: TestId;
  tag: KnowledgeTag;
}) {
  return (
    <StatePill testId={testId} tone={tag.tone} icon={tag.icon}>
      {tag.label}
    </StatePill>
  );
}
