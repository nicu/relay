// How mail looks (docs/plans/email.md › UI): a thread's row on the Mail
// page (its chips and linked keys), a message's text with its evidence
// marked, and a link's words. Shared by the Mail page, its side panel and
// an issue's Conversations.

// The cleaner alone, not the whole analyzer: the window only re-cuts the
// text the stored analysis read.
import { clean } from '../../shared/analysis/clean';
import type { Analysis, Span } from '../../shared/analysis/types';
import { parseIsoDate } from '../../shared/calendar';
import { formatAge, formatBytes, formatDay } from '../../shared/format';
import {
  addressName,
  isSuggestedLink,
  type MailLink,
  type MailMessage,
  type MailThreadDetail,
  type MailThreadFacts,
  type MailThreadSummary,
} from '../../shared/mail';

/** A row's signal chip: `Action`, `Urgent`, `Due Fri`. */
export interface MailChipView {
  id: string;
  label: string;
  tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted';
  /** Its tooltip: the asking sentence, the deadline. */
  title?: string;
}

/** Keys a link names: issues and epics, the ones that open. */
const KEY_KINDS = new Set(['issue', 'epic']);

/** The issue keys a thread is linked to (not suggestions), tier 1 first. */
export const linkedKeys = (links: MailLink[]) =>
  links
    .filter((link) => KEY_KINDS.has(link.targetKind) && !isSuggestedLink(link))
    .map((link) => link.targetId);

/** Whether the thread still asks something of the user. */
export const asksYou = (thread: MailThreadSummary) =>
  !!thread.openAction && thread.answeredAt === null;

/** `Due Fri`, `Due 14 Nov`; overdue in red. */
function dueChip(due: string, now: number): MailChipView {
  const day = parseIsoDate(due).getTime();
  const today = new Date(now).setHours(0, 0, 0, 0);
  return {
    id: 'due',
    label: `Due ${formatDay(day)}`,
    tone: day < today ? 'bad' : 'muted',
    title: day < today ? 'Overdue' : undefined,
  };
}

/** The row's chips, in reading order: Action, urgency, Due. */
export function threadChips(
  thread: MailThreadSummary,
  now: number,
): MailChipView[] {
  const chips: MailChipView[] = [];
  if (asksYou(thread)) {
    chips.push({
      id: 'action',
      label: 'Action',
      tone: 'sel',
      title: thread.openAction?.evidence,
    });
  }
  if (thread.urgency === 'high') {
    chips.push({ id: 'urgency', label: 'Urgent', tone: 'bad' });
  }
  if (thread.due) chips.push(dueChip(thread.due, now));
  return chips;
}

/**
 * An Assistant context's linked mail, as the model gets it (facts, no
 * words): `2 conversations · action required · due Fri, 30 Oct`.
 */
