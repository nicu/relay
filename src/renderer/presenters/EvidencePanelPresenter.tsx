import {
  Button,
  HeaderBar,
  PropChip,
  QuoteText,
  RailHint,
  RailSection,
  Text,
  ToolButton,
  type IconName,
} from '../primitives';
import type {
  CitedView,
  KnowledgeTag,
  TextRun,
} from '../view-models/knowledge';
import { CitedRowPresenter } from './CitedRowPresenter';
import { KnowledgeTagPresenter } from './KnowledgeTagPresenter';
import { SourceChipPresenter } from './SourceChipPresenter';
import styles from './EvidencePanelPresenter.module.css';

/** The side panel's header for evidence: what it is, and Close (Esc). */
export function EvidenceHeaderPresenter({
  title,
  closeShortcut,
  onClose,
}: {
  title: string;
  closeShortcut?: string;
  onClose: () => void;
}) {
  return (
    <HeaderBar
      testId="evidence-header"
      dense
      actions={
        <ToolButton
          testId="evidence-close"
          icon="close"
          size="header"
          label="Close"
          shortcut={closeShortcut}
          onClick={onClose}
        />
      }
    >
      <Text testId="evidence-title" variant="heading">
        {title}
      </Text>
    </HeaderBar>
  );
}

/** A statement this one replaced, or the one that replaced it. */
export interface SupersededView {
  id: string;
  sentence: string;
  /** `was true Mar 4 – Sep 18 · kept, not deleted`. */
  note: string;
}

/**
 * Evidence, whole (docs/plans/product-knowledge.md §8, mock 04): the
 * statement or code line, the passage it sits in with its span marked and
 * its heading path, its source with status and release, what it replaced
 * and what replaced it (kept, not deleted), what disagrees with it, its
 * concepts, and Open source and Not about this concept.
 */
export function EvidenceBodyPresenter({
  line,
  passage,
  source,
  supersedes,
  supersededBy,
  conflicts,
  concepts,
  openShortcut,
  notAbout,
  onOpenSource,
  onOpenConcept,
  onOpenEvidence,
}: {
  line: { runs: TextRun[]; mono: boolean; tag: KnowledgeTag; detail: string };
  passage: { headingPath: string; runs: TextRun[] } | null;
  source: {
    icon: IconName;
    label: string;
    when: string;
    author: string | null;
    openable: boolean;
  };
  supersedes: SupersededView[];
  supersededBy: SupersededView | null;
  conflicts: { id: string; reason: string; other: CitedView }[];
  concepts: { id: string; name: string }[];
  openShortcut?: string;
  /** Not about this concept: why it can't be done yet, while it can't. */
  notAbout: { disabled: string | null; onRun: () => void } | null;
  onOpenSource: () => void;
  onOpenConcept: (id: string) => void;
  onOpenEvidence: (id: string) => void;
}) {
  return (
    <div data-testid="evidence-body" className={styles.body}>
      <RailSection testId="evidence-line" label="Evidence">
        <p className={styles.line}>
          <QuoteText
            testId="evidence-line-text"
            runs={line.runs}
            mono={line.mono}
          />
        </p>
        <div className={styles.meta}>
          <KnowledgeTagPresenter testId="evidence-line-status" tag={line.tag} />
          <Text testId="evidence-line-detail" variant="meta">
            {line.detail}
          </Text>
        </div>
      </RailSection>
      {passage && (
        <RailSection testId="evidence-passage" title="In context">
          {passage.headingPath && (
            <Text testId="evidence-passage-heading" variant="meta">
              {passage.headingPath}
            </Text>
          )}
          <p className={styles.passage}>
            <QuoteText
              testId="evidence-passage-text"
              runs={passage.runs}
              quiet
            />
          </p>
        </RailSection>
      )}
      <RailSection testId="evidence-source" title="Source">
        <div className={styles.meta}>
          <SourceChipPresenter
            icon={source.icon}
            label={source.label}
            onOpen={source.openable ? onOpenSource : undefined}
          />
          <Text testId="evidence-source-when" variant="meta">
            {source.when}
          </Text>
          {source.author && (
            <Text testId="evidence-source-author" variant="meta">
              {source.author}
            </Text>
          )}
        </div>
      </RailSection>
      {supersededBy && (
        <RailSection testId="evidence-superseded-by" title="Replaced by">
          <SupersededRow item={supersededBy} onOpen={onOpenEvidence} />
        </RailSection>
      )}
      {supersedes.length > 0 && (
        <RailSection
          testId="evidence-supersedes"
          title="Replaced"
          count={supersedes.length}
        >
          {supersedes.map((item) => (
            <SupersededRow key={item.id} item={item} onOpen={onOpenEvidence} />
          ))}
        </RailSection>
      )}
      {conflicts.length > 0 && (
        <RailSection
          testId="evidence-conflicts"
          title="Conflicts"
          count={conflicts.length}
        >
          {conflicts.map((conflict) => (
            <div key={conflict.id} className={styles.conflict}>
              <Text testId="evidence-conflict-reason" variant="detail">
                {conflict.reason}
              </Text>
              <CitedRowPresenter
                testId="evidence-conflict-other"
                cited={conflict.other}
                onOpen={() => onOpenEvidence(conflict.other.id)}
              />
            </div>
          ))}
        </RailSection>
      )}
      {concepts.length > 0 && (
        <RailSection
          testId="evidence-concepts"
          title="Concepts"
          count={concepts.length}
        >
          <div className={styles.meta}>
            {concepts.map((concept) => (
              <PropChip
                key={concept.id}
                testId={{ id: 'evidence-concept', 'data-concept': concept.id }}
                icon="book"
                title={`Open ${concept.name}`}
                onClick={() => onOpenConcept(concept.id)}
              >
                {concept.name}
              </PropChip>
            ))}
          </div>
        </RailSection>
      )}
      <div className={styles.actions}>
        <Button
          testId="evidence-open-source"
          size="sm"
          variant="primary"
          shortcut={openShortcut}
          disabled={!source.openable}
          onClick={onOpenSource}
        >
          Open source
        </Button>
        {notAbout && (
          <Button
            testId="evidence-not-about"
            size="sm"
            variant="flat"
            disabled={notAbout.disabled !== null}
            title={notAbout.disabled ?? undefined}
            onClick={notAbout.onRun}
          >
            Not about this concept
          </Button>
        )}
      </div>
      {notAbout?.disabled && (
        <RailHint testId="evidence-not-about-hint">
          {notAbout.disabled}
        </RailHint>
      )}
    </div>
  );
}

function SupersededRow({
  item,
  onOpen,
}: {
  item: SupersededView;
  onOpen: (id: string) => void;
}) {
  return (
    <div data-testid="evidence-superseded" className={styles.superseded}>
      <PropChip
        testId={{ id: 'evidence-superseded-open', 'data-evidence': item.id }}
        icon="history"
        title="Show it"
        onClick={() => onOpen(item.id)}
      >
        {item.sentence}
      </PropChip>
      <Text testId="evidence-superseded-note" variant="age">
        {item.note}
      </Text>
    </div>
  );
}
