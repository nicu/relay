// The provider-neutral part of mail sync (docs/plans/email.md › Sync): an
// envelope stored in its thread, the user's replies kept when they answer
// a tracked thread, intake rules deciding which messages are read, bodies
// handed to the analyzer, and bodies let go when rules change. A provider
// (gmail/sync.ts, the unused imap sync.ts) reads the server and feeds it.

import type { DevLog } from '../core/dev-log';
import { randomUUID } from 'node:crypto';
import {
  addressDomain,
  type MailAddress,
  type MailServerFolder,
} from '../../shared/mail';
import type { Rule } from '../../shared/rules/model';
import { transaction, type Database } from '../db/database';
import type {
  MailAccountRow,
  MailFolderRow,
  MailRepository,
  StoredEnvelope,
} from '../db/mail';
import { envelopeFacts } from '../rules/facts';
import { intakeOf, type IntakeDecision } from '../rules/intake';
import {
  findThread,
  mergePeople,
  subjectKey,
  threadSubject,
} from './threading';

export const DAY_MS = 24 * 60 * 60_000;
/** Skipped envelopes of threads nothing picked are let go after this. */
export const SKIPPED_KEEP_MS = 90 * DAY_MS;

/** Told to the analyzer with each body stored (features/mail.ts › MailService). */
export interface MailStoredInfo {
  /**
   * Read on the first connect, from the days back: like a first Jira sync,
   * it never proposes or notifies.
   */
  initial: boolean;
}

/** An envelope as a provider read it, before threading. */
export interface MailEnvelope {
  messageId?: string;
  inReplyTo?: string;
  references: string[];
  from?: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  /** The Date header, else when the server got it. */
  date: number;
  size?: number;
  /** The server's thread id: Gmail's, IMAP's X-GM-THRID or THREADID. */
  threadId?: string;
}

/** Where an envelope is stored: its row id and its place in the folder. */
export interface EnvelopeKey {
  id: string;
  uidValidity: string;
  uid: number;
  /** Gmail's message id. */
  providerId?: string;
}

/**
 * The seam a provider fills (docs/plans/email.md › Decisions): Gmail now,
 * Microsoft Graph later. features/mail.ts drives it; it reads the server
 * and stores through MailCore.
 */
export interface MailSource {
  /** Starts reading the account set up; does nothing without one. */
  start(): void;
  /** Stops every timer and waits for the job running; nothing more is read until `start`. */
  stop(): Promise<void>;
  /** Reads what changed now. */
  syncNow(): Promise<void>;
  /** The network may be back, or the computer awake: read soon. */
  retryNow(): void;
  /** Intake rules changed: decide again, fetching newly picked bodies. */
  rulesChanged(): Promise<void>;
  /** The server's folders (Gmail's labels); none while it can't be reached. */
  serverFolders(): Promise<MailServerFolder[]>;
}

export interface MailCoreDeps {
  db: Database;
  repo: MailRepository;
  /** The intake rules that run, in list order (rules/intake.ts › intakeRules). */
  rules: () => Rule[];
  /** Mail's tables changed: the `mail` topic. */
  changed: () => void;
  /** A picked message's body was stored. */
  stored: (messageId: string, info: MailStoredInfo) => void;
  /** These messages lost their body: what was made from them goes too. */
  dropped: (messageIds: string[]) => void;
  /** The Jira site's host (`acme.atlassian.net`): its own mail is skipped. */
  jiraHost: () => string | undefined;
  /** The Logs page (development builds). */
  log?: DevLog;
}

/** The account's own addresses: not a shared person when threading. */
const ownAddresses = (account: MailAccountRow) =>
  new Set(account.user.includes('@') ? [account.user.toLowerCase()] : []);

const peopleOf = (e: MailEnvelope) => [
  ...(e.from ? [e.from] : []),
  ...e.to,
  ...e.cc,
];

export class MailCore {
  /**
   * The intake rules and Jira host last decided with (their JSON); none at
   * first, so the first `redecide` reads every stored envelope again.
   */
  private decidedWith = '';

  constructor(private deps: MailCoreDeps) {}

