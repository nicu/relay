// A capture as its panel and the rail draw it (docs/plans/capture.md): the
// facts read from it, its words (a chat's messages under who said them),
// the issues it names and what was made of it. Plain text only.

import {
  actionText,
  captureDate,
  captureWho,
  readEmailHeaders,
  SOURCE_LABELS,
  type Capture,
  type CaptureSummary,
} from '../../shared/capture';
import { formatAge } from '../../shared/format';

/** One block of a capture's words: a paragraph, or a chat's message. */
export interface CaptureBlock {
  who?: string;
  at?: string;
  text: string;
}

export interface CaptureView {
  facts: { label: string; value: string }[];
  blocks: CaptureBlock[];
  /** Issue keys its text names that it isn't linked to. */
  named: string[];
  /** "Commented on NW-112", "Saved to knowledge". */
  made: string[];
}

/** Its words without a copied email's header block, as blocks. */
function blocksOf(capture: Capture): CaptureBlock[] {
  if (capture.meta.lines?.length) {
    return capture.meta.lines.map((line) => ({
      who: line.who,
      ...(line.at ? { at: line.at } : {}),
      text: line.text,
    }));
  }
  const body =
    capture.source === 'email'
      ? (readEmailHeaders(capture.text)?.body ?? capture.text)
      : capture.text;
  return body
    .split(/\n\s*\n/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ text }));
}

export function captureView(capture: Capture): CaptureView {
  const { meta } = capture;
  const who = captureWho(capture);
  const facts = [
    { label: 'Source', value: SOURCE_LABELS[capture.source] },
    ...(who ? [{ label: meta.from ? 'From' : 'People', value: who }] : []),
    ...(meta.to ? [{ label: 'To', value: meta.to }] : []),
    ...(meta.subject ? [{ label: 'Subject', value: meta.subject }] : []),
    { label: 'Date', value: captureDate(capture) },
  ];
  return {
    facts,
    blocks: blocksOf(capture),
    named: capture.keys.filter((key) => key !== capture.issueKey),
    made: capture.actions.map(actionText),
  };
}

/** A rail row: its title, and where from, who and when. */
export function captureRowView(capture: CaptureSummary, now: number) {
  return {
    id: capture.id,
    label: capture.title,
    meta: [
      SOURCE_LABELS[capture.source],
      capture.who,
      formatAge(capture.createdAt, now),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
