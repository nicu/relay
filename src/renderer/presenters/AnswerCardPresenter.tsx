import { Button, Card, CiteMark, Divider, Note, Text } from '../primitives';
import type { CitedView, KnowledgeTag } from '../view-models/knowledge';
import { CitedRowPresenter } from './CitedRowPresenter';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import styles from './AnswerCardPresenter.module.css';

/** A sentence and the citations it rests on. */
export interface CitingLine {
  label?: string;
  text: string;
  cites: { n: number; label: string }[];
}

/**
 * An answer from evidence (docs/plans/product-knowledge.md §5): its result
 * in a word and an icon, the lead sentences with their citations, the
 * evidence grouped (Code · Spec · Decisions · Planned · Discussed ·
 * Recorded), how it changed, what disagrees, the closest evidence when
 * nothing answers, what was searched, then the answer's id and its tools.
 */
export function AnswerCardPresenter({
  result,
  lead,
  groups,
  timeline,
  conflicts,
  closest,
  needsAgent,
  searched,
  answerId,
  copy,
  record,
  onOpenCite,
  onOpenSource,
}: {
  result: KnowledgeTag;
  lead: CitingLine[];
  groups: { id: string; title: string; items: CitedView[] }[];
  timeline: CitingLine[];
  conflicts: { id: string; reason: string; a: CitedView; b: CitedView }[];
  closest: CitedView[];
  needsAgent?: string;
  searched: string;
  answerId: string;
  copy: { shortcut?: string; onCopy: () => void };
  /** On Evidence only and No evidence: Record an answer…. */
  record?: { shortcut?: string; onRecord: () => void };
  onOpenCite: (n: number) => void;
  onOpenSource: (n: number) => void;
}) {
  const cited = (item: CitedView, side?: string) => (
    <CitedRowPresenter
      key={`${side ?? ''}${item.n}`}
      cited={item}
      side={side}
      onOpen={() => onOpenCite(item.n)}
      onOpenSource={() => onOpenSource(item.n)}
    />
  );
  const sentence = (line: CitingLine, index: number) => (
    <span key={index} data-testid="answer-sentence" className={styles.sentence}>
      {line.label && (
        <Text testId="answer-sentence-label" variant="label">
          {line.label}
        </Text>
      )}
      <Text variant="body">{line.text}</Text>
      {line.cites.map((cite) => (
        <CiteMark
          key={cite.n}
          n={cite.n}
          label={cite.label}
          onOpen={() => onOpenCite(cite.n)}
        />
      ))}
    </span>
  );
  return (
    <Card testId="answer-card">
      <div className={styles.head}>
        <KnowledgeTagPresenter testId="answer-result" tag={result} />
      </div>
      {lead.length > 0 && (
        <p data-testid="answer-lead" className={styles.lead}>
          {lead.map(sentence)}
        </p>
      )}
      {needsAgent && (
        <Note testId="answer-needs-agent" icon="sparkle">
          {needsAgent}
        </Note>
      )}
      {groups.map((group) => (
        <section
          key={group.id}
          data-testid="answer-group"
          data-group={group.id}
          aria-label={group.title}
          className={styles.section}
        >
          <Text testId="answer-group-title" variant="sideHeading">
            {group.title}
          </Text>
          {group.items.map((item) => cited(item))}
        </section>
      ))}
      {timeline.length > 0 && (
        <section
          data-testid="answer-timeline"
          aria-label="Timeline"
          className={styles.section}
        >
          <Text testId="answer-timeline-title" variant="sideHeading">
            Timeline
          </Text>
          {timeline.map(sentence)}
        </section>
      )}
      {conflicts.length > 0 && (
        <section
          data-testid="answer-conflicts"
          aria-label="Conflicts"
          className={styles.section}
        >
          <Text testId="answer-conflicts-title" variant="sideHeading">
            Conflicts
          </Text>
          {conflicts.map((conflict) => (
            <div
              key={conflict.id}
              data-testid="answer-conflict"
              className={styles.conflict}
            >
              <Text testId="answer-conflict-reason" variant="detail">
                {conflict.reason}
              </Text>
              {cited(conflict.a, 'A')}
              {cited(conflict.b, 'B')}
            </div>
          ))}
        </section>
      )}
      {closest.length > 0 && (
        <section
          data-testid="answer-closest"
          aria-label="Closest evidence"
          className={styles.section}
        >
          <Text testId="answer-closest-title" variant="sideHeading">
            Closest evidence
          </Text>
          {closest.map((item) => cited(item))}
        </section>
      )}
      <Text testId="answer-searched" variant="detailMuted">
        {`Searched: ${searched}`}
      </Text>
      <Divider />
      <div className={styles.footer}>
        <Text testId="answer-id" variant="mono">
          {answerId ? `answer ${answerId}` : 'answer'}
        </Text>
        <span className={styles.tools}>
          {record && (
            <Button
              testId="answer-record"
              size="xs"
              variant="default"
              shortcut={record.shortcut}
              onClick={record.onRecord}
            >
              Record an answer…
            </Button>
          )}
          <Button
            testId="answer-copy"
            size="xs"
            variant="flat"
            shortcut={copy.shortcut}
            onClick={copy.onCopy}
          >
            Copy as Markdown
          </Button>
        </span>
      </div>
    </Card>
  );
}
