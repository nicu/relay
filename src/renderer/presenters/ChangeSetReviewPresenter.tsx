import {
  ChangeRow,
  CheckboxBox,
  EvidenceQuote,
  Note,
  Text,
  TextField,
} from '../primitives';
import type { ChangeSetRowView } from '../view-models/changeSetReview';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ChangeSetReviewPresenter.module.css';

interface ChangeSetReviewPresenterProps {
  rows: ChangeSetRowView[];
  /** What was turned down when it was proposed, a line each. */
  rejected: string[];
  onToggle: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  /** Why applying or dismissing failed. */
  error?: string;
}

/**
 * Proposed changes to review: each a change row (ticked or not, as the
 * list of changes not in Jira draws them), its text to edit while ticked,
 * and the words that justify it; then what was turned down.
 */
export function ChangeSetReviewPresenter({
  rows,
  rejected,
  onToggle,
  onEdit,
  error,
}: ChangeSetReviewPresenterProps) {
  return (
    <div data-testid="change-set" className={styles.review}>
      {rows.map((row) => (
        <div
          key={row.id}
          data-testid="change-set-op"
          data-op={row.id}
          data-checked={row.checked}
          className={styles.op}
        >
          <ChangeRow
            testId={{ id: 'change-set-row', 'data-op': row.id }}
            mark={<CheckboxBox checked={row.checked} />}
            subject={
              row.issueKey && (
                <IssueKeyPresenter
                  testId="change-set-row-key"
                  issueKey={row.issueKey}
                />
              )
            }
            issueKey={row.issueKey}
            text={row.label}
            time={row.kind}
            detail={row.note}
            actions={[
              {
                label: row.checked ? 'Leave out' : 'Include',
                onClick: () => onToggle(row.id),
              },
            ]}
            onOpen={() => onToggle(row.id)}
          />
          {row.checked && row.text && (
            <TextField
              testId={{ id: 'change-set-text', 'data-op': row.id }}
              label={row.text.label}
              value={row.text.value}
              multiline={row.text.multiline}
              rows={3}
              onChange={(text) => onEdit(row.id, text)}
            />
          )}
          {row.evidence && (
            <EvidenceQuote
              testId={{ id: 'change-set-evidence', 'data-op': row.id }}
              runs={row.evidence.runs}
              missing={row.evidence.missing}
            />
          )}
        </div>
      ))}
      {rejected.length > 0 && (
        <Note testId="change-set-rejected" icon="warning">
          {`Left out: ${rejected.join(' · ')}`}
        </Note>
      )}
      {error && (
        <span role="alert">
          <Text testId="change-set-error" variant="error">
            {error}
          </Text>
        </span>
      )}
    </div>
  );
}
