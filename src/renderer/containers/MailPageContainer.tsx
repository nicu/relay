import { useEffect, useMemo, type KeyboardEvent } from 'react';
import { COMMANDS } from '../../shared/commands';
import { plural } from '../../shared/format';
import { MAIL_LIST_KEYS, viewCommandForKeyPress } from '../../shared/keymap';
import {
  isSuggestedLink,
  type MailLinkTarget,
  type MailThreadSummary,
} from '../../shared/mail';
import { mailIntakeRule } from '../../shared/rules/factory';
import { isMailRule } from '../../shared/rules/model';
import { useMailThreads } from '../data/useMail';
import { useRules } from '../data/useRules';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  useContextMenu,
  useMenuButton,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useListHints } from '../hooks/useListHints';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { commentTarget, useMailActions } from '../hooks/useMailActions';
import { useMailCursor } from '../hooks/useMailCursor';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { MailThreadRowPresenter } from '../presenters/MailThreadRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader, type SegmentedOption } from '../primitives';
import { asksYou, linkedKeys, threadChips, threadRow } from '../view/mailShape';
import { KeyHintsContainer } from './KeyHintsContainer';
import { VirtualListContainer } from './VirtualListContainer';

type MailFilter = 'all' | 'action';

const FILTERS: SegmentedOption<MailFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'action', label: 'Action' },
];

/** A thread's first link waiting for Confirm or Dismiss. */
export function firstSuggestion(
  thread: MailThreadSummary | undefined,
): MailLinkTarget | null {
  const link = thread?.links.find(isSuggestedLink);
  return thread && link
    ? {
        threadId: thread.id,
        targetKind: link.targetKind,
        targetId: link.targetId,
      }
    : null;
}

/**
 * Mail (docs/plans/email.md › UI): the threads intake picked, newest first,
 * one row each, as Inbox lists its items. The open thread follows the
 * cursor and shows in the side panel (`MailThreadContainer`); ⌥L and ⌥K
 * confirm or dismiss its first suggested link.
 */
