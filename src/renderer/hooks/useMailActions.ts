import type { InboxProposal } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import {
  threadProposalText,
  type MailLink,
  type MailThreadSummary,
} from '../../shared/mail';
import { defaultIssueType } from '../../shared/new-issue';
import { useMutation } from '../data/useMutation';
import { prefillComment } from './useCommentPrefill';
import { runCommand } from './useCommands';
import type { MenuPoint } from '../primitives';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueCandidates } from './useIssueCandidates';

const linked = (links: MailLink[], kind: string) =>
  links.find(
    (l) =>
      l.targetKind === kind && (l.state === 'auto' || l.state === 'confirmed'),
  )?.targetId;

/** The issue a thread's Comment goes on: its first linked one (tier 1 or confirmed). */
export const commentTarget = (thread: MailThreadSummary | undefined) =>
  thread ? linked(thread.links, 'issue') : undefined;

const projectOf = (key: string | undefined) =>
  key ? /^([A-Z][A-Z0-9_]+)-\d+$/.exec(key)?.[1] : undefined;

/**
 * What the Mail page, a thread's panel and Inbox do with a thread and its
 * proposals (docs/plans/email.md › Proposals): the flows by hand (a draft
 * issue, a comment, a link, Done) and a proposal's Approve, Edit and
 * Dismiss. Every change is a mutation, so it's undoable.
 */
export function useMailActions() {
  const draft = useMutation('mailIssueDraft');
  const addLink = useMutation('mailLinkAdd');
  const markDone = useMutation('mailMarkDone');
  const approve = useMutation('mailProposalApprove');
  const dismiss = useMutation('mailProposalDismiss');
  const candidates = useIssueCandidates();
  const openMenu = useContextMenu();

  /**
   * A draft from the thread, linked to it and opened to edit: in the
   * project and epic its links point to, else the usual project.
   */
  const createIssue = async (thread: MailThreadSummary) => {
    const issueKey = linked(thread.links, 'issue');
    const epicKey = linked(thread.links, 'epic') ?? null;
    const options = await runCommand('issues.createOptions', {
      projectKey: projectOf(issueKey) ?? projectOf(epicKey ?? undefined),
    });
    const type = options ? defaultIssueType(options.types) : null;
    if (!options?.projectKey || !type) {
      // Nothing to make it in yet: the New issue form asks.
      void runCommand('issue.create', undefined);
      return;
    }
    const key = await runCommand('issues.newDraftKey', undefined);
    if (!key) return;
    const { title, body } = threadProposalText(thread);
    await draft.run({
      threadId: thread.id,
      key,
      projectKey: options.projectKey,
      type,
      summary: title,
      description: body,
      epicKey,
    });
    void runCommand('issue.open', { key });
  };

  /** The linked issue's comment box, opened with the thread's words. */
  const comment = (thread: MailThreadSummary) => {
    const key = commentTarget(thread);
    if (!key) return;
    // The box takes it (and focus) as the issue shows.
    prefillComment(key, threadProposalText(thread).body);
    void runCommand('issue.open', { key });
  };

  /** The `#` menu's issues; the pick links the thread to it. */
  const link = (thread: MailThreadSummary, at?: MenuPoint) => {
    const pick = (issue: Issue) =>
      void addLink.run({ threadId: thread.id, key: issue.key });
    const known = new Set(thread.links.map((l) => l.targetId));
    const entries: MenuEntry[] = [
      { header: 'Link to issue' },
      ...candidates.issues
        .filter((issue) => !known.has(issue.key))
        .map((issue) => candidates.row(issue, pick)),
    ];
    void openMenu(entries, at, {
      ...candidates.options(pick),
      label: 'Link to issue',
    });
  };

  const done = (threadId: string) => void markDone.run({ threadId });

  /**
   * A proposal's Edit: its text or draft opened first. `shown`: the
   * proposal's issue is the one on screen (Inbox's panel), so its comment
   * box takes the text where it is.
   */
  const editProposal = (proposal: InboxProposal, shown = false) => {
    const { key } = proposal;
    switch (proposal.kind) {
      case 'createIssue':
        if (key) void runCommand('issue.open', { key });
        return;
      case 'comment':
        if (!key) return;
        prefillComment(key, proposal.text ?? '');
        if (!shown) void runCommand('issue.open', { key });
        return;
      case 'link':
        void runCommand('mail.openThread', { id: proposal.threadId });
        return;
      case 'move':
        if (key) void runCommand('issue.changeStatus', { key });
        return;
      case 'setField':
        if (key) void runCommand('issue.open', { key });
        return;
    }
  };

  return {
    createIssue,
    comment,
    link,
    done,
    approve: (id: string, proposal: InboxProposal) =>
      void approve.run({ id, key: proposal.key ?? '' }),
    dismiss: (id: string, proposal: InboxProposal) =>
      void dismiss.run({ id, key: proposal.key ?? '' }),
    editProposal,
    /** Approve's error (Jira can't take the move, a field Relay can't set). */
    approveError: approve.error,
  };
}
