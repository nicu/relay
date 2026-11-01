import type { SubmitEvent } from 'react';
import { Button, Card, Text, TextField } from '../primitives';
import styles from './SetupTokenPresenter.module.css';

interface SetupTokenPresenterProps {
  site: string;
  email: string;
  apiToken: string;
  onSiteChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onApiTokenChange: (value: string) => void;
  canSubmit: boolean;
  onSubmit: () => void;
  onBack: () => void;
  onOpenTokenPage: () => void;
  /** Where the token is kept: "your Keychain", ... */
  secretStoreName: string;
  error?: string;
}

/** Step 2: site, email and API token. */
export function SetupTokenPresenter(props: SetupTokenPresenterProps) {
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (props.canSubmit) props.onSubmit();
  };

  return (
    <form className={styles.step} onSubmit={submit}>
      <div className={styles.copy}>
        <Text testId="setup-token-title" variant="title" as="h1">
          Paste your API token
        </Text>
        <Text testId="setup-token-lead" variant="lead" as="p">
          Copy the token from Atlassian's page.{' '}
          <Button
            testId="setup-token-open-token-page"
            variant="flat"
            onClick={props.onOpenTokenPage}
          >
            Open token page
          </Button>
        </Text>
      </div>

      <div className={styles.form}>
        <Card>
          <div className={styles.fields}>
            <TextField
              testId="setup-token-site"
              label="Jira site"
              value={props.site}
              onChange={props.onSiteChange}
              placeholder="your-team.atlassian.net"
              autoFocus={!props.site}
            />
            <TextField
              testId="setup-token-email"
              label="Atlassian email"
              value={props.email}
              onChange={props.onEmailChange}
              placeholder="you@company.com"
              autoComplete="email"
            />
            <TextField
              testId="setup-token-api-token"
              label="API token"
              type="password"
              value={props.apiToken}
              onChange={props.onApiTokenChange}
              mono
              autoFocus={!!props.site}
            />
          </div>
        </Card>
      </div>

      {props.error && (
        <Text testId="setup-token-error" variant="error">
          {props.error}
        </Text>
      )}

      <div className={styles.actions}>
        <Button
          testId="setup-token-back"
          variant="flat"
          size="md"
          onClick={props.onBack}
        >
          Back
        </Button>
        <Button
          testId="setup-token-submit"
          variant="primary"
          size="md"
          type="submit"
          disabled={!props.canSubmit}
        >
          Connect
        </Button>
      </div>
      <Text testId="setup-token-store-note" variant="meta">
        Stored in {props.secretStoreName}, never in a file.
      </Text>
    </form>
  );
}