export function MailPageContainer() {
  const threads = useMailThreads();
  const status = useStore('mail.status');
  const now = useNow();
  const { platform, keymap, acceleratorFor } = usePlatform();
  const { hint, hints } = useListHints();
  const [cursor, setCursor] = useMailCursor();
  const [filter, setFilter] = usePersistentState<MailFilter>(
    'relay.mail.filter',
    'all',
  );
  const rowHeight = useTokenPx('--inbox-row-h');
  const mailMenu = useMenuButton();
  const openMenu = useContextMenu();
  const linkFor = useIssueLinks();
  const confirm = useMutation('mailLinkConfirm');
  const dismiss = useMutation('mailLinkDismiss');
  const mail = useMailActions();

  const all = useMemo(() => threads.data ?? [], [threads.data]);
  const rules = useRules();
  const hasIntake = (rules.data?.rules ?? []).some((entry) =>
    isMailRule(entry.rule),
  );
  // Envelopes seen in the watched labels: what an intake rule would choose from.
  const seen = status.folders
    .filter((folder) => folder.role === 'watch')
    .reduce((sum, folder) => sum + folder.messages, 0);
  const shown = useMemo(
    () => (filter === 'action' ? all.filter(asksYou) : all),
    [all, filter],
  );
  const current = all.find((thread) => thread.id === cursor.current);

  // The open thread is always a shown row: the first, or none.
  useEffect(() => {
    if (!threads.data) return;
    if (shown.some((thread) => thread.id === cursor.current)) return;
    setCursor({ current: shown[0]?.id ?? null });
  }, [threads.data, shown, cursor.current]);

  const keys = current ? linkedKeys(current.links) : [];
  usePaletteContext(
    current
      ? {
          kinds: keys.length > 0 ? ['mailThread', 'issue'] : ['mailThread'],
          count: 1,
          title: current.subject,
          issueKeys: keys,
        }
      : null,
  );

  // A link named (the side panel's buttons), else the open thread's first
  // suggestion (⌥L, ⌥K, ⌘K). Confirm is there while one waits; Dismiss
  // while the thread has any link (the panel's Remove Link).
  const targetOf = (params: MailLinkTarget | undefined) =>
    params ?? firstSuggestion(current);
  useCommandHandler(
    'mail.confirmLink',
    (params) => {
      const target = targetOf(params);
      if (target) void confirm.run(target);
    },
    !!firstSuggestion(current),
  );
  useCommandHandler(
    'mail.dismissLink',
    (params) => {
      const target = targetOf(params);
      if (target) void dismiss.run(target);
    },
    (current?.links.length ?? 0) > 0,
  );

  // The flows by hand, on the thread named (a row's menu) or the open one.
  const threadOf = (params: { id: string } | undefined) =>
    params ? all.find((thread) => thread.id === params.id) : current;
  useCommandHandler(
    'mail.createIssue',
    (params) => {
      const thread = threadOf(params);
      if (thread) void mail.createIssue(thread);
    },
    !!current,
  );
  useCommandHandler(
    'mail.comment',
    (params) => {
      const thread = threadOf(params);
      if (thread) mail.comment(thread);
    },
    !!commentTarget(current),
  );
  useCommandHandler(
    'mail.link',
    (params) => {
      const thread = threadOf(params);
      if (thread) mail.link(thread);
    },
    !!current,
  );
  useCommandHandler(
    'mail.markDone',
    (params) => {
      const thread = threadOf(params);
      if (thread) mail.done(thread.id);
    },
    !!current,
  );

  const openThread = (id: string) => {
    setCursor({ current: id });
    void runCommand('view.showInspector', undefined);
  };

  const openMailMenu = () =>
    void mailMenu.show([
      {
        label: COMMANDS['mail.sync'].title,
        accelerator: acceleratorFor('mail.sync'),
        enabled: !!status.account,
        run: () => void runCommand('mail.sync', undefined),
      },
      {
        label: `${COMMANDS['rules.resort'].title}…`,
        accelerator: acceleratorFor('rules.resort'),
        run: () => void runCommand('rules.resort', undefined),
      },
      { separator: true },
      {
        label: 'Edit Intake Rules…',
        run: () => void runCommand('nav.open', { page: 'rules' }),
      },
      {
        label: 'Mail Settings…',
        run: () => void runCommand('settings.open', { section: 'mail' }),
      },
    ]);

  const rowMenu = (
    thread: MailThreadSummary,
    at: { x: number; y: number } | undefined,
  ) => {
    const suggestion = firstSuggestion(thread);
    const entries: MenuEntry[] = [
      { header: thread.subject || '(no subject)' },
      { label: 'Open', accelerator: 'Enter', run: () => openThread(thread.id) },
      ...linkedKeys(thread.links).map((key): MenuEntry => ({
        label: `Open ${key}`,
        run: () => void runCommand('issue.open', { key }),
      })),
      ...(suggestion
        ? [
            { separator: true } as const,
            {
              label: `Confirm Link to ${suggestion.targetId}`,
              accelerator: acceleratorFor('mail.confirmLink'),
              run: () => void confirm.run(suggestion),
            },
            {
              label: `Dismiss ${suggestion.targetId}`,
              accelerator: acceleratorFor('mail.dismissLink'),
              run: () => void dismiss.run(suggestion),
            },
          ]
        : []),
      { separator: true },
      {
        label: COMMANDS['mail.markDone'].title,
        accelerator: acceleratorFor('mail.markDone'),
        run: () => mail.done(thread.id),
      },
      {
        label: COMMANDS['mail.createIssue'].title,
        accelerator: acceleratorFor('mail.createIssue'),
        run: () => void mail.createIssue(thread),
      },
      {
        label: COMMANDS['mail.comment'].title,
        accelerator: acceleratorFor('mail.comment'),
        enabled: !!commentTarget(thread),
        run: () => mail.comment(thread),
      },
      {
        label: COMMANDS['mail.link'].title,
        accelerator: acceleratorFor('mail.link'),
        run: () => mail.link(thread, at),
      },
      { separator: true },
      {
        label: COMMANDS['mail.openInGmail'].title,
        accelerator: acceleratorFor('mail.openInGmail'),
        run: () => void runCommand('mail.openInGmail', { id: thread.id }),
      },
      ...(platform === 'macos'
        ? [
            {
              label: COMMANDS['mail.openInMail'].title,
              accelerator: acceleratorFor('mail.openInMail'),
              run: () => void runCommand('mail.openInMail', { id: thread.id }),
            },
          ]
        : []),
      { separator: true },
      {
        label: 'Copy Subject',
        run: () => void runCommand('app.copyText', { text: thread.subject }),
      },
    ];
    void openMenu(entries, at);
  };

  // The thread's keys (⌥L, ⌥K) while the list has focus: on the open thread.
  const onKeyDown = (event: KeyboardEvent) => {
    const command = viewCommandForKeyPress(
      event,
      platform,
      MAIL_LIST_KEYS,
      keymap,
    );
    if (!command) return false;
    event.preventDefault();
    void runCommand(command, undefined as never);
    return true;
  };

  const keyHints = hints(
    [
      ...hint('mail.markDone', 'Done'),
      ...hint('mail.comment', 'Comment'),
      ...hint('mail.createIssue', 'Issue'),
      ...hint('mail.confirmLink', 'Link'),
      ...hint('mail.dismissLink', 'Dismiss'),
      ...hint('mail.openInGmail', 'Gmail'),
      ...hint('mail.sync', 'Check mail'),
    ],
    false,
  );

  const header = (
    <ListPageHeaderPresenter
      title="Mail"
      count={all.length}
      menuLabel="Mail"
      menuOpen={mailMenu.open}
      menuButtonRef={mailMenu.buttonRef}
      onOpenMenu={openMailMenu}
      filterLabel="Show threads"
      filters={FILTERS}
      filter={filter}
      onFilterChange={setFilter}
    />
  );

  const phase = useLoaderVisible(threads.status === 'loading');
  let body;
  if (phase !== 'content') {
    body = phase === 'loader' && <Loader size="page" label="Loading Mail" />;
  } else if (!status.account) {
    body = (
      <MessagePresenter
        title="Mail isn’t connected"
        detail="Relay reads the Gmail labels you pick, read-only, and never changes your mailbox."
        action={{
          label: 'Sign In to Gmail…',
          onClick: () => void runCommand('settings.open', { section: 'mail' }),
        }}
      />
    );
  } else if (threads.status === 'error' && !threads.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load Mail"
        detail={threads.error}
        tone="error"
      />
    );
  } else if (all.length === 0 && rules.data && !hasIntake) {
    const labels = status.folders
      .filter((folder) => folder.role === 'watch')
      .map((folder) => folder.path);
    body = (
      <MessagePresenter
        title="No intake rule yet"
        detail={`Relay has seen ${plural(seen, 'message')} in the labels you watch and read none: an intake rule (When mail arrives) picks which ones it reads. Start from one that reads them all, then narrow it to a sender or domain.`}
        action={{
          label: 'New Intake Rule…',
          onClick: () =>
            void runCommand('rules.openDraft', {
              rule: mailIntakeRule(labels.length > 0 ? labels : ['INBOX']),
              title: 'New intake rule',
            }),
        }}
      />
    );
  } else if (all.length === 0) {
    body = (
      <MessagePresenter
        title="No mail picked yet"
        detail="Relay reads only the messages an intake rule (When mail arrives) picks."
        action={{
          label: 'Open Rules',
          onClick: () => void runCommand('nav.open', { page: 'rules' }),
        }}
      />
    );
  } else {
    body = (
      <KeyedListLayout
        list={
          <VirtualListContainer<MailThreadSummary>
            items={shown}
            getKey={(thread) => thread.id}
            estimateSize={() => rowHeight}
            getLabel={(thread) => thread.subject}
            multiple={false}
            selection={
              cursor.current ? new Set([cursor.current]) : new Set<string>()
            }
            onSelectionChange={(next) => {
              const id = [...next][0];
              if (id) setCursor({ current: id });
            }}
            onActivate={(ids) => ids[0] && openThread(ids[0])}
            onKeyDown={onKeyDown}
            onItemContextMenu={rowMenu}
            label="Mail"
            empty={<MessagePresenter title="Nothing asks you anything" />}
            renderItem={(thread, state) => (
              <MailThreadRowPresenter
                {...threadRow(thread, now)}
                chips={threadChips(thread, now)}
                keys={linkedKeys(thread.links)}
                asksYou={asksYou(thread)}
                open={thread.id === cursor.current}
                focused={state.focused}
                linkFor={linkFor}
              />
            )}
          />
        }
        keys={<KeyHintsContainer hints={keyHints} />}
      />
    );
  }

  return <IssuesViewLayout header={header} body={body} />;
}
