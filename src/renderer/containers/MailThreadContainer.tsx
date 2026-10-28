import { COMMANDS } from '../../shared/commands';
import { useState } from 'react';
import { formatAge } from '../../shared/format';
import {
  addressName,
  isSuggestedLink,
  type MailLink,
  type MailLinkTarget,
  type MailMessage,
  type MailThreadDetail,
} from '../../shared/mail';
import { useInbox } from '../data/useInbox';
import { useMailThread } from '../data/useMail';
import { runCommand } from '../hooks/useCommands';
import { menuTriggers, useContextMenu } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useMailActions } from '../hooks/useMailActions';
import { useMailCursor } from '../hooks/useMailCursor';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  MarkedTextPresenter,
  ThreadEntryPresenter,
  type ThreadEntryBody,
} from '../presenters/ThreadEntryPresenter';
import {
  Loader,
  RailItem,
  RailSection,
  StatePill,
  type MenuPoint,
  type RailAction,
} from '../primitives';
import {
  attachmentsText,
  linkMeta,
  messageRuns,
  subjectRuns,
  opensIssue,
} from '../view/mailShape';
import { ruleNote } from './InboxDetailContainer';
import { RailListContainer } from './RailListContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';

/**
 * The Mail page's side panel: the open thread, its links (Confirm and
 * Dismiss for what's only suggested), then each message as plain text,
 * oldest first, its evidence marked. Never HTML: main hands windows text
 * only (docs/plans/email.md › Messages and threads).
 */
export function MailThreadContainer() {
  const [cursor] = useMailCursor();
  if (!cursor.current) return <EmptyPanelPresenter kind="thread" />;
  return <MailThread key={cursor.current} id={cursor.current} />;
}

