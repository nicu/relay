import { Button, Card, Text, TextField } from '../primitives';
import styles from './SetupGitEmailPresenter.module.css';

interface SetupGitEmailPresenterProps {
  /** The emails, comma-separated, as typed. */
  value: string;
  onChange: (value: string) => void;
  /** No address in it yet: Continue waits. */
  canContinue: boolean;
  onSkip: () => void;
  onContinue: () => void;
}

/** The commit email setup step: which emails the user's commits are by. */
export function SetupGitEmailPresenter({
  value,
  onChange,
  canContinue,
  onSkip,
  onContinue,
}: SetupGitEmailPresenterProps) {
  return (
    <form
      className={styles.step}
      onSubmit={(event) => {
        event.preventDefault();
        if (canContinue) onContinue();
      }}
    >
      <div className={styles.copy}>
        <Text testId="setup-git-email-title" variant="title" as="h1">
          Your commit email
        </Text>
        <Text testId="setup-git-email-lead" variant="lead" as="p">
          Activity finds your commits by their author: the user.email git has in
          each linked repository, or these. Without one, a repository shows none
          of yours. Git’s settings stay as they are.
        </Text>
      </div>
      <div className={styles.form}>
        <Card>
          <TextField
            testId="setup-git-email-field"
            label="Emails you commit with"
            value={value}
            onChange={onChange}
            placeholder="you@company.com, you@home.org"
            autoComplete="email"
            autoFocus
          />
        </Card>
      </div>
      <Text testId="setup-git-email-note" variant="meta">
        Several are fine, comma-separated. Change them in Settings ›
        Repositories.
      </Text>
      <div className={styles.actions}>
        <Button
          testId="setup-git-email-skip"
          variant="flat"
          size="md"
          onClick={onSkip}
        >
          Skip
        </Button>
        <Button
          testId="setup-git-email-continue"
          variant="primary"
          size="md"
          type="submit"
          disabled={!canContinue}
        >
          Continue
        </Button>
      </div>
    </form>
  );
}
