import { EvidenceQuote, Facts, Text } from '../primitives';
import styles from './SearchPreviewPresenter.module.css';

/**
 * A found commit, file, doc or decision in the Search page's preview
 * panel: what it is, its line with the words marked, its facts. Open is
 * the panel's toolbar.
 */
export function SearchPreviewPresenter({
  title,
  runs,
  facts,
}: {
  title: string;
  runs: readonly { text: string; hit?: boolean }[];
  facts: { label: string; value: string }[];
}) {
  return (
    <div data-testid="search-preview" className={styles.preview}>
      <Text testId="search-preview-title" variant="title" as="p">
        {title}
      </Text>
      <EvidenceQuote
        testId="search-preview-quote"
        runs={runs.map((run) => ({ text: run.text, hit: !!run.hit }))}
      />
      <Facts
        testId="search-preview-facts"
        small
        items={facts.map((fact) => ({
          label: fact.label,
          value: <Text variant="detail">{fact.value}</Text>,
        }))}
      />
    </div>
  );
}
