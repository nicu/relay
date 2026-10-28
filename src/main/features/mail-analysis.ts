// Mail through the analyzer, the rules and Inbox (docs/plans/email.md ›
// Messages and threads, Rules and Inbox). Each picked message is analysed
// when its body is stored (tier 3 included), its references kept as the
// thread's links (tier 1 at once, the others as suggestions), decided once
// by the message rules, and its thread rolled up again. Inbox shows one
// item per thread a rule sent there: Done clears it, so does the user's
// reply; the first connect's read never notifies. `mail.reanalyse` runs it
// all again over the stored mail.

import { ANALYZER_VERSION, type Analysis } from '../../shared/analysis';
import { topics } from '../../shared/data/topics';
import type { InboxMail } from '../../shared/data/inbox';
import { mailInboxRule } from '../../shared/rules/factory';
import { isMessageRule } from '../../shared/rules/model';
import {
  addressDomain,
  addressName,
  type MailMessage,
} from '../../shared/mail';
import { rollUp } from '../analysis/thread';
import type { AppContext } from '../core/context';
import type { MailInboxInput } from '../data/inbox';
import { createIssueRepository } from '../db/issues';
import type { StoredEnvelope } from '../db/mail';
import { propose, type ProposalDeps } from '../mail/proposals';
import {
  decideMessage,
  messageRules,
  type MessageDecision,
} from '../rules/message';
import { textFacts, workContext } from '../rules/facts';
import type { PendingNotification } from '../rules/service';
import type { SyncEngine } from '../sync/engine';
import type { AnalysisFeature } from './analysis';
import type { InboxFeature } from './inbox';
import type { MailService } from './mail';

/** Messages analysed per turn of the event loop by `mail.reanalyse`. */
const REANALYSE_PER_TICK = 25;

const lower = (text: string) => text.trim().toLowerCase();

