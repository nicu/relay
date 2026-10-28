// How mail looks (docs/plans/email.md › UI): a thread's row on the Mail
// page (its chips and linked keys), a message's text with its evidence
// marked, and a link's words. Shared by the Mail page, its side panel and
// an issue's Conversations.

// The cleaner alone, not the whole analyzer: the window only re-cuts the
// text the stored analysis read.
import { clean } from '../../shared/analysis/clean';
import type { Span } from '../../shared/analysis/types';
import { parseIsoDate } from '../../shared/calendar';
import { formatAge, formatBytes, formatDay } from '../../shared/format';
import {
  addressName,
  isSuggestedLink,
  type MailLink,
  type MailMessage,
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
  const text = clean(raw).text;
  const marks: Marked[] = [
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
  ]
    .filter(
      (span) =>
        !span.inSubject &&
        span.end > span.start &&
        text.slice(span.start, span.end) === span.text,
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const runs: MailTextRun[] = [];
  let at = 0;
  for (const span of marks) {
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

/** A link's quiet words: `Named`, `Likely · suggested`, `Confirmed`. */
export function linkMeta(link: MailLink) {
  if (link.state === 'confirmed') return 'Confirmed';
  const tier = TIER_WORDS[link.tier] ?? 'Possible';
  return isSuggestedLink(link) ? `${tier} · suggested` : tier;
}

/** Whether a link names something that opens as an issue. */
export const opensIssue = (link: MailLink) => KEY_KINDS.has(link.targetKind);
