import { useState } from 'react';
import { commitEmailsOf } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { SetupGitEmailPresenter } from '../presenters/SetupGitEmailPresenter';

/**
 * The commit email setup step (docs/plans/setup.md): a linked repository has
 * no git user.email, so the user says which emails their commits are by,
 * prefilled with the Jira account's. Continue keeps them in Relay
 * (`repos.setCommitEmails`); git's config is never changed.
 */
export function SetupGitEmailContainer() {
  const prefs = useStore('app.preferences');
  const connection = useStore('jira.connection');
  const accountEmail =
    connection.status === 'connected' ? (connection.account.email ?? '') : '';
  const [value, setValue] = useState(() => prefs?.commitEmails || accountEmail);
  const emails = commitEmailsOf({ commitEmails: value });

  return (
    <SetupGitEmailPresenter
      value={value}
      onChange={setValue}
      canContinue={emails.length > 0}
      onSkip={() => runCommand('setup.skip', { step: 'gitEmail' })}
      onContinue={async () => {
        await runCommand('repos.setCommitEmails', { emails });
        await runCommand('setup.complete', { step: 'gitEmail' });
      }}
    />
  );
}
