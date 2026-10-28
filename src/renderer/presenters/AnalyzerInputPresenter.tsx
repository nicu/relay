import type { TextKind } from '../../shared/analysis';
import {
  Segmented,
  Text,
  TextField,
  type SegmentedOption,
} from '../primitives';
import styles from './AnalyzerInputPresenter.module.css';
import { MarkedTextPresenter, type MarkedRun } from './ThreadEntryPresenter';

/**
 * Develop › Analyzer's main area: what to read (its kind, subject and
 * text), then what the analyzer read of it, its evidence marked: the
 * asking sentence, the deadline, the references.
 */
export function AnalyzerInputPresenter({
  kinds,
  kind,
  subject,
  text,
  read,
  onKindChange,
  onSubjectChange,
  onTextChange,
}: {
  kinds: SegmentedOption<TextKind>[];
  kind: TextKind;
  subject: string;
  text: string;
  /** The cleaned text in runs; null while nothing is read yet. */
  read: MarkedRun[] | null;
  onKindChange: (kind: TextKind) => void;
  onSubjectChange: (subject: string) => void;
  onTextChange: (text: string) => void;
}) {
  return (
    <div className={styles.page}>
      <Segmented
        label="Read as"
        options={kinds}
        value={kind}
        onChange={onKindChange}
      />
      <TextField
        label={kind === 'mail' ? 'Subject' : 'Issue summary'}
        value={subject}
        onChange={onSubjectChange}
      />
      <TextField
        label="Text"
        value={text}
        multiline
        rows={12}
        onChange={onTextChange}
      />
      {read && (
        <section className={styles.read}>
          <Text variant="label">What the analyzer read</Text>
          <Text variant="body">
            <span className={styles.text}>
              <MarkedTextPresenter runs={read} />
            </span>
          </Text>
        </section>
      )}
    </div>
  );
}
