// Cleaning before scoring, the same for every kind of text: quoted replies,
// signatures and footers go; code stays (for references) but is marked, so
// action, urgency, tone and main ideas skip it. Line by line with string
// tests and anchored patterns only: mail is written by strangers, and a
// crafted one must not stall main.

import { CLOSINGS, FOOTERS } from './lexicons/en';
import { MAX_TEXT } from './types';

export interface Cleaned {
  text: string;
  /** `[start, end)` ranges of `text` that are code, stack traces or logs. */
  code: [number, number][];
  cut: boolean;
  quotedDropped: boolean;
}

interface Line {
  text: string;
  code: boolean;
}

/** The text without quotes, signature and footers; code ranges marked. */
export function clean(raw: string): Cleaned {
  const cut = raw.length > MAX_TEXT;
  const lines = (cut ? raw.slice(0, MAX_TEXT) : raw)
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const kept: Line[] = [];
  let quotedDropped = false;
  let fence: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (fence) {
      kept.push({ text: line, code: true });
      if (t.startsWith(fence)) fence = undefined;
      continue;
    }
    const opens = fenceOf(t);
    if (opens) {
      fence = opens;
      kept.push({ text: line, code: true });
      continue;
    }
    if (quoteStarts(lines, i)) {
      quotedDropped = true;
      break;
    }
    if (t.startsWith('>')) {
      quotedDropped = true;
      continue;
    }
    if (line.trimEnd() === '--' || isSentFrom(t)) break;
    kept.push({ text: line, code: isCodeLine(t) });
  }
  return assemble(dropClosing(dropFooters(kept)), cut, quotedDropped);
}

/** The fence a line opens: ``` or a Jira `{code}` / `{noformat}`. */
function fenceOf(t: string) {
  if (t.startsWith('```')) return '```';
  const lower = t.toLowerCase();
  if (lower.startsWith('{code')) return '{code';
  if (lower.startsWith('{noformat')) return '{noformat';
  return undefined;
}

/** Where a quoted reply or forward begins: it and all after it go. */
function quoteStarts(lines: string[], i: number) {
  const t = lines[i].trim();
  if (t.startsWith('On ') && t.length < 300) {
    if (t.endsWith('wrote:')) return true;
    const next = lines[i + 1]?.trim() ?? '';
    if (next.endsWith('wrote:') && next.length < 120) return true;
  }
  const lower = t.toLowerCase();
  if (
    t.startsWith('-') &&
    (lower.includes('original message') || lower.includes('forwarded message'))
  ) {
    return true;
  }
  if (lower.startsWith('begin forwarded message')) return true;
  if (t.length >= 10 && /^_+$/.test(t)) {
    const next = lines.slice(i + 1, i + 3).find((l) => l.trim());
    if (next?.trim().startsWith('From:')) return true;
  }
  if (t.startsWith('From:')) {
    // Outlook's header block: From, then Sent/Date, To or Subject.
    let seen = 0;
    for (const l of lines.slice(i + 1, i + 6)) {
      if (/^(Sent|Date|To|Cc|Subject):/.test(l.trim())) seen++;
    }
    if (seen >= 2) return true;
  }
  return false;
}

const isSentFrom = (t: string) =>
  t.startsWith('Sent from my ') ||
  t.startsWith('Get Outlook for ') ||
  t.startsWith('Sent from Outlook');

/** A stack frame, exception or log line: kept, but not prose. */
function isCodeLine(t: string) {
  if (!t) return false;
  if (t.startsWith('at ') && t.endsWith(')')) {
    return (
      /:\d/.test(t) || t.includes('Native Method') || t.includes('Source)')
    );
  }
  if (t.startsWith('File "') && t.includes('", line ')) return true;
  if (t.startsWith('Traceback (most recent call last)')) return true;
  if (t.startsWith('Caused by: ') || t.startsWith('Exception in thread ')) {
    return true;
  }
  if (t.startsWith('... ') && t.endsWith(' more')) return true;
  if (t.startsWith('$ ')) return true;
  return (
    /^(?:[a-zA-Z_$][\w$]{0,100}\.){1,20}[A-Z][\w$]{0,100}(?:Exception|Error)\b/.test(
      t,
    ) ||
    /^\[?\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(t) ||
    /^\[?\d{2}:\d{2}:\d{2}\b/.test(t) ||
    /^\[?(?:ERROR|WARN|WARNING|INFO|DEBUG|TRACE|FATAL)\]?[\s:]/.test(t)
  );
}

/** Paragraphs holding a confidentiality, unsubscribe or similar notice. */
function dropFooters(lines: Line[]) {
  const out: Line[] = [];
  let paragraph: Line[] = [];
  let footer = false;
  const flush = () => {
    if (!footer) out.push(...paragraph);
    paragraph = [];
    footer = false;
  };
  for (const line of lines) {
    if (!line.text.trim()) {
      flush();
      out.push(line);
      continue;
    }
    const lower = line.text.toLowerCase();
    if (!line.code && FOOTERS.some((f) => lower.includes(f))) footer = true;
    paragraph.push(line);
  }
  flush();
  return out;
}

/**
 * A closing (`Best regards,`) followed only by a few short lines: the
 * signature; it goes from the closing on.
 */
function dropClosing(lines: Line[]) {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].code || !isClosing(lines[i].text)) continue;
    const after = lines.slice(i + 1).filter((l) => l.text.trim());
    if (after.length <= 8 && after.every((l) => l.text.trim().length <= 72)) {
      return lines.slice(0, i);
    }
  }
  return lines;
}

/** `Thanks,`, `Best regards`, `Cheers, Ana`: a closing on its own line. */
export function isClosing(line: string) {
  const t = trimPunctuation(line.trim());
  if (CLOSINGS.includes(t.toLowerCase())) return true;
  // A name after the comma, not a sentence (`Thanks, that's fine`).
  const comma = t.indexOf(',');
  if (comma <= 0 || !CLOSINGS.includes(t.slice(0, comma).toLowerCase())) {
    return false;
  }
  const name = t
    .slice(comma + 1)
    .trim()
    .split(' ');
  return name.length <= 3 && name.every((w) => /^\p{Lu}[\p{L}.-]*$/u.test(w));
}

/** Without trailing `.,!-` (a loop: `[…]+$` would backtrack on a long run). */
function trimPunctuation(t: string) {
  let end = t.length;
  while (end > 0 && '.,!-–—:;'.includes(t[end - 1])) end--;
  return t.slice(0, end).trimEnd();
}

function assemble(lines: Line[], cut: boolean, quotedDropped: boolean) {
  let first = 0;
  let last = lines.length;
  while (first < last && !lines[first].text.trim()) first++;
  while (last > first && !lines[last - 1].text.trim()) last--;
  let text = '';
  const code: [number, number][] = [];
  for (let i = first; i < last; i++) {
    if (i > first) text += '\n';
    const start = text.length;
    text += lines[i].text;
    if (!lines[i].code) continue;
    const open = code[code.length - 1];
    if (open && open[1] >= start - 1) open[1] = text.length;
    else code.push([start, text.length]);
  }
  return { text: text.trimEnd(), code, cut, quotedDropped };
}