export function registerMailAnalysis(
  context: AppContext,
  deps: {
    mail: MailService;
    analysis: AnalysisFeature;
    inbox: InboxFeature;
    sync: SyncEngine;
  },
): void {
  const { commands, stores, settings } = context;
  const { analysis, inbox, sync } = deps;
  const repo = deps.mail.repository;
  const proposals: ProposalDeps = {
    rules: inbox.rules,
    mail: repo,
    issues: createIssueRepository(context.db),
    mutations: () => inbox.mutations,
    commands,
    changed: (changed) => sync.changed(changed),
  };

  /** The user's own addresses: the account's. */
  const myAddresses = () => {
    const account = repo.account();
    return account ? [lower(account.address)] : [];
  };
  const isMine = (address: string | undefined, mine: string[]) =>
    !!address && mine.includes(lower(address));

  // What changed waits for the end of the turn: a backfill of a hundred
  // messages announces once, and notifies once.
  const touched = new Set<string>();
  let pending: PendingNotification[] = [];
  let flushing = false;
  const flush = () => {
    flushing = false;
    for (const threadId of touched) rollUpThread(threadId);
    touched.clear();
    const batch = pending;
    pending = [];
    if (batch.length > 0) inbox.notify(batch);
    sync.changed([topics.mail(), topics.inbox()]);
  };
  const later = () => {
    if (flushing) return;
    flushing = true;
    setImmediate(flush);
  };

  /** A thread's roll-up from its messages; whether it changed. */
  const rollUpThread = (threadId: string) => {
    const detail = repo.threadDetail(threadId);
    if (!detail) return false;
    const mine = myAddresses();
    const next = rollUp({
      messages: detail.messages,
      mine: (m: MailMessage) => m.sent || isMine(m.from?.address, mine),
      answeredAt: detail.answeredAt,
      doneThrough:
        inbox.inbox.states().get(`mail:${threadId}`)?.clearedThrough ?? null,
    });
    // Suggestions follow the analyses: one no message makes any more goes.
    repo.dropStaleSuggestions(
      threadId,
      detail.messages.flatMap((m) =>
        (m.analysis?.references ?? []).map((r) => `${r.kind}:${r.id}`),
      ),
    );
    const before = JSON.stringify([
      detail.openAction,
      detail.urgency,
      detail.tone,
      detail.due,
      detail.gist,
      detail.refs,
    ]);
    const after = JSON.stringify([
      next.openAction,
      next.urgency,
      next.tone,
      next.due,
      next.gist,
      next.refs,
    ]);
    if (before === after) return false;
    repo.setRollUp(threadId, next);
    return true;
  };

  /** How the message reached the user: To, Cc, else (Bcc, a list) bcc. */
  const addressedOf = (envelope: StoredEnvelope, mine: string[]) => {
    if (mine.length === 0) return undefined;
    if (envelope.to.some((a) => isMine(a.address, mine))) return 'to';
    if (envelope.cc.some((a) => isMine(a.address, mine))) return 'cc';
    return 'bcc';
  };

  /** Where the message rules put a message now; nothing is stored. */
  const decide = (
    envelope: StoredEnvelope,
    read: Analysis,
    mine: string[],
  ): MessageDecision => {
    // The user's own message never asks them anything.
    if (isMine(envelope.from?.address, mine)) {
      return { level: 'hidden', ruleIds: [], notify: [], propose: [] };
    }
    const thread = repo.threadDetail(envelope.threadId);
    const linkedIssues = (thread?.links ?? [])
      .filter(
        (l) =>
          l.targetKind === 'issue' &&
          (l.state === 'auto' || l.state === 'confirmed'),
      )
      .map((l) => l.targetId);
    const from = envelope.from ? addressName(envelope.from) : 'Someone';
    const prefs = stores.get('app.preferences');
    return decideMessage(
      messageRules(inbox.rules.list()),
      {
        mail: {
          folder: envelope.folder,
          ...(envelope.from ? { from: envelope.from } : {}),
          to: envelope.to,
          cc: envelope.cc,
          subject: envelope.subject,
        },
        text: textFacts(read, analysis.service.vocabulary()),
        linkedIssues,
      },
      {
        me: settings.get('jira.account')?.id ?? '',
        now: Date.now(),
        work: workContext(prefs),
      },
      { from, subject: envelope.subject },
    );
  };

  /**
   * One message through the analyzer, its thread's links and the message
   * rules. `decide`: rules decide it again even when they already had
   * (`mail.reanalyse`); `quiet`: nothing notifies.
   */
  const process = (
    id: string,
    options: { quiet: boolean; decide: boolean },
  ) => {
    const row = repo.messageToAnalyse(id);
    if (!row) return;
    const { envelope, text } = row;
    const mine = myAddresses();
    const base = analysis.context();
    const addressed = addressedOf(envelope, mine);
    const read = analysis.service.analyse(
      'mail',
      id,
      {
        kind: 'mail',
        text,
        subject: envelope.subject,
        sentAt: envelope.sentAt,
        ...base,
        me: { ...base.me, emails: mine },
        ...(addressed ? { addressedToMe: addressed } : {}),
      },
      { similar: true },
    );
    // Development builds: how the message was read, signal by signal.
    context.log.debug('mail.analysis', envelope.subject || '(no subject)', {
      messageId: id,
      cleaned: read.cleaned,
      actionRequired: read.actionRequired,
      urgency: read.urgency,
      tone: read.tone,
      due: read.due ?? null,
      dates: read.dates,
      keywords: read.keywords,
      mainIdeas: read.mainIdeas.map((span) => span.text),
      references: read.references,
    });
    repo.addLinks(
      envelope.threadId,
      read.references.map((r) => ({
        targetKind: r.kind,
        targetId: r.id,
        tier: r.tier,
        evidence: r.evidence,
      })),
    );
    touched.add(envelope.threadId);
    later();

    if (!options.decide && repo.levelOf(id) !== null) return;
    const decision = decide(envelope, read, mine);
    repo.setLevel(id, decision.level, decision.ruleIds);
    context.log.debug('mail.rules', envelope.subject || '(no subject)', {
      messageId: id,
      level: decision.level,
      rules: decision.ruleIds,
      proposals: decision.propose.map((p) => ({
        ruleId: p.ruleId,
        kind: p.action.kind,
      })),
      quiet: options.quiet,
    });
    // The first connect's read and a re-analysis never propose, nor notify.
    if (options.quiet) return;
    for (const { ruleId, action, index } of decision.propose) {
      void propose(proposals, {
        ruleId,
        action,
        index,
        messageId: id,
        threadId: envelope.threadId,
        ideas: read.mainIdeas.map((span) => span.text),
        ...(envelope.from ? { from: envelope.from } : {}),
        date: envelope.sentAt,
        references: read.references,
      })
        .then((skipped) => {
          if (skipped)
            context.log.info('mail.rules', 'Proposal skipped', {
              messageId: id,
              ruleId,
              reason: skipped,
            });
        })
        .catch((error: unknown) =>
          console.error('Could not propose from a message:', error),
        );
    }
    // Notify for Inbox items: a message a rule sends there, unless a
    // rule's Notify already says it; Only Notify rules: those alone.
    const notes: PendingNotification[] = decision.notify.map((n) => ({
      title: n.title,
      ...(n.body ? { body: n.body } : {}),
      ruleId: n.ruleId,
    }));
    if (
      decision.level === 'needs_me' &&
      notes.length === 0 &&
      stores.get('app.preferences').notifyFor === 'inbox'
    ) {
      const from = envelope.from ? addressName(envelope.from) : 'Someone';
      notes.push({
        title: envelope.subject || '(no subject)',
        body: `${from} ${read.actionRequired.value === 'yes' ? 'asks you' : 'wrote'}${
          envelope.from ? ` · ${addressDomain(envelope.from.address)}` : ''
        }`,
        ruleId: decision.ruleIds[0] ?? '',
      });
    }
    pending.push(...notes);
  };

  const safely = (id: string, options: { quiet: boolean; decide: boolean }) => {
    try {
      process(id, options);
    } catch (error) {
      console.error('Could not analyse a message:', error);
      context.log.error('mail.analysis', 'Could not analyse a message', {
        messageId: id,
        error,
      });
    }
  };

  deps.mail.onMailStored((id, info) =>
    safely(id, { quiet: info.initial, decide: false }),
  );
  deps.mail.onMailDropped((ids) => {
    const threads = repo.threadsOf(ids);
    analysis.service.drop('mail', ids);
    // Read again later (picked again), it's decided again.
    repo.clearLevels(ids);
    for (const id of threads) touched.add(id);
    later();
  });

  /** The threads message rules sent to Inbox, one item each (features/inbox). */
  const mailItems = (): MailInboxInput[] => {
    const account = repo.account();
    if (!account) return [];
    const messages = repo.inboxMessages(account.id);
    if (messages.length === 0) return [];
    const threads = new Map(repo.listThreads(account.id).map((t) => [t.id, t]));
    const latest = new Map<string, (typeof messages)[number]>();
    for (const message of messages) {
      const thread = threads.get(message.threadId);
      // The user's reply answered what came before it.
      if (!thread || (thread.answeredAt ?? -Infinity) >= message.sentAt) {
        continue;
      }
      latest.set(message.threadId, message);
    }
    const reads = analysis.service.many(
      'mail',
      [...latest.values()].map((m) => m.id),
    );
    return [...latest.values()].map((message) => {
      const thread = threads.get(message.threadId)!;
      const read = reads.get(message.id);
      const keys = [
        ...new Set([
          ...thread.links
            .filter(
              (l) =>
                l.targetKind === 'issue' &&
                (l.state === 'auto' || l.state === 'confirmed'),
            )
            .map((l) => l.targetId),
          ...(thread.refs ?? [])
            .filter((r) => r.kind === 'issue' && r.tier === 1)
            .map((r) => r.id),
        ]),
      ];
      const asking =
        thread.openAction?.evidence ??
        (read?.actionRequired.value === 'yes'
          ? read.actionRequired.evidence[0]?.text
          : undefined);
      const keyEvidence = read?.references.find((r) => r.tier === 1)?.evidence
        .text;
      const mail: InboxMail = {
        threadId: thread.id,
        subject: thread.subject,
        ...(message.from ? { from: message.from } : {}),
        messageId: message.id,
        asks: !!thread.openAction,
        ...(thread.due ? { due: thread.due } : {}),
        keys,
        evidence: [
          ...new Set(
            [asking, read?.due?.evidence.text, keyEvidence].filter(
              (t): t is string => !!t,
            ),
          ),
        ],
      };
      return { mail, at: message.sentAt, ruleId: message.ruleIds[0] };
    });
  };
  inbox.setMailItems(mailItems);
  // Threads change Inbox, as issues do.
  sync.relate((topic) => (topic === topics.mail() ? [topics.inbox()] : []));

  // Done on a thread's item, or the user's reply (found in Sent), ends its
  // open action too.
  sync.onChanged((changed) => {
    if (!changed.includes(topics.inbox()) && !changed.includes(topics.mail())) {
      return;
    }
    const account = repo.account();
    if (!account) return;
    const states = inbox.inbox.states();
    let moved = false;
    for (const thread of repo.listThreads(account.id)) {
      if (!thread.openAction) continue;
      const done = states.get(`mail:${thread.id}`)?.clearedThrough;
      if (done == null && thread.answeredAt === null) continue;
      if (rollUpThread(thread.id)) moved = true;
    }
    if (moved) queueMicrotask(() => sync.changed([topics.mail()]));
  });

  // An account connected for the first time gets mail's first Inbox rule
  // (action required → Inbox), unless a message rule is there already.
  let connected = !!stores.get('mail.status').account;
  stores.subscribe((id) => {
    if (id !== 'mail.status') return;
    const now = !!stores.get('mail.status').account;
    if (now && !connected) {
      const rules = inbox.rules.list();
      if (!rules.some(isMessageRule)) {
        inbox.rules.replaceAll([...rules, mailInboxRule()]);
        sync.changed([topics.rules()]);
      }
    }
    connected = now;
  });

  /**
   * Re-check (Re-check Inbox, rules changed): every analysed message
   * decided again by the message rules as they are now, from its stored
   * analysis. How many threads that brings to Inbox and takes out of it;
   * `dryRun` stores nothing. Quiet: nothing notifies or proposes.
   */
  const recheck = (dryRun: boolean) => {
    const mine = myAddresses();
    const before = new Map<string, boolean>();
    const after = new Map<string, boolean>();
    const moved: { id: string; decision: MessageDecision }[] = [];
    for (const id of repo.bodyIds()) {
      const row = repo.messageToAnalyse(id);
      const read = analysis.service.get('mail', id);
      if (!row || !read) continue;
      const thread = row.envelope.threadId;
      const was = repo.levelOf(id);
      const decision = decide(row.envelope, read, mine);
      before.set(thread, (before.get(thread) ?? false) || was === 'needs_me');
      after.set(
        thread,
        (after.get(thread) ?? false) || decision.level === 'needs_me',
      );
      if (was !== decision.level) moved.push({ id, decision });
    }
    let toInbox = 0;
    let fromInbox = 0;
    for (const [thread, now] of after) {
      if (now && !before.get(thread)) toInbox++;
      if (!now && before.get(thread)) fromInbox++;
    }
    if (!dryRun && moved.length > 0) {
      for (const { id, decision } of moved) {
        repo.setLevel(id, decision.level, decision.ruleIds);
      }
      for (const thread of repo.threadsOf(moved.map((m) => m.id))) {
        touched.add(thread);
      }
      later();
      context.log.info('mail.rules', 'Decided again', {
        messages: moved.length,
        toInbox,
        fromInbox,
      });
    }
    return { toInbox, fromInbox };
  };

  // Message rules changed (saved, toggled, imported…): stored mail follows.
  let decidedWith = JSON.stringify(messageRules(inbox.rules.list()));
  sync.onChanged((changed) => {
    if (!changed.includes(topics.rules())) return;
    const now = JSON.stringify(messageRules(inbox.rules.list()));
    if (now === decidedWith) return;
    decidedWith = now;
    recheck(false);
  });

  commands.handle('mail.recheck', (params) => recheck(!!params?.dryRun));

  /** These messages analysed and decided again, quietly, a few per tick. */
  const reanalyse = async (ids: string[]) => {
    for (let at = 0; at < ids.length; at += REANALYSE_PER_TICK) {
      for (const id of ids.slice(at, at + REANALYSE_PER_TICK)) {
        safely(id, { quiet: true, decide: true });
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  commands.handle('mail.reanalyse', async () => {
    analysis.service.rebuild();
    const ids = repo.bodyIds();
    await reanalyse(ids);
    return { messages: ids.length };
  });

  // At start: mail an older analyzer read is read again, so what it found
  // then (signals, suggestions) doesn't linger until Analyse Mail Again.
  setImmediate(() => {
    const outdated = repo
      .bodyIds()
      .filter(
        (id) => analysis.service.get('mail', id)?.version !== ANALYZER_VERSION,
      );
    if (outdated.length === 0) return;
    context.log.info('mail.analysis', 'Analysed again: a newer analyzer', {
      messages: outdated.length,
    });
    void reanalyse(outdated);
  });
}
