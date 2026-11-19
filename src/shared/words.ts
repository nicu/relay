// Words as search compares them (search.ts): tokens with where they are,
// stems so `receives`, `received` and `receive` meet, and an identifier's
// words. No model: a word is its letters.

/** Words that say nothing about the product. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a an and are as at be been being but by can could did do does doing done for from get gets got ' +
    'had has have having he her him his how i if in into is it its just me might my no nor not now of ' +
    'on only or our out over please same she should so some still such than that the their them then ' +
    'there these they this those to today too us very was we were what when where which while who whom ' +
    'why will with would yet you your about tell know any all also just again whether either ever'
  ).split(' '),
);

/** Irregular forms, folded to the verb's base. */
const IRREGULAR: Record<string, string> = {
  sent: 'send',
  sold: 'sell',
  paid: 'pay',
  got: 'get',
  went: 'go',
  ran: 'run',
  shown: 'show',
  made: 'make',
  told: 'tell',
  built: 'build',
};

/** A word lower case, a plural made singular, an irregular form its base. */
export function wordOf(word: string): string {
  const lower = word.toLowerCase();
  if (IRREGULAR[lower]) return IRREGULAR[lower];
  if (lower.length > 4 && lower.endsWith('ies'))
    return `${lower.slice(0, -3)}y`;
  if (lower.length > 3 && lower.endsWith('s') && !/(?:ss|us|is)$/.test(lower)) {
    return lower.slice(0, -1);
  }
  return lower;
}

/**
 * A word's stem for matching: suffixes off, the same on both sides, so
 * `receives`, `received` and `receive` meet. Never shown.
 */
export function stem(word: string): string {
  let w = wordOf(word);
  for (const suffix of ['ing', 'ed', 'es', 'e']) {
    if (w.length - suffix.length >= 3 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(?:ll|ss)$/.test(w)) {
    w = w.slice(0, -1);
  }
  return w;
}

export interface Token {
  text: string;
  start: number;
  end: number;
}

/** Words and version numbers in a text, with where they are. */
export function tokens(text: string): Token[] {
  const out: Token[] = [];
  const pattern = /[\p{L}\p{N}]+(?:[.'’_-][\p{L}\p{N}]+)*/gu;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    out.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return out;
}

/** An identifier's words: `REFUND_WINDOW_DAYS`, `sendPaymentReceipt`, `checkout.newFlow`. */
export function identifierWords(identifier: string): string[] {
  return identifier
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/** The stems of a text's content words. */
export function stemsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const token of tokens(text)) {
    for (const word of identifierWords(token.text)) {
      if (!STOP_WORDS.has(word)) out.add(stem(word));
    }
  }
  return out;
}