  private decidedKey(rules: Rule[]) {
    return JSON.stringify({ rules, jira: this.deps.jiraHost() ?? null });
  }

  /**
   * Intake for one envelope. Mail the Jira site sends itself (an issue
   * assigned, a comment) is never read: Relay has the change from Jira,
   * and reading it too would bring it to Inbox twice.
   */
  private decide(
    rules: Rule[],
    envelope: StoredEnvelope,
  ): IntakeDecision & {
    fromJira?: boolean;
  } {
    const host = this.deps.jiraHost();
    const from = envelope.from?.address;
    if (host && from && addressDomain(from) === host) {
      return { picked: false, fromJira: true };
    }
    return intakeOf(rules, envelopeFacts(envelope));
  }

  /** A watched folder's envelope, in its thread, waiting for intake. */
  storeEnvelope(
    account: MailAccountRow,
    folder: MailFolderRow,
    key: EnvelopeKey,
    envelope: MailEnvelope,
  ) {
    const { repo } = this.deps;
    const existing = repo.envelopeAt(folder.id, key.uidValidity, key.uid);
    if (existing && existing.removedAt === null) return;
    const people = peopleOf(envelope);
    const found =
      existing?.threadId ??
      findThread(
        {
          ...(envelope.threadId ? { providerId: envelope.threadId } : {}),
          ...(envelope.messageId ? { messageId: envelope.messageId } : {}),
          ...(envelope.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
          references: envelope.references,
          subject: envelope.subject,
          date: envelope.date,
          people,
        },
        repo.threadLookups(account.id),
        ownAddresses(account),
      );
    const thread = found ? repo.thread(found) : null;
    let threadId: string;
    if (thread) {
      threadId = thread.id;
      repo.touchThread(
        thread.id,
        Math.max(thread.lastAt, envelope.date),
        mergePeople(thread.participants, people),
      );
    } else {
      threadId = randomUUID();
      repo.createThread({
        id: threadId,
        accountId: account.id,
        subject: threadSubject(envelope.subject),
        subjectKey: subjectKey(envelope.subject),
        ...(envelope.threadId ? { providerId: envelope.threadId } : {}),
        participants: mergePeople([], people),
        lastAt: envelope.date,
      });
    }
    repo.putEnvelope({
      ...this.envelopeRow(account, folder, key, envelope, threadId),
      intake: 'pending',
    });
  }

  /**
   * A Sent envelope: kept only when it answers a thread Relay tracks (one
   * with a picked message), which it marks answered. True when kept.
   */
  storeReply(
    account: MailAccountRow,
    folder: MailFolderRow,
    key: EnvelopeKey,
    envelope: MailEnvelope,
  ): boolean {
    const { repo } = this.deps;
    const threadId = this.trackedThreadOf(account, envelope);
    if (!threadId) return false;
    const thread = repo.thread(threadId);
    if (thread) {
      repo.touchThread(
        threadId,
        Math.max(thread.lastAt, envelope.date),
        thread.participants,
      );
    }
    repo.putEnvelope({
      ...this.envelopeRow(account, folder, key, envelope, threadId),
      intake: 'skipped',
    });
    repo.setAnswered(threadId, envelope.date);
    return true;
  }

  /** The tracked thread a reply answers: the server's thread, else its references. */
  private trackedThreadOf(
    account: MailAccountRow,
    envelope: Pick<MailEnvelope, 'threadId' | 'inReplyTo' | 'references'>,
  ): string | undefined {
    const { repo } = this.deps;
    const lookups = repo.threadLookups(account.id);
    const related = [
      ...(envelope.inReplyTo ? [envelope.inReplyTo] : []),
      ...envelope.references,
    ];
    const threadId =
      (envelope.threadId ? lookups.byProvider(envelope.threadId) : undefined) ??
      (related.length > 0 ? lookups.byMessageIds(related) : undefined);
    return threadId && repo.isTracked(threadId) ? threadId : undefined;
  }

  private envelopeRow(
    account: MailAccountRow,
    folder: MailFolderRow,
    key: EnvelopeKey,
    envelope: MailEnvelope,
    threadId: string,
  ) {
    return {
      id: key.id,
      accountId: account.id,
      folderId: folder.id,
      uidValidity: key.uidValidity,
      uid: key.uid,
      ...(key.providerId ? { providerId: key.providerId } : {}),
      threadId,
      ...(envelope.messageId ? { messageId: envelope.messageId } : {}),
      ...(envelope.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
      references: envelope.references,
      ...(envelope.from ? { from: envelope.from } : {}),
      to: envelope.to,
      cc: envelope.cc,
      subject: envelope.subject,
      sentAt: envelope.date,
      ...(envelope.size !== undefined ? { size: envelope.size } : {}),
    };
  }

  /** Intake rules over the envelopes not decided yet. */
  decidePending(accountId: string) {
    const { repo } = this.deps;
    const rules = this.deps.rules();
    this.decidedWith = this.decidedKey(rules);
    let picked = 0;
    let skipped = 0;
    transaction(this.deps.db, () => {
      for (const envelope of repo.pending(accountId)) {
        const decision = this.decide(rules, envelope);
        repo.setIntake(
          envelope.id,
          decision.picked ? 'picked' : 'skipped',
          decision.ruleId ?? null,
        );
        if (decision.picked) picked++;
        else skipped++;
        this.deps.log?.debug(
          'mail.intake',
          decision.picked ? 'Picked' : 'Skipped',
          {
            subject: envelope.subject,
            from: envelope.from?.address,
            sentAt: new Date(envelope.sentAt).toISOString(),
            rule: decision.ruleId ?? null,
            ...(decision.fromJira && { why: 'Sent by the Jira site' }),
          },
        );
      }
    });
    this.logIntake(rules, picked, skipped);
  }

  /**
   * Rules changed: intake decides every stored envelope again. Newly
   * picked ones within the days back wait for their body; ones no longer
   * picked lose it (a linked thread keeps the envelope as its stub). False
   * when the rules are the ones last decided with.
   */
  redecide(account: MailAccountRow, backfillDays: number): boolean {
    const rules = this.deps.rules();
    const key = this.decidedKey(rules);
    if (key === this.decidedWith) return false;
    this.decidedWith = key;
    const { repo } = this.deps;
    const window = Date.now() - backfillDays * DAY_MS;
    const dropped: string[] = [];
    transaction(this.deps.db, () => {
      for (const envelope of repo.envelopes(account.id, 0)) {
        const decision = this.decide(rules, envelope);
        if (decision.picked) {
          if (envelope.intake === 'picked' || envelope.sentAt >= window) {
            repo.setIntake(envelope.id, 'picked', decision.ruleId ?? null);
          }
        } else if (envelope.intake !== 'skipped') {
          repo.setIntake(envelope.id, 'skipped', null);
          dropped.push(...repo.dropBodies([envelope.id]));
        }
      }
      repo.prune(account.id, Date.now() - SKIPPED_KEEP_MS);
    });
    this.deps.log?.info('mail.intake', 'Rules changed: decided again', {
      rules: rules.length,
      dropped: dropped.length,
    });
    this.tellDropped(dropped);
    this.deps.changed();
    return true;
  }

  /** One intake pass, summed up; with no intake rule, why nothing is read. */
  private logIntake(rules: Rule[], picked: number, skipped: number) {
    const log = this.deps.log;
    if (!log || picked + skipped === 0) return;
    if (rules.length === 0) {
      log.warn('mail.intake', 'No intake rule: nothing is read', { skipped });
    } else {
      log.info('mail.intake', 'Decided', {
        picked,
        skipped,
        rules: rules.length,
      });
    }
  }

  /** Bodies were stored: windows hear of it, then the analyzer reads each. */
  bodiesStored(ids: string[], initial: boolean) {
    if (ids.length === 0) return;
    this.deps.changed();
    for (const id of ids) {
      try {
        this.deps.stored(id, { initial });
      } catch (error) {
        console.warn('[mail] a stored-message hook failed', error);
      }
    }
  }

  tellDropped(ids: string[]) {
    if (ids.length === 0) return;
    try {
      this.deps.dropped(ids);
    } catch (error) {
      console.warn('[mail] a dropped-message hook failed', error);
    }
  }

  changed() {
    this.deps.changed();
  }
}
