import type { ReactNode } from 'react';
import {
  Button,
  Dialog,
  Loader,
  Text,
  TextField,
  type IssueLinkActions,
} from '../primitives';
import type { NewIssuePick } from './NewIssuePresenter';
import {
  RuleOutcomesPresenter,
  type OutcomeView,
} from './RuleOutcomesPresenter';
import { RuleVerdictPresenter, type VerdictView } from './RuleVerdictPresenter';
import styles from './RuleTestPresenter.module.css';

/**
 * Test a change… (docs/rules.md › Test a change): an issue, a kind of change and
 * its values, then what every rule makes of it, the open draft in its
 * place: the verdict, and each rule in order with its conditions, Stop and
 * actions.
 */
export function RuleTestPresenter({
  picks,
  field,
  picker,
  incomplete,
  loading,
  error,
  verdict,
  keyLink,
  outcomes,
  onClose,
}: {
  /** Issue, Change, Status from / to, Changed by: each a menu or picker button. */
  picks: NewIssuePick[];
  /** A field change's field name. */
  field?: { value: string; onChange: (value: string) => void };
  /** The open status picker (a popover). */
  picker?: ReactNode;
  /** What's missing before it can run ("Pick the status it moved to."). */
  incomplete?: string;
  loading: boolean;
  error?: string;
  verdict?: VerdictView;
  keyLink?: IssueLinkActions & { href: string };
  outcomes: OutcomeView[];
  onClose: () => void;
}) {
  return (
    <Dialog
      title="Test a change"
      onDismiss={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className={styles.form}>
        {picks.map((pick) => (
          <span key={pick.label} className={styles.row}>
            <Text variant="detailMuted">{pick.label}</Text>
            <Button
              size="control"
              variant="pick"
              label={`${pick.label}: ${pick.value}`}
              buttonRef={pick.buttonRef}
              expanded={pick.open}
              onClick={pick.onOpen}
            >
              {pick.value}
            </Button>
          </span>
        ))}
        {field && (
          <TextField
            label="Field"
            value={field.value}
            placeholder="The field’s name, as Jira shows it"
            onChange={field.onChange}
          />
        )}
        {picker}
      </div>
      <div className={styles.result}>
        {incomplete && <Text variant="detailMuted">{incomplete}</Text>}
        {loading && <Loader size="inline" label="Testing" />}
        {error && (
          <Text variant="detailMuted">Couldn’t test this change: {error}</Text>
        )}
        {verdict && (
          <RuleVerdictPresenter verdict={verdict} keyLink={keyLink} />
        )}
        {outcomes.length > 0 && <RuleOutcomesPresenter outcomes={outcomes} />}
      </div>
    </Dialog>
  );
}
