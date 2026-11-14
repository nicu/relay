import {
  Button,
  Card,
  Checkbox,
  StatePill,
  Text,
  TextField,
} from '../primitives';
import type { HandoverCardView } from '../view-models/handover';
import styles from './HandoverPresenter.module.css';

/**
 * The Handover pane (My work's right panel, before a day off): a card per
 * open issue, ticked when others wait on it, with its comment prefilled
 * from stored facts and its optional hand-on; then Post and Copy.
 */
export function HandoverPresenter({
  note,
  cards,
  postLabel,
  canPost,
  postShortcut,
  copyShortcut,
  onTick,
  onBody,
  onReassign,
  onPost,
  onCopy,
}: {
  /** `Off Fri 20 Nov, back Mon 23 Nov · posted only when you say`. */
  note: string;
  cards: readonly HandoverCardView[];
  postLabel: string;
  canPost: boolean;
  postShortcut?: string;
  copyShortcut?: string;
  onTick: (key: string, on: boolean) => void;
  onBody: (key: string, body: string) => void;
  onReassign: (key: string, on: boolean) => void;
  onPost: () => void;
  onCopy: () => void;
}) {
  return (
    <div data-testid="handover" className={styles.pane}>
      <Text testId="handover-note" variant="detailMuted">
        {note}
      </Text>
      {cards.map((card) => (
        <div
          key={card.key}
          data-testid="handover-card"
          data-issue-key={card.key}
          data-ticked={card.ticked || undefined}
          title={card.why || undefined}
        >
          <Card>
            <div className={styles.card}>
              <div className={styles.head}>
                <Checkbox
                  testId="handover-card-tick"
                  checked={card.ticked}
                  onChange={(on) => onTick(card.key, on)}
                >
                  <span className={styles.title}>
                    <Text variant="issueKey">{card.key}</Text>
                    <Text variant="rowTitle" truncate>
                      {card.summary}
                    </Text>
                  </span>
                </Checkbox>
                {card.who && (
                  <StatePill testId="handover-card-who" tone="rev">
                    {card.who}
                  </StatePill>
                )}
              </div>
              {card.ticked && (
                <TextField
                  testId="handover-card-comment"
                  label={`Comment on ${card.key}`}
                  value={card.body}
                  onChange={(body) => onBody(card.key, body)}
                  multiline
                  rows={4}
                />
              )}
              {card.ticked && card.reassign && (
                <Checkbox
                  testId="handover-card-reassign"
                  checked={card.reassign.on}
                  onChange={(on) => onReassign(card.key, on)}
                >
                  Also reassign to {card.reassign.name}
                </Checkbox>
              )}
            </div>
          </Card>
        </div>
      ))}
      <div className={styles.actions}>
        <Button
          testId="handover-post"
          variant="primary"
          size="sm"
          disabled={!canPost}
          shortcut={postShortcut}
          onClick={onPost}
        >
          {postLabel}
        </Button>
        <Button
          testId="handover-copy"
          size="sm"
          shortcut={copyShortcut}
          onClick={onCopy}
        >
          Copy as one message
        </Button>
      </div>
    </div>
  );
}
