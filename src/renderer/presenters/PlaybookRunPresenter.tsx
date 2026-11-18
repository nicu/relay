import { Button, CheckGroup, CheckRow, Dialog, Text } from '../primitives';
import styles from './PlaybookRunPresenter.module.css';

/** A step as the run dialog shows it. */
export interface PlaybookStepView {
  id: string;
  label: string;
  /** Why it's skipped, where it comes from, or that it always runs. */
  description: string;
  checked: boolean;
  /** Only optional steps can be ticked off; skipped ones never run. */
  toggles: boolean;
}

/** A move whose status the issue's project names otherwise: picked here. */
export interface PlaybookPickView {
  stepId: string;
  /** `Status for “In Progress”: Construction`. */
  label: string;
  onPick: () => void;
}

/**
 * A playbook's run dialog (docs/plans/playbooks.md › Playbooks): its steps
 * as ticks, the statuses a move needs picked, then Run.
 */
export function PlaybookRunPresenter({
  title,
  meta,
  steps,
  stepsState,
  picks,
  remember,
  runLabel,
  canRun,
  onToggle,
  onRemember,
  onRun,
  onCancel,
}: {
  /** `Start work`. */
  title: string;
  /** The issue: `INS-242`. */
  meta: string;
  steps: PlaybookStepView[];
  /** The steps' tick, together: all, some or none. */
  stepsState: 'on' | 'some' | 'off';
  picks: PlaybookPickView[];
  /** Keep the picked statuses for the project; null: nothing picked. */
  remember: { label: string; checked: boolean } | null;
  runLabel: string;
  canRun: boolean;
  onToggle: (id: string, checked: boolean) => void;
  onRemember: (checked: boolean) => void;
  onRun: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      testId="playbook-run"
      title={title}
      meta={meta}
      metaMono
      centered
      open
      closable
      onDismiss={onCancel}
      footer={
        <>
          <Button
            testId="playbook-run-cancel"
            variant="flat"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            testId="playbook-run-run"
            variant="primary"
            disabled={!canRun}
            onClick={onRun}
          >
            {runLabel}
          </Button>
        </>
      }
    >
      <CheckGroup
        testId="playbook-run-steps"
        title="Steps"
        tag=""
        tone="safe"
        state={stepsState}
        size=""
        onToggle={() => undefined}
      >
        {steps.map((step) => (
          <CheckRow
            testId={{ id: 'playbook-run-step', 'data-step-id': step.id }}
            key={step.id}
            label={step.label}
            description={step.description}
            size=""
            tone="safe"
            checked={step.checked}
            onChange={(checked) => step.toggles && onToggle(step.id, checked)}
          />
        ))}
      </CheckGroup>
      {picks.length > 0 && (
        <span className={styles.picks}>
          <Text variant="detailMuted">
            Its project names these statuses otherwise: pick them.
          </Text>
          {picks.map((pick) => (
            <Button
              testId={{ id: 'playbook-run-pick', 'data-step-id': pick.stepId }}
              key={pick.stepId}
              variant="flat"
              onClick={pick.onPick}
            >
              {pick.label}
            </Button>
          ))}
          {remember && (
            <CheckRow
              testId="playbook-run-remember"
              label={remember.label}
              description="Next time, this playbook moves its issues there."
              size=""
              tone="safe"
              checked={remember.checked}
              onChange={onRemember}
            />
          )}
        </span>
      )}
    </Dialog>
  );
}
