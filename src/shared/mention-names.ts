// Where an `@Name` written in text ends. Jira writes a mention as its
// person's name, so text runs on after it: `@Trudy Turner Hi, Trudy!`.

/** Words a name may take when the person isn't one Relay knows. */
const UNKNOWN_WORDS = 2;

/**
 * The name `@` starts in `run` (the capitalised words after it): the longest
 * known name it begins with, whole words only (any case); else its first
 * two words, as most names are, so `@Mihai Cotoi This was` stops at
 * `Mihai Cotoi`.
 */
export function mentionName(run: string, known: readonly string[]): string {
  const lower = run.toLowerCase();
  let best = '';
  for (const name of known) {
    if (name.length <= best.length || name.length > run.length) continue;
    const next = run[name.length];
    if (
      lower.startsWith(name.toLowerCase()) &&
      (next === undefined || next === ' ')
    )
      best = run.slice(0, name.length);
  }
  return best || run.split(' ').slice(0, UNKNOWN_WORDS).join(' ');
}
