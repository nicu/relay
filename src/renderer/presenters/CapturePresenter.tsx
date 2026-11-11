import {
  Facts,
  IssueLink,
  type IssueLinkActions,
  Note,
  Prose,
  ProseParagraph,
  ProseQuote,
  Text,
} from '../primitives';
import type { CaptureView } from '../view-models/capture';
import styles from './CapturePresenter.module.css';

/**
 * A capture in Inbox's panel (docs/plans/capture.md): what was read from it,
 * its words quoted (a chat's messages under who said them), the issues it
 * names (each a link to it), and what was made of it.
 */
export function CapturePresenter({
  view,
  keyLink,
}: {
  view: CaptureView;
  /** An issue key the text names: its link's target and actions. */
  keyLink: (key: string) => IssueLinkActions & { href: string };
}) {
  return (
    <div data-testid="capture" className={styles.capture}>
      <Facts
        testId="capture-facts"
        small
        items={view.facts.map((fact) => ({
          label: fact.label,
          value: <Text variant="body">{fact.value}</Text>,
        }))}
      />
      <Prose testId="capture-text" plain>
        <ProseQuote>
          {view.blocks.map((block, index) => (
            <ProseParagraph key={index}>
              {block.who && (
                <Text testId="capture-speaker" variant="label">
                  {block.at ? `${block.who} · ${block.at}` : block.who}
                </Text>
              )}
              {block.who && '\n'}
              {block.text}
            </ProseParagraph>
          ))}
        </ProseQuote>
      </Prose>
      {view.named.length > 0 && (
        <div data-testid="capture-keys" className={styles.keys}>
          <Text variant="detailMuted">Names</Text>
          {view.named.map((key) => (
            <IssueLink
              key={key}
              testId="capture-key"
              issueKey={key}
              variant="inline"
              {...keyLink(key)}
            />
          ))}
        </div>
      )}
      {view.made.map((line) => (
        <Note key={line} testId="capture-made" icon="check">
          {line}
        </Note>
      ))}
    </div>
  );
}