function MailThread({ id }: { id: string }) {
  const thread = useMailThread(id);
  const phase = useLoaderVisible(thread.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (!thread.data) {
    return (
      <MessagePresenter
        title="Thread not found"
        detail="It may have been removed with the mail stored here."
      />
    );
  }
  return <MailThreadBody thread={thread.data} />;
}

function MailThreadBody({ thread }: { thread: MailThreadDetail }) {
  const now = useNow();
  const { platform, shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const mail = useMailActions();
  // Why the thread is in Inbox (its words quoted), and what rules propose.
  const inbox = useInbox().data;
  const inboxItem = inbox?.items.find((i) => i.id === `mail:${thread.id}`);
  const proposals = (inbox?.items ?? []).filter(
    (i) => i.ask?.proposal?.threadId === thread.id,
  );

  const targetOf = (link: MailLink): MailLinkTarget => ({
    threadId: thread.id,
    targetKind: link.targetKind,
    targetId: link.targetId,
  });
  const confirm = (link: MailLink) =>
    void runCommand('mail.confirmLink', targetOf(link));
  const dismiss = (link: MailLink) =>
    void runCommand('mail.dismissLink', targetOf(link));
  const open = (link: MailLink) => {
    if (opensIssue(link)) {
      void runCommand('issue.open', { key: link.targetId });
    }
  };

  const links = thread.allLinks.filter((link) => link.state !== 'dismissed');
  const next = links.find(isSuggestedLink);
  const confirmKeys = shortcutFor('mail.confirmLink');
  const dismissKeys = shortcutFor('mail.dismissLink');
  /** A suggestion's own Confirm and Dismiss; the first one's keys say so. */
  const suggestionActions = (link: MailLink): RailAction[] => {
    const keys = (shortcut: string | undefined) =>
      link === next && shortcut ? ` (${shortcut})` : '';
    return [
      {
        label: 'Confirm',
        title: `Link to ${link.targetId}${keys(confirmKeys)}`,
        onClick: () => confirm(link),
      },
      {
        label: 'Dismiss',
        title: `Dismiss ${link.targetId}${keys(dismissKeys)}`,
        onClick: () => dismiss(link),
      },
    ];
  };
  const linkMenu = (link: MailLink, at: MenuPoint | undefined) =>
    void openMenu(
      [
        { header: link.targetId },
        ...(opensIssue(link)
          ? [{ label: `Open ${link.targetId}`, run: () => open(link) }]
          : []),
        ...(isSuggestedLink(link)
          ? [{ label: 'Confirm Link', run: () => confirm(link) }]
          : []),
        {
          label: isSuggestedLink(link) ? 'Dismiss' : 'Remove Link',
          run: () => dismiss(link),
        },
      ],
      at,
    );

  const messageMenu = (message: MailMessage, at?: MenuPoint) => {
    setMenuFor(message.id);
    void openMenu(
      [
        {
          label: 'Copy Text',
          enabled: !!message.text,
          run: () =>
            void runCommand('app.copyText', { text: message.text ?? '' }),
        },
        {
          label: 'Copy Sender’s Address',
          enabled: !!message.from,
          run: () =>
            void runCommand('app.copyText', {
              text: message.from?.address ?? '',
            }),
        },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  const bodyOf = (message: MailMessage): ThreadEntryBody => {
    if (message.removed) {
      return { kind: 'text', text: 'Message no longer available' };
    }
    if (message.text === null) {
      return {
        kind: 'text',
        text:
          message.intake === 'picked'
            ? 'Not read yet.'
            : 'Not read: no intake rule picked it.',
      };
    }
    return { kind: 'marked', runs: messageRuns(message) };
  };

  const recipients = (message: MailMessage) =>
    [
      message.to.length > 0 && `To ${message.to.map(addressName).join(', ')}`,
      message.cc.length > 0 && `Cc ${message.cc.map(addressName).join(', ')}`,
    ]
      .filter(Boolean)
      .join(' · ');

  const rows: ThreadRow[] = thread.messages.map((message, index) => {
    const actor = message.sent
      ? 'You'
      : message.from
        ? addressName(message.from)
        : 'Unknown sender';
    const menu = (at?: MenuPoint) => messageMenu(message, at);
    return {
      id: message.id,
      menu,
      draw: (focused) => (
        <ThreadEntryPresenter
          actor={actor}
          text={index === 0 ? 'wrote' : 'replied'}
          time={formatAge(message.date, now)}
          note={recipients(message) || undefined}
          body={bodyOf(message)}
          footnote={
            message.attachments.length > 0
              ? `Attached: ${attachmentsText(message)}`
              : undefined
          }
          dim={message.removed}
          menuLabel="Message options"
          menuOpen={menuFor === message.id}
          onContextMenu={menuTriggers(menu).onContextMenu}
          onMenu={menu}
          linkFor={linkFor}
          focused={focused}
          separated={index > 0}
        />
      ),
    };
  });

  return (
    <DetailPanelLayout
      name="mail-thread"
      header={
        <EditorHeaderPresenter
          icon="mail"
          title={<MarkedTextPresenter runs={subjectRuns(thread)} />}
          saved={false}
          tools={[
            {
              icon: 'arrow-up-right',
              label: COMMANDS['mail.openInGmail'].title,
              shortcut: shortcutFor('mail.openInGmail'),
              onClick: () =>
                void runCommand('mail.openInGmail', { id: thread.id }),
            },
            ...(platform === 'macos'
              ? [
                  {
                    icon: 'mail' as const,
                    label: COMMANDS['mail.openInMail'].title,
                    shortcut: shortcutFor('mail.openInMail'),
                    onClick: () =>
                      void runCommand('mail.openInMail', { id: thread.id }),
                  },
                ]
              : []),
          ]}
        />
      }
      body={
        <>
          {inboxItem && (
            <IssueReasonPresenter
              reason={ruleNote(inboxItem)}
              actions={[
                {
                  label: 'Done',
                  shortcut: shortcutFor('mail.markDone'),
                  onClick: () => mail.done(thread.id),
                },
              ]}
            />
          )}
          {proposals.map((item) => {
            const { id, text, proposal } = item.ask!;
            return (
              <IssueReasonPresenter
                key={id}
                ask={{
                  text,
                  note: 'Proposed by a rule: nothing changes until you approve it.',
                }}
                actions={[
                  {
                    label: 'Approve',
                    onClick: () => mail.approve(id, proposal!),
                  },
                  {
                    label: 'Edit',
                    onClick: () => mail.editProposal(proposal!),
                  },
                  {
                    label: 'Dismiss',
                    onClick: () => mail.dismiss(id, proposal!),
                  },
                ]}
              />
            );
          })}
          {links.length > 0 && (
            <RailSection title="Linked" count={links.length}>
              <RailListContainer<MailLink>
                items={links}
                getKey={(link) => `${link.targetKind}:${link.targetId}`}
                getLabel={(link) => link.targetId}
                label="Linked"
                renderItem={(link, state) => (
                  <RailItem
                    label={link.targetId}
                    mono={opensIssue(link)}
                    pill={
                      isSuggestedLink(link) && (
                        <StatePill tone="muted">Suggested</StatePill>
                      )
                    }
                    meta={linkMeta(link)}
                    {...(isSuggestedLink(link)
                      ? { actions: suggestionActions(link) }
                      : {})}
                    interactive={opensIssue(link)}
                    focused={state.focused}
                  />
                )}
                onOpen={open}
                onMenu={linkMenu}
              />
            </RailSection>
          )}
          {thread.removed ? (
            <MessagePresenter
              title="Message no longer available"
              detail="It was deleted or is under no watched label now; its links stay."
            />
          ) : (
            <ThreadListContainer label="Messages" rows={rows} outerScroll />
          )}
        </>
      }
    />
  );
}
