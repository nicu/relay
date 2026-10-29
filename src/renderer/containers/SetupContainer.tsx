import { useEffect, useState } from 'react';
import { ATLASSIAN_API_TOKEN_URL } from '../../shared/jira-connection';
import type { Platform } from '../../shared/window-frame';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { SetupLayout } from '../layouts/SetupLayout';
import { SetupConnectPresenter } from '../presenters/SetupConnectPresenter';
import { SetupTokenPresenter } from '../presenters/SetupTokenPresenter';
import { SetupWaitingPresenter } from '../presenters/SetupWaitingPresenter';
import { DialogTitleBarContainer } from './DialogTitleBarContainer';
import { SetupGitEmailContainer } from './SetupGitEmailContainer';
import { SetupProjectsContainer } from './SetupProjectsContainer';

const SECRET_STORE: Record<Platform, string> = {
  macos: 'your Keychain',
  windows: 'Windows Credential Manager',
  linux: 'your system keyring',
};

/**
 * The Connect-to-Jira flow, driven by the `jira.connection` store; once
 * connected, the setup steps that are needed (`setup.flow`).
 */
export function SetupContainer() {
  const connection = useStore('jira.connection');
  const flow = useStore('setup.flow');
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
            lead="Approve Relay on Atlassian's page. The browser sends you back here automatically."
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
      // Connected: a needed step, else main opens the app and closes this
      // window.
      case 'connected':
        if (flow?.queue[0] === 'projects') return <SetupProjectsContainer />;
        if (flow?.queue[0] === 'gitEmail') return <SetupGitEmailContainer />;
        if (flow?.checking)
          return (
            <SetupWaitingPresenter
              title="Setting up"
              lead="Finding the projects your work is in."
            />
          );
        return (
          <SetupWaitingPresenter
            title="Connecting"
            lead="Finishing up with Atlassian."
          />
        );
      case 'verifying':
        return (
          <SetupWaitingPresenter
            title="Connecting"
            lead="Finishing up with Atlassian."
          />
        );
    }
  })();

  return (
    <SetupLayout
      titleBar={<DialogTitleBarContainer title="Relay" />}
      step={step}
    />
  );
}
