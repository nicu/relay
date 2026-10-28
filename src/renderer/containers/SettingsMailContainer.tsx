import { useState } from 'react';
import { formatAgo } from '../../shared/format';
import {
  BACKFILL_DAYS,
  type MailSettings,
  type MailStatus,
} from '../../shared/mail';
import type { MailPart } from '../../shared/settings';
import { createLocalStore, useLocalStore } from '../hooks/localStore';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { InlineInput } from '../primitives';
import { cleanIpcError } from '../view/ipcError';
import { SettingsSelectContainer } from './SettingsSelectContainer';

/**
 * The connection as typed, until Test & connect sends it: the account's
 * rows share it (null: nothing typed, the saved settings stand). The app
 * password never goes here: it stays in its own row until sent.
 */
type MailDraft = Pick<MailSettings, 'host' | 'port' | 'user' | 'backfillDays'>;
const draftStore = createLocalStore<MailDraft | null>(null);

const editDraft = (saved: MailSettings, change: Partial<MailDraft>) =>
  draftStore.set({
    host: saved.host,
    port: saved.port,
    user: saved.user,
    backfillDays: saved.backfillDays,
    ...draftStore.get(),
    ...change,
  });

const errorText = (error: unknown) =>
  cleanIpcError(error instanceof Error ? error.message : String(error));

/** The status row's line: connected, syncing, the last check, or why not. */
function statusLine(status: MailStatus, now: number) {
  if (!status.account) return { tone: 'muted' as const, text: 'Not set up' };
  if (status.error) return { tone: 'bad' as const, text: status.error };
  if (status.syncing) return { tone: 'muted' as const, text: 'Checking…' };
  const checked = status.lastSyncAt
    ? ` · checked ${formatAgo(status.lastSyncAt, now)}`
    : '';
  return status.connected
    ? { tone: 'ok' as const, text: `Connected as ${status.account}${checked}` }
    : { tone: 'muted' as const, text: `Not connected now${checked}` };
}

/**
 * One part of Settings › Mail: the server, user and how far back to read
 * (typed into the window), the app password with Test & connect (it sends
 * them all, `mail.connect`, which tests first and saves only what works),
 * the status with Check now, and the folders to watch (`mail.setFolders`,
 * from the server's list, `mail.listFolders`). TLS only: nothing turns it
 * off.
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
  const draft = useLocalStore(draftStore) ?? saved;
  const [password, setPassword] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const folderMenu = useMenuButton();

  switch (part) {
    case 'server':
      return (
        <>
          <InlineInput
            variant="control"
            label={label}
            value={draft.host}
            placeholder="imap.example.com"
            onChange={(host) => editDraft(saved, { host })}
          />
          <InlineInput
            variant="number"
            inputMode="numeric"
            label="Port"
            // Empty while retyped; Test & connect falls back to 993.
            value={draft.port ? String(draft.port) : ''}
            min={1}
            max={65535}
            onChange={(text) => {
              const port = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
              editDraft(saved, {
                port: Number.isFinite(port) && port < 65536 ? port : 0,
              });
            }}
          />
        </>
      );

    case 'user':
      return (
        <InlineInput
          variant="control"
          label={label}
          value={draft.user}
          placeholder="you@example.com"
          onChange={(user) => editDraft(saved, { user })}
        />
      );

    case 'backfill':
      return (
        <SettingsSelectContainer
          label={label}
          options={BACKFILL_DAYS.map((days) => ({
            value: days as number,
            label: `${days} days`,
          }))}
          value={draft.backfillDays}
          onSelect={(backfillDays) => editDraft(saved, { backfillDays })}
        />
      );

    case 'password': {
      const connect = () => {
        if (!draft.host.trim() || !draft.user.trim() || !password) {
          setFailed('Fill in the server, user name and app password first.');
          return;
        }
        setConnecting(true);
        setFailed(null);
        void runCommand('mail.connect', {
          host: draft.host,
          port: draft.port || 993,
          user: draft.user,
          password,
          folders: saved.folders,
          backfillDays: draft.backfillDays,
        }).then(
          () => {
            // Sent once: it lives in the keychain now, never here.
            setPassword('');
            setConnecting(false);
            draftStore.set(null);
          },
          (error: unknown) => {
            setConnecting(false);
            setFailed(errorText(error));
          },
        );
      };
      return (
        <>
          <InlineInput
            variant="control"
            type="password"
            label={label}
            value={password}
            placeholder={status.account ? 'Stored in the keychain' : ''}
            onChange={setPassword}
            onKeyDown={(event) => {
              if (event.key === 'Enter') connect();
            }}
          />
          {connecting ? (
            <SettingsStatusPresenter tone="muted" text="Testing…" />
          ) : (
            <>
              {failed && <SettingsStatusPresenter tone="bad" text={failed} />}
              <SettingsActionsPresenter
                actions={[{ label: 'Test & connect', onClick: connect }]}
              />
            </>
          )}
        </>
      );
    }

    case 'status': {
      const line = statusLine(status, now);
      return (
        <>
          <SettingsStatusPresenter tone={line.tone} text={line.text} />
          {status.account && (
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
      const watched = saved.folders;
      const toggle = (path: string) => {
        const next = watched.includes(path)
          ? watched.filter((folder) => folder !== path)
          : [...watched, path];
        // At least one folder: the last one stays.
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
                    ? 'Not connected: only the folders you watch'
                    : 'Connect first to list your folders',
                },
              ]
            : []),
          ...paths.map((path): MenuEntry => ({
            label: listed.find((f) => f.path === path)?.name ?? path,
            meta:
              listed.find((f) => f.path === path)?.specialUse === '\\Sent'
                ? 'your replies'
                : undefined,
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
          value={watched.join(', ')}
          open={folderMenu.open}
          buttonRef={folderMenu.buttonRef}
          onOpen={() => void open()}
        />
      );
    }
  }
}