export function mailFactsLine(threads: MailThreadFacts[]) {
  const due = threads
    .flatMap((thread) => (thread.due ? [thread.due] : []))
    .sort()[0];
  return [
    threads.length === 1 ? '1 conversation' : `${threads.length} conversations`,
    threads.some((thread) => thread.actionRequired) ? 'action required' : '',
    due ? `due ${formatDay(parseIsoDate(due))}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A thread's row: who wrote last, the subject, the gist, the age. */
export function threadRow(thread: MailThreadSummary, now: number) {
  return {
    sender: thread.from ? addressName(thread.from) : 'Unknown sender',
    subject: thread.subject || '(no subject)',
    gist: thread.removed
      ? 'Message no longer available'
      : (thread.gist?.join(' ') ?? ''),
    age: formatAge(thread.lastAt, now),
  };
}

/** What a run of a message's text is: plain, or evidence of a kind. */
export type MailMarkTone = 'turn' | 'info' | 'sel';

export interface MailTextRun {
  text: string;
  mark?: MailMarkTone;
  /** The mark's tooltip ("Asks you", "Deadline", "PAY-12"). */
  title?: string;
}

interface Marked extends Span {
  tone: MailMarkTone;
  title: string;
}

/** A reading's evidence, the subject's too: the asking sentence, the deadline, the references. */
function marksOf(analysis: Analysis): Marked[] {
  return [
    ...(analysis.actionRequired.value === 'yes'
      ? analysis.actionRequired.evidence.map((span) => ({
          ...span,
          tone: 'turn' as const,
          title: 'Asks you',
        }))
      : []),
    ...(analysis.due
      ? [{ ...analysis.due.evidence, tone: 'info' as const, title: 'Deadline' }]
      : []),
    ...analysis.references.map((ref) => ({
      ...ref.evidence,
      tone: 'sel' as const,
      title: ref.id,
    })),
  ];
}

/** `text` in runs, `marks` marked; spans that don't match it are left out. */
function markRuns(text: string, marks: Marked[]): MailTextRun[] {
  const fitting = marks
    .filter(
      (span) =>
        span.end > span.start && text.slice(span.start, span.end) === span.text,
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const runs: MailTextRun[] = [];
  let at = 0;
  for (const span of fitting) {
    // Overlaps: the earlier (and longer) span keeps the words.
    if (span.start < at) continue;
    if (span.start > at) runs.push({ text: text.slice(at, span.start) });
    runs.push({
      text: text.slice(span.start, span.end),
      mark: span.tone,
      title: span.title,
    });
    at = span.end;
  }
  if (at < text.length) runs.push({ text: text.slice(at) });
  return runs;
}

/**
 * A message's text in runs, its evidence marked: the asking sentence, the
 * deadline, the references. The analysis reads the cleaned text (quotes
 * and signature gone), so that's what shows once it's there; spans that no
 * longer match the text are left unmarked.
 */
export function messageRuns(message: MailMessage): MailTextRun[] {
  const raw = message.text ?? '';
  const analysis = message.analysis;
  if (!analysis) return raw ? [{ text: raw }] : [];
  return analysisRuns(clean(raw).text, analysis);
}

/** Cleaned text in runs, the analysis's evidence in the body marked. */
export const analysisRuns = (cleaned: string, analysis: Analysis) =>
  markRuns(
    cleaned,
    marksOf(analysis).filter((span) => !span.inSubject),
  );

/**
 * The thread's subject in runs, marked with the evidence each message's
 * analysis found in its own subject (`inSubject`), moved to where the
 * thread's bare subject sits in it (after `Re:` or a tag).
 */
export function subjectRuns(thread: MailThreadDetail): MailTextRun[] {
  if (!thread.subject) return [{ text: '(no subject)' }];
  const marks: Marked[] = [];
  for (const message of thread.messages) {
    const offset = message.subject.indexOf(thread.subject);
    if (!message.analysis || offset < 0) continue;
    for (const span of marksOf(message.analysis)) {
      if (!span.inSubject || span.start < offset) continue;
      marks.push({
        ...span,
        start: span.start - offset,
        end: span.end - offset,
      });
    }
  }
  return markRuns(thread.subject, marks);
}

/** `report.pdf · 120 KB, notes.txt · 2 KB`. */
export const attachmentsText = (message: MailMessage) =>
  message.attachments
    .map((file) => `${file.name} · ${formatBytes(file.size)}`)
    .join(', ');

const TIER_WORDS: Record<number, string> = {
  1: 'Named',
  2: 'Likely',
  3: 'Possible',
};

/** The words a similar issue shares with the mail (tier 3's evidence). */
const sharedWords = (link: MailLink) => {
  const text = (link.evidence as { text?: unknown } | null)?.text;
  return link.tier === 3 && typeof text === 'string' ? text : '';
};

/**
 * A link's quiet words: `Named`, `Likely`, `Confirmed`; a similar issue
 * says what it shares: `Shares phishing, scam, security`.
 */
export function linkMeta(link: MailLink) {
  if (link.state === 'confirmed') return 'Confirmed';
  const shared = sharedWords(link);
  if (shared) return `Shares ${shared}`;
  return TIER_WORDS[link.tier] ?? 'Possible';
}

/** Whether a link names something that opens as an issue. */
export const opensIssue = (link: MailLink) => KEY_KINDS.has(link.targetKind);
