import { useEffect, useState } from 'react';
import { plural } from '../../shared/format';
import {
  ATLASSIAN_API_TOKEN_URL,
  siteHost,
} from '../../shared/jira-connection';
import type { Platform } from '../../shared/window-frame';
import appIcon from '../../../assets/icons/icon.svg';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { SetupLayout } from '../layouts/SetupLayout';
import { SetupConnectedPresenter } from '../presenters/SetupConnectedPresenter';
import { SetupConnectPresenter } from '../presenters/SetupConnectPresenter';
import { SetupTokenPresenter } from '../presenters/SetupTokenPresenter';
import { SetupWaitingPresenter } from '../presenters/SetupWaitingPresenter';
import { DialogTitleBarContainer } from './DialogTitleBarContainer';

const SECRET_STORE: Record<Platform, string> = {
  macos: 'your Keychain',
  windows: 'Windows Credential Manager',
  linux: 'your system keyring',
};

/** The Connect-to-Jira flow. Every step is driven by the `jira.connection` store. */
export function SetupContainer() {
  const connection = useStore('jira.connection');
  const { platform } = usePlatform();

  const [site, setSite] = useState('');
  const [email, setEmail] = useState('');
  const [apiToken, setApiToken] = useState('');

  // Prefill from main's draft (last used site and email) when the form opens.
  const draft =
    connection.status === 'token-entry' ? connection.draft : undefined;
  useEffect(() => {
    if (!draft) return;
    setSite((value) => value || draft.site);
    setEmail((value) => value || draft.email);
  }, [draft]);

  // Don't keep the token in this window once main has it.
  useEffect(() => {
    if (connection.status === 'connected') setApiToken('');
  }, [connection.status]);

  const step = (() => {
    switch (connection.status) {
      case 'start':
        return (
          <SetupConnectPresenter
            iconSrc={appIcon}
            onConnect={
              connection.browser
                ? () => runCommand('jira.signIn', undefined)
                : undefined
            }
            onCreateToken={() => runCommand('jira.createToken', undefined)}
            onEnterToken={() => runCommand('jira.enterToken', undefined)}
            error={connection.error}
          />
        );
      case 'browser':
        return (
          <SetupWaitingPresenter
            title="Continue in your browser"
            lead="Approve Jira Assistant on Atlassian's page. The browser sends you back here automatically."
            actions={{
              onReopen: () => runCommand('jira.reopenBrowser', undefined),
              onCancel: () => runCommand('jira.cancelSignIn', undefined),
            }}
          />
        );
      case 'token-entry':
        return (
          <SetupTokenPresenter
            site={site}
            email={email}
            apiToken={apiToken}
            onSiteChange={setSite}
            onEmailChange={setEmail}
            onApiTokenChange={setApiToken}
            canSubmit={
              site.trim() !== '' &&
              email.trim() !== '' &&
              apiToken.trim() !== ''
            }
            onSubmit={() =>
              runCommand('jira.connectWithToken', { site, email, apiToken })
            }
            onBack={() => runCommand('jira.backToStart', undefined)}
            onOpenTokenPage={() =>
              runCommand('app.openExternal', { url: ATLASSIAN_API_TOKEN_URL })
            }
            secretStoreName={SECRET_STORE[platform]}
            error={connection.error}
          />
        );
      case 'verifying':
        return (
          <SetupWaitingPresenter
            title="Connecting"
            lead="Finishing up with Atlassian."
          />
        );
      case 'connected': {
        const { summary } = connection;
        return (
          <SetupConnectedPresenter
            account={connection.account}
            site={siteHost(connection.site.url, connection.site.name)}
            projects={
              summary
                ? summary.projects.join(', ') || 'None with open work'
                : 'Loading…'
            }
            assigned={
              summary
                ? `${plural(summary.openAssigned, 'open issue')}`
                : 'Loading…'
            }
            onOpen={() => runCommand('app.openMainWindow', undefined)}
          />
        );
      }
    }
  })();

  return (
    <SetupLayout
      titleBar={<DialogTitleBarContainer title="JiraAssistant" />}
      step={step}
    />
  );
}
