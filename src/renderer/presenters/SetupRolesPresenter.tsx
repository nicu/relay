import { Button, Card, CheckRow, Text } from '../primitives';
import styles from './SetupRolesPresenter.module.css';

export interface SetupRoleChoice {
  id: string;
  title: string;
  description: string;
  checked: boolean;
}

interface SetupRolesPresenterProps {
  roles: readonly SetupRoleChoice[];
  onToggle: (id: string) => void;
  onSkip: () => void;
  onContinue: () => void;
}

/**
 * How you'll use Relay (docs/modules.md › Roles): a box per role, several
 * at once; Continue turns on what they need.
 */
export function SetupRolesPresenter({
  roles,
  onToggle,
  onSkip,
  onContinue,
}: SetupRolesPresenterProps) {
  return (
    <form
      className={styles.step}
      onSubmit={(event) => {
        event.preventDefault();
        onContinue();
      }}
    >
      <div className={styles.copy}>
        <Text testId="setup-roles-title" variant="title" as="h1">
          How will you use Relay?
        </Text>
        <Text testId="setup-roles-lead" variant="lead" as="p">
          Relay starts with your issues, Inbox and the Timesheet. Pick what your
          work is, as many as fit, and Relay turns on what it needs.
        </Text>
      </div>
      <div className={styles.form}>
        <Card>
          {roles.map((role) => (
            <CheckRow
              key={role.id}
              testId={{ id: 'setup-role', 'data-role': role.id }}
              label={role.title}
              description={role.description}
              checked={role.checked}
              onChange={() => onToggle(role.id)}
            />
          ))}
        </Card>
      </div>
      <Text testId="setup-roles-note" variant="meta">
        Turn any feature on or off later in Settings › Features.
      </Text>
      <div className={styles.actions}>
        <Button
          testId="setup-roles-skip"
          variant="flat"
          size="md"
          onClick={onSkip}
        >
          Skip
        </Button>
        <Button
          testId="setup-roles-continue"
          variant="primary"
          size="md"
          type="submit"
        >
          Continue
        </Button>
      </div>
    </form>
  );
}
