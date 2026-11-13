import {
  EvidenceQuote,
  Facts,
  GhostButton,
  Text,
  type IconName,
} from '../primitives';
import styles from './SearchPreviewPresenter.module.css';

export interface SearchPreviewAction {
  label: string;
  icon?: IconName;
  shortcut?: string;
  onClick: () => void;
}

/**
 * A found commit, file, doc or decision in the Search page's preview
 * panel: what it is, its line with the words marked, its facts, and where
 * to open it.
 */
export function SearchPreviewPresenter({
  title,
  runs,
  facts,
  actions,
}: {
  title: string;
  runs: readonly { text: string; hit?: boolean }[];
  facts: { label: string; value: string }[];
  actions: SearchPreviewAction[];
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
      <div className={styles.actions}>
        {actions.map((action) => (
          <GhostButton
            key={action.label}
            icon={action.icon}
            label={action.label}
            shortcut={action.shortcut}
            onClick={action.onClick}
          />
        ))}
      </div>
    </div>
  );
}
