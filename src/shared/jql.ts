// Values written into JQL: quoted text and local dates, the one way every
// query builder (shared/involvement.ts, main/jira/) writes them.

const pad = (n: number) => String(n).padStart(2, '0');

/** `"…"` for JQL: backslashes and quotes escaped. */
export const jqlString = (text: string) =>
  `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * A local date as JQL takes it, `2026/12/07`, or with `time` to the minute,
 * `2026/12/07 09:30`. Unquoted: callers put it in quotes.
 */
export function jqlDate(at: number, { time = false } = {}): string {
  const d = new Date(at);
  const day = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  return time ? `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}
