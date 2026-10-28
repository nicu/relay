import {
  Prose,
  ProseCodeBlock,
  RailField,
  RailItem,
  RailSection,
  StatePill,
  Text,
} from '../primitives';
import type { SignalView } from '../view/analyzerShape';
import styles from './AnalyzerResultPresenter.module.css';

/**
 * Develop › Analyzer's side panel: each signal with its score and the
 * words behind it, the due date and dates found, keywords, main ideas,
 * references by tier, what cleaning did, and the whole reading as JSON.
 */
export function AnalyzerResultPresenter({
  signals,
  due,
  dates,
  keywords,
  mainIdeas,
  references,
  notes,
  json,
}: {
  signals: SignalView[];
  due: string | null;
  dates: string[];
  keywords: string[];
  mainIdeas: string[];
  references: { id: string; meta: string; evidence: string }[];
  notes: string[];
  json: string;
}) {
  return (
    <div className={styles.result}>
      <RailSection title="Signals">
        {signals.map((signal) => (
          <div key={signal.label} className={styles.signal}>
            <RailField label={signal.label}>
              <span className={styles.value}>
                <StatePill tone={signal.known ? 'sel' : 'muted'}>
                  {signal.value}
                </StatePill>
                <Text variant="mono">{signal.score}</Text>
              </span>
            </RailField>
            {signal.evidence.map((words, index) => (
              <Text key={index} variant="detailMuted">
                “{words}”
              </Text>
            ))}
          </div>
        ))}
        <RailField label="Due">
          <Text variant={due ? 'body' : 'detailMuted'}>{due ?? 'None'}</Text>
        </RailField>
      </RailSection>
      <RailSection title="Dates" count={dates.length}>
        {dates.length === 0 ? (
          <Text variant="detailMuted">None found</Text>
        ) : (
          dates.map((date) => (
            <Text key={date} variant="body">
              {date}
            </Text>
          ))
        )}
      </RailSection>
      <RailSection title="Keywords" count={keywords.length}>
        <Text variant={keywords.length ? 'body' : 'detailMuted'}>
          {keywords.length ? keywords.join(' · ') : 'None'}
        </Text>
      </RailSection>
      <RailSection title="Main ideas" count={mainIdeas.length}>
        {mainIdeas.length === 0 ? (
          <Text variant="detailMuted">None</Text>
        ) : (
          mainIdeas.map((idea, index) => (
            <Text key={index} variant="body">
              {idea}
            </Text>
          ))
        )}
      </RailSection>
      <RailSection title="References" count={references.length}>
        {references.length === 0 ? (
          <Text variant="detailMuted">None</Text>
        ) : (
          references.map((ref) => (
            <RailItem
              key={`${ref.id}:${ref.meta}`}
              label={ref.id}
              meta={ref.meta}
              title={ref.evidence}
            />
          ))
        )}
      </RailSection>
      <RailSection title="Reading">
        {notes.map((note) => (
          <Text key={note} variant="detailMuted">
            {note}
          </Text>
        ))}
        <Prose>
          <ProseCodeBlock language="json">{json}</ProseCodeBlock>
        </Prose>
      </RailSection>
    </div>
  );
}
