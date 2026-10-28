// Globs for rules' `matches` (`*@client.com`, `[PAY]*`): `*` is any run of
// characters, `?` exactly one, everything else itself, ignoring case. No
// user regex, ever: the text is mail from strangers, so matching takes at
// most text × pattern steps, whatever either holds.

/**
 * Does all of `text` match the glob? Greedy with one backtrack point (the
 * last `*` seen), so no input can make it explode.
 */
export function matchesGlob(glob: string, text: string): boolean {
  const p = glob.trim().toLowerCase();
  const t = text.toLowerCase();
  let pi = 0;
  let ti = 0;
  let star = -1;
  let resume = 0;
  while (ti < t.length) {
    if (pi < p.length && p[pi] === '*') {
      star = pi++;
      resume = ti;
    } else if (pi < p.length && (p[pi] === '?' || p[pi] === t[ti])) {
      pi++;
      ti++;
    } else if (star >= 0) {
      pi = star + 1;
      ti = ++resume;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '*') pi++;
  return pi === p.length;
}
