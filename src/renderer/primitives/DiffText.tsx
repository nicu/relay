import { plural } from '../../shared/format';
import type { DiffRun } from '../../shared/text-diff';
import { testAttrs, type TestId } from './testId';
import styles from './DiffText.module.css';

/**
 * Text with a word diff marked inline: removed words struck through on red,
 * added words on green, kept words plain. Line breaks follow the parent
 * (`Prose plain` keeps them).
 */
export function DiffText({ runs }: { runs: DiffRun[] }) {
  return runs.map((run, index) =>
    run.op === 'same' ? (
      <span key={index}>{run.text}</span>
    ) : run.op === 'add' ? (
      <ins key={index} className={`${styles.mark} ${styles.add}`}>
        {run.text}
      </ins>
    ) : (
      <del key={index} className={`${styles.mark} ${styles.del}`}>
        {run.text}
      </del>
    ),
  );
}

/**
 * A change's size beside its sentence, in mono: "+1 −1" words, or "+38
 * lines" for a value set from empty. Zero sides are left out.
 */
export function ChangeCount({
  testId,
  added = 0,
  removed = 0,
  unit,
}: {
  testId?: TestId;
  added?: number;
  removed?: number;
  /** Counts lines rather than words: "+38 lines". */
  unit?: 'line';
}) {
  if (!added && !removed) return null;
  const label = (count: number) => (unit ? plural(count, unit) : `${count}`);
  return (
    <span {...testAttrs(testId, 'change-count')} className={styles.count}>
      {added > 0 && <span className={styles.added}>+{label(added)}</span>}
      {removed > 0 && <span className={styles.removed}>−{label(removed)}</span>}
    </span>
  );
}
