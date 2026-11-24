import { RailField, testAttrs, testPart, type TestId } from '../primitives';
import styles from './FactFieldsPresenter.module.css';

/**
 * A right panel's facts (an error's, a capture's, a search result's): the
 * rail's `label  value` rows, as an issue's Details draws them.
 */
export function FactFieldsPresenter({
  testId,
  facts,
}: {
  testId: TestId;
  facts: readonly { label: string; value: string }[];
}) {
  return (
    <div {...testAttrs(testId)} className={styles.facts}>
      {facts.map((fact) => (
        <RailField
          key={fact.label}
          testId={testPart(testId, fact.label)}
          label={fact.label}
        >
          {fact.value}
        </RailField>
      ))}
    </div>
  );
}
