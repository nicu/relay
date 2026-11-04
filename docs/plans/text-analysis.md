# Text analysis

A deterministic, local reader of text: it says whether a message asks something of the user, how urgent it is, its tone, when it's due, its keywords and main sentences, and which issues, epics, components, labels or versions it is about, each with the words that made it so. No model, no network, no package: the same text and the same vocabulary always give the same answer. It reads mail (docs/plans/email.md) and Jira text (descriptions, comments) alike, and feeds the rules, the UI, and, through a narrow projection, the Assistant and MCP.

## Decisions

- **One generic, pure function** (`src/shared/analysis/`): `analyze(input, vocabulary) → Analysis`. It reads no SQLite, no clock, no settings; everything it needs comes in. Main calls it at ingest, before the rules see the source (an event's level is set when it arrives, docs/rules.md), and caches the result.
- **English only.** Lexicons and patterns are typed data files (`lexicons/en.ts`: phrases, weights, negators, intensifiers, technical words that carry no tone), so another language would be data, not code. Not now.
- **No dependencies.** Sentences and words come from `Intl.Segmenter` (built into Electron's ICU); scoring, TF-IDF, MMR, the date grammar and the references are our own code (a few hundred lines). `yake-ts` and `franc-min` were considered and aren't needed for English only.
- **Every signal can say `unknown`**: too short, only quoted text, no evidence either way. Never a forced label.
- **Every signal carries its evidence**: the spans (offsets into the cleaned text, and the phrase) that produced it, and its score, so the UI can say "Action required: _could you confirm by Friday_" and a rule's _Why is this here?_ can quote it.

## Input

```ts
interface AnalysisInput {
  kind: 'mail' | 'comment' | 'description';
  text: string; // plain text: mail reduced by the email source, Jira through adfText / inlineText
  subject?: string; // a mail's subject, an issue's summary
  sentAt: number; // dates and deadlines resolve against it
  timeZone: string; // the user's (Settings › Region)
  workingDays: number[]; // for "in 2 working days"
  me: { names: string[]; emails: string[]; accountId?: string };
  addressedToMe?: 'to' | 'cc' | 'bcc' | 'mention'; // how the source reached the user
}
```

`Vocabulary` is built in main from SQLite and passed in: the site's project keys, the Jira host, epic summaries, component, label and version names (each with its id), and the document frequencies of the local issue corpus (summaries and descriptions) for TF-IDF. It has a hash; when it changes, references are worked out again (below).

## Cleaning

The analyzer cleans before it scores, the same way for every kind:

- **Quoted replies** dropped: `>` lines, `On … wrote:`, `-----Original Message-----`, Outlook's `From: … Sent: … To: … Subject:` block, and everything after them.
- **Signatures and footers** dropped: `-- ` and what follows, a closing (`Best regards,`, `Thanks,`, `Cheers,` …) followed only by short lines, `Sent from my …`, confidentiality and unsubscribe notices.
- **Code** (Jira code blocks, stack traces, log lines) is kept for references but left out of action, urgency, tone and main ideas: `kill the process` and `Fatal error` are not a mood.
- Input over 50 000 characters is cut there (the cut is noted in the result).
- Every pattern runs in linear time: no nested quantifiers, no user-written regex. Mail is written by strangers; a crafted message must not stall main.

## Signals

- **Action required** (`yes` · `no` · `unknown`): a request aimed at the user. Weighed together:
  - request phrases: `could you`, `can you`, `please` + a verb, `I need you to`, a stated need (`the need is to be able to`, `a driving need`), `waiting for your`, `let me know`, `action required`, `your approval`, `please review / confirm / advise`;
  - questions (a sentence ending in `?`) in the second person;
  - being addressed: in To (more than in Cc), named or @-mentioned, the sentence naming the user;
  - a deadline (below);
  - against it: `FYI`, `no action needed`, `no need to`, `for your information`, `just letting you know`, a negator within three words of a request phrase.
    Its evidence is the asking sentence(s).
- **Urgency** (`high` · `medium` · `low` · `unknown`): phrases (`urgent`, `asap`, `critical`, `blocker`, `production down`, `outage`, `customers can't`, `sev1`/`p0`, `p1`/`sev2`), the subject counting double (`[URGENT]`), and the deadline: due today or the next working day raises it to high, within three working days to medium. Exclamation marks alone don't count.
- **Tone** (`negative` · `neutral` · `positive` · `unknown`): a small work-focused lexicon (frustration and escalation: `still not`, `again`, `unacceptable`, `disappointed`, `escalate`, `third time`; praise: `great work`, `thanks a lot`, `works perfectly`), with negation (a negator within three words flips a hit) and intensifiers (`very`, `really`, `completely`). Technical words are no tone (`fail`, `error`, `kill`, `abort`, `crash` describe the system, not the writer). Scored per sentence, then summed with sentence length dampened.
- **Due** (a day, optional time, the phrase): English date phrases resolved against `sentAt` in the user's time zone:
  - relative: `today`, `tomorrow`, `tonight`, `EOD`, `COB`, `end of week`/`EOW`, `next week`, `end of month`, `in 3 days`, `in 2 working days`;
  - weekdays: `Friday`, `by Friday`, `next Tuesday`, `this Thursday`;
  - absolute: `3 Nov`, `Nov 3`, `3rd November`, `the 3rd`, `2026-11-03`; numeric `3/11` only in the day/month order Settings › Region uses;
  - times: `by 5pm`, `before 10:00` (a time alone after `until` is a window, `until 11:30 AM`, never a deadline).
    Every date found is listed; only one with a deadline cue (`by`, `before`, `until`, `due`, `no later than`, `deadline`, or `need`/`needed`/`required` right before it: `a driving need today`) becomes `due`, the earliest one if several.
- **Keywords**: at most 10, each 1 to 3 words: candidate phrases that don't cross punctuation or stop words (nor an @-mention: `@Sam Rivers` is a person, not a topic), scored YAKE-style (casing, position, frequency, spread across sentences, how many different words surround it) and weighed by how rare they are in the local issue corpus, so what is distinctive _for these projects_ wins over generic words.
- **Main ideas**: the 2 or 3 sentences that best carry the text: each sentence scored by its TF-IDF closeness to the whole, its overlap with the subject, and a small lead bias; picked with MMR (λ 0.7) so they don't say the same thing twice; greetings, closings and code never picked; returned in their original order. Verbatim, never rewritten.

## References

Three tiers, each hit with its tier, its score and the matched words:

1. **Exact**: issue keys of the site's own projects (`PAY-404`, also `PAY 404` and `pay-404`; a key of an unknown project is no reference, so `UTF-8` and `SHA-256` aren't), and Jira URLs on the site's host (`/browse/PAY-404`, `selectedIssue=PAY-404`). The email source links these on its own.
2. **Named**: epic summaries, component, label and version names found as phrases on word boundaries (case and punctuation folded). A name too common in the corpus (by its document frequency) or shorter than four letters needs the exact form. Suggestions.
3. **Similar**: the issues the stored search index finds for the top keywords (`issue_search`, BM25), at most 3, each sharing at least 3 distinct keywords with the text (a plural counting as its singular) and scoring at least 20 (and half the best), the project of a tier 1 or 2 hit ranked first. Measured on real mail: one shared word, or a lower score, was chance. Its evidence is the shared words, shown on the suggestion (_Shares api, middleware, p132_). This one reads SQLite, so it runs in main right after `analyze` (`findSimilar(analysis, vocabulary)`), not inside it. Suggestions.

A suggestion becomes a link only when the user confirms it (docs/plans/email.md).

## The result

```ts
interface Analysis {
  version: number; // ANALYZER_VERSION; bumped when lexicons or scoring change
  actionRequired: Signal<'yes' | 'no' | 'unknown'>;
  urgency: Signal<'high' | 'medium' | 'low' | 'unknown'>;
  tone: Signal<'negative' | 'neutral' | 'positive' | 'unknown'>;
  due?: { day: string; time?: string; evidence: Span };
  dates: { day: string; time?: string; evidence: Span }[];
  keywords: { text: string; score: number }[];
  mainIdeas: Span[];
  references: Reference[]; // { kind: issue|epic|component|label|version, id, tier, score, evidence }
  cleaned: { length: number; cut: boolean; quotedDropped: boolean };
}
interface Signal<T> {
  value: T;
  score: number;
  evidence: Span[];
}
interface Span {
  start: number;
  end: number;
  text: string;
}
```

- **`MailFacts`**: the only shape the Assistant and MCP ever get, made by `toFacts(analysis)`: the four signal values and scores, `due`, keywords, references (kind, id, tier, never the evidence text), the sender's domain and the dates. No subject, no body, no sentence, no span text. It is its own type, so no code path can hand an LLM the words of a mail by accident (docs/plans/email.md › The LLM boundary).

## Caching

- Table `text_analyses`: `(source_kind, source_id)` primary key, `content_hash` (of the cleaned input and subject), `version`, `vocabulary_hash`, the `Analysis` JSON, `made_at`. A new migration, appended.
- Worked out again when the content hash or `ANALYZER_VERSION` changes (lazily for what is shown, and in the background for the last 30 days); when only the vocabulary hash changes, only the references are.
- No worker in v1: a 5 KB message should take well under 5 ms. A utility process (as the Assistant's) only if backfills prove heavy.

## Where it's used

- **Jira comment events**: analysed when a sync stores them (`StoredEvent.body`), so rules on comments get the same fields as mail (docs/rules.md: a field in `FIELDS`, its fact in `facts.ts`, a case in `evaluate.ts`, allowed by `normalizeRule`). Descriptions are analysed when the issue's details are read, for references and keywords.
- **Rules**: `actionRequired`, `urgency`, `tone`, `due` (within N days, overdue), `references` (has issue, epic, component) on the `message` scope and on comment events. The rules see values; _Why is this here?_ shows the evidence.
- **UI**: the signal chips on rows, the evidence highlighted in the text, the references to confirm.
- **The Assistant and MCP**: `MailFacts` only.

## Tests

- A fixture corpus in `src/shared/analysis/fixtures/`, independent of any test runner: `<name>.txt` and `<name>.expected.json` side by side.
- `<name>.txt` starts with header lines (`Kind:`, `Subject:`, `Date:`, `To:`/`Cc:` as the user is addressed), a blank line, then the text. Anonymised: no real names, addresses or customers.
- `<name>.expected.json` asserts only the fields the fixture is about (`{ "actionRequired": "yes", "due": "2026-11-06" }`), so a fixture about deadlines doesn't break when keyword scoring changes. Vocabulary for references comes from a shared `fixtures/vocabulary.json`.
- Every lexicon or scoring change keeps the corpus passing; a mail it got wrong becomes a fixture before it's fixed. The runner comes with the project's test setup.

## Later

- User phrases on top of the built-in lexicons (Settings), in the same format.
- Other languages (detection, a lexicon each).
- Topic labels of the user's own (a phrase list per topic), if components and labels turn out not to be enough.

## As built

On main, for product knowledge (docs/plans/product-knowledge.md §10), only the pure core is here: `src/shared/analysis/**` from `feature/mail-analysis`'s tip. What reads mail or SQLite stays on the branch until mail joins: the `text_analyses` cache and its migration, the main-side service and vocabulary, tier 3 (`findSimilar`), the rules fields, the Mail UI and Develop › Analyzer (`src/shared/analyzer.ts` with it). `MailFacts` and `toFacts` came along: plain types, nothing mail-only.

- **Fixtures run** in `src/shared/analysis/fixtures.test.ts` (Vitest, Node environment): every `<name>.txt` against its `<name>.expected.json` with `fixtures/vocabulary.json`, and each read twice to the same result. All 32 pass unchanged.
- **Acronyms that start with a digit** are keywords (`3DS`, `2FA`): a digit then two to four capitals, but not a time (`3PM`). Before, any word starting with a digit was a number. `ANALYZER_VERSION` is 5.
- **`keywordsOf(text, { subject, vocabulary, exclude })`**: the keywords alone, cleaned and scored as `analyze` does, with no user, dates or minimum length. Without a vocabulary every word is equally rare, so the result depends on the text alone.
- **Concept lexicons** in `lexicons/en.ts` for phrase concepts: `VERBS` (verbs that are seldom nouns; `email`, `refund`, `redirect` are left out), `IRREGULAR_VERBS`, `NOT_PAST`, `LOOSE_MODIFIERS` and `GENERIC_NOUNS`. The analyzer itself doesn't read them.
- **Phrase concepts** (`src/shared/knowledge/extractors/phrases.ts`, `PHRASE_EXTRACTOR`, `knowledge.phrases` v1): an issue's summary and description (`adfText`), or a commit's subject without its conventional prefix and issue keys, through `keywordsOf` with no corpus; at most five `phrase` candidates, best first. Verbs, stop words and loose modifiers are trimmed off the ends, not the phrase dropped (`separate travel protection` → `travel protection`); numbers, links, a ticket's layout headings (`Acceptance criteria`) and a generic noun alone are dropped. Names come out lower case with the last word singular (`refunds` → `refund`), except acronyms and identifiers (`3DS`, `EU`, `newFlow`) and names written capitalised mid-sentence (`Amex`, `Safari`). A conventional commit's scope comes first (`feat(checkout): …` → `checkout`; `3ds` → `3DS`), unless it's housekeeping (`deps`, `ci`, `docs`); merges propose nothing.
