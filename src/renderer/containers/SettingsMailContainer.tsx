import { useState } from 'react';
import { formatAgo } from '../../shared/format';
import {
  BACKFILL_DAYS,
  GMAIL_SETUP_URL,
  labelName,
  type MailSettings,
  type MailStatus,
} from '../../shared/mail';
import type { MailPart } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { InlineInput } from '../primitives';
import { cleanIpcError } from '../view/ipcError';
import { SettingsSelectContainer } from './SettingsSelectContainer';

const errorText = (error: unknown) =>
  cleanIpcError(error instanceof Error ? error.message : String(error));

/** The status row's line: connected, checking, the last check, or why not. */
function statusLine(status: MailStatus, now: number) {
  if (!status.account) return { tone: 'muted' as const, text: 'Not set up' };
  if (status.error) return { tone: 'bad' as const, text: status.error };
  if (status.syncing) return { tone: 'muted' as const, text: 'Checking…' };
  const checked = status.lastSyncAt
    ? ` · checked ${formatAgo(status.lastSyncAt, now)}`
    : '';
  return status.connected
    ? { tone: 'ok' as const, text: `Reading ${status.account}${checked}` }
    : { tone: 'muted' as const, text: `Not reached yet${checked}` };
}

const openSetup = () =>
  void runCommand('app.openExternal', { url: GMAIL_SETUP_URL });

/**
 * One part of Settings › Mail: the Google account (Sign in with Google in
 * the browser, `mail.signIn`; the address once signed in; Sign in again
 * when Google refused it), how far back the first read goes, the status
 * with Check now, the labels to watch (`mail.setFolders`, from Gmail's
 * list, `mail.listFolders`) and the advanced OAuth client override
 * (`mail.setClient`). No password, server or port: Gmail is read through
 * its API with a read-only sign-in.
 */
export function SettingsMailContainer({
  part,
  label,
  saved,
  now,
}: {
  part: MailPart;
  label: string;
  /** Preference `mail`. */
  saved: MailSettings;
  now: number;
}) {
  const status = useStore('mail.status');
  const [failed, setFailed] = useState<string | null>(null);
  const [client, setClient] = useState<{ id: string; secret: string } | null>(
    null,
  );
  const folderMenu = useMenuButton();

  switch (part) {
    case 'account': {
      if (status.signingIn) {
        return (
          <>
            <SettingsStatusPresenter
              tone="muted"
              text="Waiting for the browser…"
            />
            <SettingsActionsPresenter
              actions={[
                {
                  label: 'Cancel',
                  onClick: () =>
                    void runCommand('mail.cancelSignIn', undefined),
                },
              ]}
            />
          </>
        );
      }
      const signIn = () => {
        setFailed(null);
        void runCommand('mail.signIn', {
          backfillDays: saved.backfillDays,
        }).catch((error: unknown) => setFailed(errorText(error)));
      };
      if (status.client === 'none') {
        return (
          <>
            <SettingsStatusPresenter
              tone="muted"
              text="An admin of your Google Workspace has to create Relay’s OAuth client first."
            />
            <SettingsActionsPresenter
              actions={[
                {
                  label: 'Setup steps',
                  icon: 'arrow-up-right',
                  onClick: openSetup,
                },
                {
                  label: 'Sign in with Google',
                  disabled: true,
                  title: 'No OAuth client in this build or under Advanced',
                  onClick: signIn,
                },
              ]}
            />
          </>
        );
      }
      const signedIn = status.account && !status.signInAgain;
      return (
        <>
          {failed && <SettingsStatusPresenter tone="bad" text={failed} />}
          {status.account && (
            <SettingsStatusPresenter
              tone={signedIn ? 'ok' : 'bad'}
              text={
                signedIn ? status.account : `${status.account} · signed out`
              }
            />
          )}
          <SettingsActionsPresenter
            actions={
              signedIn
                ? []
                : [
                    {
                      label: status.account
                        ? 'Sign in again'
                        : 'Sign in with Google',
                      onClick: signIn,
                    },
                  ]
            }
          />
        </>
      );
    }

    case 'backfill':
      return (
        <SettingsSelectContainer
          label={label}
          options={BACKFILL_DAYS.map((days) => ({
            value: days as number,
            label: `${days} days`,
          }))}
          value={saved.backfillDays}
          onSelect={(days) => void runCommand('mail.setBackfillDays', { days })}
        />
      );

    case 'status': {
      const line = statusLine(status, now);
      return (
        <>
          <SettingsStatusPresenter tone={line.tone} text={line.text} />
          {status.account && !status.signInAgain && (
            <SettingsActionsPresenter
              actions={[
                {
                  label: 'Check now',
                  onClick: () => void runCommand('mail.sync', undefined),
                },
              ]}
            />
          )}
        </>
      );
    }

    case 'folders': {
      const watched = saved.labels;
      const toggle = (path: string) => {
        const next = watched.includes(path)
          ? watched.filter((name) => name !== path)
          : [...watched, path];
        // At least one label: the last one stays.
        if (next.length > 0) {
          void runCommand('mail.setFolders', { folders: next });
        }
      };
      const open = async () => {
        const listed =
          (status.account
            ? await runCommand('mail.listFolders', undefined).catch(() => [])
            : []) ?? [];
        const paths = [
          ...new Set([...watched, ...listed.map((folder) => folder.path)]),
        ];
        const entries: MenuEntry[] = [
          ...(listed.length === 0
            ? [
                {
                  header: status.account
                    ? 'Gmail not reached: only the labels you watch'
                    : 'Sign in first to list your labels',
                },
              ]
            : []),
          ...paths.map((path): MenuEntry => ({
            label: listed.find((f) => f.path === path)?.name ?? path,
            checked: watched.includes(path),
            enabled: !!status.account,
            run: () => toggle(path),
          })),
        ];
        await folderMenu.show(entries);
      };
      return (
        <SettingsSelectPresenter
          label={label}
          value={watched.map(labelName).join(', ')}
          open={folderMenu.open}
          buttonRef={folderMenu.buttonRef}
          onOpen={() => void open()}
        />
      );
    }

    case 'client': {
      const draft = client ?? {
        id: saved.clientId,
        secret: saved.clientSecret,
      };
      const dirty =
        draft.id.trim() !== saved.clientId ||
        draft.secret.trim() !== saved.clientSecret;
      const save = () => {
        setClient(null);
        void runCommand('mail.setClient', {
          clientId: draft.id,
          clientSecret: draft.secret,
        });
      };
      return (
        <>
          <InlineInput
            variant="control"
            label="Client ID"
            value={draft.id}
            placeholder={
              status.client === 'build' && !saved.clientId
                ? 'The one Relay was built with'
                : '….apps.googleusercontent.com'
            }
            onChange={(id) => setClient({ ...draft, id })}
          />
          <InlineInput
            variant="control"
            label="Client secret"
            value={draft.secret}
            placeholder="Client secret"
            onChange={(secret) => setClient({ ...draft, secret })}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && dirty) save();
            }}
          />
          <SettingsActionsPresenter
            actions={[{ label: 'Save', disabled: !dirty, onClick: save }]}
          />
        </>
      );
    }
  }
}
